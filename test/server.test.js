// The process behind the command: started once, found again, healed, replaced.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { BIN, alive, command } from './command.js'
import { startSite } from './site.js'

const windows = process.platform === 'win32'
const until = async (is, what, ms = 5000) => { for (const end = Date.now() + ms; !is(); await sleep(25)) assert.ok(Date.now() < end, `waited ${ms} ms for ${what}`) }

let site, it
before(async () => { site = await startSite(); it = command() })
after(async () => { await it.end(); site.close() })
const works = async (steps, options) => { const got = await it.run(steps, options); assert.equal(got.code, 0, got.out); return got }

test('many commands at once start one background process', async () => {
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) => it.run(['open', `${site.url}/product/${i + 1}`], { args: ['-s', 's' + i] })))
  for (const { code, out } of all) assert.equal(code, 0, out)
  for (const [i, { out }] of all.entries()) assert.match(out, new RegExp(`/product/${i + 1} `))
  assert.equal(it.pids().length, 1)
  if (!windows) assert.deepEqual(readdirSync(it.runFolder).filter(f => f.endsWith('.sock')).length, 1)
})

test('it outlives the shell that started it', { skip: windows }, async () => {
  await works(['stop', 'all'])
  await until(() => !it.pids().length, 'the old process to end')
  const shell = spawn('bash', ['-c', `"${process.execPath}" "${BIN}" open ${site.url}; kill -HUP -- -$$`], { detached: true, stdio: 'ignore', env: { ...process.env, AGENT_BROWSER_HOME: it.home, AGENT_BROWSER_SESSION: 'main' } })
  await new Promise(done => shell.on('close', done))
  const [pid] = it.pids()
  assert.ok(alive(pid))
  assert.match((await works('look')).out, /Test site/)
  assert.deepEqual(it.pids(), [pid])
})

test('one that dies during a step is not asked again', async () => {
  const going = it.start(`open ${site.url}/hang`)
  await sleep(1500)
  process.kill(it.pids()[0], 'SIGKILL')
  const { code, out } = await going.result
  assert.equal(code, 3, out)
  assert.match(out, /not known what the step did/)
})

test('a socket nobody answers on is cleared away', { skip: windows }, async () => {
  await works(['stop', 'all'])
  await until(() => !it.pids().length, 'the old process to end')
  // What a crash leaves behind: a socket file without a process.
  const path = join(it.runFolder, '41.sock')
  spawnSync(process.execPath, ['-e', `require('net').createServer().listen(${JSON.stringify(path)}, () => process.kill(process.pid, 'SIGKILL'))`])
  assert.ok(existsSync(path))
  await works(['open', site.url])
  assert.deepEqual(readdirSync(it.runFolder).filter(f => f.endsWith('.sock')), ['42.sock'])
})

test('a message that is none hurts nobody', { skip: windows }, async () => {
  await works(['open', site.url])
  const [pid] = it.pids(), path = join(it.runFolder, readdirSync(it.runFolder).find(f => f.endsWith('.sock')))
  const tell = text => new Promise(done => {
    let said = ''
    const socket = connect(path, () => socket.write(text)).setEncoding('utf8').on('data', d => { said += d }).on('close', () => done(said)).on('error', () => {})
    if (!text.endsWith('\n')) setTimeout(() => socket.destroy(), 300)
  })
  for (const text of ['garbage\n', 'null\n', '{"steps":1}\n', '{"session":"main","steps":[{}]}\n', '{"session":"main","ste', 'x'.repeat(1e6)]) {
    const said = await tell(text)
    if (text.endsWith('\n')) assert.match(said, /"code":1/, text)
  }
  assert.match((await works('look')).out, /Test site/)
  assert.deepEqual(it.pids(), [pid])
})

test('a newer command replaces an idle older process, but not one at work', async () => {
  await works(['open', site.url])
  const [old] = it.pids(), copy = mkdtempSync(join(tmpdir(), 'ab-new-'))
  for (const part of ['bin', 'src', 'package.json']) cpSync(new URL('../' + part, import.meta.url), join(copy, part), { recursive: true })
  const manifest = JSON.parse(readFileSync(join(copy, 'package.json')))
  writeFileSync(join(copy, 'package.json'), JSON.stringify({ ...manifest, version: '99.0.0' }))
  const bin = join(copy, 'bin', 'agent_browser.js')
  const busy = it.start('wait 3s', { args: ['-s', 'busy'] })
  await works(['open', site.url], { args: ['-s', 'busy'] })
  const during = await it.run(['open', site.url], { bin })
  assert.match(during.out, /still version .* replaced as soon as/)
  assert.deepEqual(it.pids(), [old])
  await busy.result
  await works(['stop'], { args: ['-s', 'busy'] })
  const next = await it.run(['open', site.url], { bin })
  assert.equal(next.code, 0, next.out)
  assert.doesNotMatch(next.out, /still version/)
  assert.notEqual(it.pids()[0], old)
  await until(() => !alive(old), 'the old process to end')
  rmSync(copy, { recursive: true, force: true })
})

test('one session waits its turn, two sessions work side by side', async () => {
  await works(['open', site.url])
  await works(['open', site.url], { args: ['-s', 'other'] })
  const slow = it.start('wait 3s')
  await sleep(300)
  const [same, other] = await Promise.all([it.run('look'), it.run('look', { args: ['-s', 'other'] })])
  assert.ok(other.ms < 1500, `${other.ms} ms`)
  assert.ok(same.ms > 2000, `${same.ms} ms`)
  assert.match(same.out, /^\(waiting: another command of session main/)
  assert.equal((await slow.result).code, 0)
})

test('Ctrl-C ends the step, not the browser', { skip: windows }, async () => {
  await works(['open', site.url])
  const going = it.start(`wait "never there" --timeout 60\nopen ${site.url}/list.html`)
  await sleep(700)
  going.kill('SIGINT')
  const { code, ms } = await going.result
  assert.equal(code, 130)
  assert.ok(ms < 2000, `${ms} ms`)
  const { out, ms: next } = await works('look')
  assert.match(out, /Test site/)
  assert.ok(next < 1500, `${next} ms`)
})

test('long output arrives whole, also through a slow pipe', { skip: windows }, async () => {
  await works(['open', `${site.url}/long`])
  const { out } = await works(['read', '--max', '1000000'])
  assert.match(out, /Line 3000 of a page that is very long$/)
  const { stdout } = spawnSync('bash', ['-c', `"${process.execPath}" "${BIN}" read --max 1000000 | (sleep 1; wc -l)`], { encoding: 'utf8', env: { ...process.env, AGENT_BROWSER_HOME: it.home, AGENT_BROWSER_SESSION: 'main' } })
  assert.equal(+stdout, out.split('\n').length)
})

test('quotes survive the shell', { skip: windows }, async () => {
  const env = { ...process.env, AGENT_BROWSER_HOME: it.home, AGENT_BROWSER_SESSION: 'main', NAME: 'Zoe', ab: BIN, node: process.execPath }
  await works(['open', `${site.url}/join.html`])
  const shells = ['bash', 'zsh', 'sh'].filter(s => spawnSync(s, ['-c', 'exit 0']).status === 0)
  const value = 'document.forms[0].about.value'
  for (const shell of shells) for (const [line, want] of [
    [`fill "About you" 'pa$$ "x" \\ $NAME'`, 'pa$$ "x" \\ $NAME'],
    [`fill "About you" "it's $NAME"`, `it's Zoe`],
    [`fill 'About you' '  two  spaces '`, '  two  spaces '],
    [`fill "About you" '--max 3'`, '--max 3'],
    [`fill "About you" '#1 @2 => *'`, '#1 @2 => *'],
  ]) {
    const { stdout, status } = spawnSync(shell, ['-c', `"$node" "$ab" ${line}`], { env, encoding: 'utf8' })
    assert.equal(status, 0, stdout)
    assert.equal((await works(['js', `JSON.stringify(${value})`])).out, ' ' + JSON.stringify(want), `${shell}: ${line}`)
  }
  for (const shell of shells) {
    const { stdout } = spawnSync(shell, ['-c', `"$node" "$ab" <<'E'\nfill "About you" 'pa$$ $NAME "q"'\njs 'JSON.stringify(${value})'\nfill "About you" $NAME\nE`], { env, encoding: 'utf8' })
    assert.match(stdout, /"pa\$\$ \$NAME \\"q\\""/)
    assert.match(stdout, /About you="\$NAME"/)
  }
})

const root = process.platform === 'linux' && spawnSync('unshare', ['-r', 'true']).status === 0
test('who runs it as root is told once that Chrome has no sandbox then', { skip: !root }, async () => {
  const other = command(), env = { ...process.env, AGENT_BROWSER_HOME: other.home, AGENT_BROWSER_SESSION: 'main' }
  const open = () => spawnSync('unshare', ['-r', process.execPath, BIN, 'open', 'about:blank'], { env, encoding: 'utf8' }).stdout
  try {
    assert.match(open(), /^\(you are root, and Chrome has no sandbox then.*\nabout:blank$/m)
    assert.match(open(), /^about:blank\n/)
  } finally { await other.end() }
})

test('a home folder that cannot be written is named', { skip: windows || process.getuid() === 0 }, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'ab-')), home = join(folder, 'home')
  const says = async () => {
    const { code, out } = await it.run('look', { env: { AGENT_BROWSER_HOME: home } })
    assert.equal(code, 1, out)
    assert.equal(out, `cannot write in ${home} (EACCES). Next: set AGENT_BROWSER_HOME to a folder you can write to`)
  }
  try {
    chmodSync(folder, 0o500)
    await says()
    chmodSync(folder, 0o700)
    mkdirSync(join(home, 'run'), { recursive: true, mode: 0o700 })
    chmodSync(home, 0o500)
    await says()
  } finally {
    for (const dir of [folder, home]) if (existsSync(dir)) chmodSync(dir, 0o700)
    await it.run('stop all', { env: { AGENT_BROWSER_HOME: home } })
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})

test('a home folder may be given from the current folder', async () => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'ab-'))), near = { cwd, env: { AGENT_BROWSER_HOME: 'here' } }
  try {
    await works(`open ${site.url}/note.html`, near)
    assert.deepEqual(readdirSync(cwd), ['here'])
    assert.ok(!existsSync(join(cwd, 'here', 'here')))
    assert.match((await works('look', { env: { AGENT_BROWSER_HOME: join(cwd, 'here') } })).out, /Your bank may ask/)
  } finally {
    await it.run('stop all', near)
    await it.run('stop all', { env: { AGENT_BROWSER_HOME: join(cwd, 'here', 'here') } })
    rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})

test('stop all ends everything', async () => {
  const [pid] = it.pids()
  await works(['stop', 'all'])
  await until(() => !alive(pid), 'the process to end')
  assert.deepEqual(it.pids(), [])
  assert.equal((await works(['stop'])).out, 'nothing is running')
  if (!windows) assert.deepEqual(readdirSync(it.runFolder).filter(f => /\.(sock|pid)$/.test(f)), [])
})
