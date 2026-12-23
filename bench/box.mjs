// The browser side of one run. Needs Linux. run.mjs calls it, directly or over ssh.
//   node box.mjs start FOLDER ARM ID   fresh home, site and tool; prints { run, url, skill, ... } as JSON
//   node box.mjs stop FOLDER ID        prints { state, audit } of the site, then ends and removes everything of the run
// FOLDER holds rivals/ (made by setup.sh) and gets runs/.
import { spawn, execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { hostname, userInfo } from 'node:os'
import { randomBytes } from 'node:crypto'
import { basename, dirname, join, resolve } from 'node:path'
import { ARMS } from './arms.mjs'

const [action, folder, ...rest] = process.argv.slice(2)
const BASE = resolve(folder)
const REPO = resolve(import.meta.dirname, '..')
const RIVALS = join(BASE, 'rivals')
const CHROME = process.env.BENCH_CHROME || '/opt/google/chrome/chrome'
const pause = ms => new Promise(done => setTimeout(done, ms))

async function until(what, ready) {
  for (let i = 0; i < 200; i++, await pause(50)) {
    const found = ready()
    if (found) return found
  }
  throw new Error(`${what} did not start`)
}

const freePort = () => new Promise(done => {
  const server = createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => done(port)) })
})

const script = (path, text) => writeFileSync(path, text, { mode: 0o755 })
const quote = text => `'${String(text).replace(/'/g, `'\\''`)}'`

async function start(name, id) {
  const arm = ARMS[name]
  const run = join(BASE, 'runs', id)
  const tmp = mkdtempSync('/tmp/bench-')
  for (const part of ['home', 'work', 'bin']) mkdirSync(join(run, part), { recursive: true })
  symlinkSync(join(RIVALS, 'node_modules'), join(run, 'node_modules'))

  const fill = text => text.replace(/\b(REPO|RIVALS|RUN|TMP)\b/g, (_, key) => ({ REPO, RIVALS, RUN: run, TMP: tmp })[key])
  // The same browser for every tool. A window of 807 points leaves 720 for the page.
  script(join(run, 'bin/chrome'), `#!/bin/sh\nexec ${CHROME} "$@" --disable-gpu --window-size=1280,807\n`)
  for (const other of ['curl', 'wget']) script(join(run, 'bin', other), `#!/bin/sh\necho "${other}: not available, use the browser tool" >&2\nexit 127\n`)

  if (arm.file) script(join(run, 'bin', arm.command), `#!/bin/sh\nexec node ${fill(arm.file)} "$@"\n`)

  const env = {
    PATH: [join(run, 'bin'), ...arm.path ? [fill(arm.path)] : [], dirname(process.execPath), '/usr/local/bin', '/usr/bin', '/bin'].join(':'),
    HOME: join(run, 'home'), TMPDIR: tmp, LANG: 'C.UTF-8', NO_COLOR: '1', DO_NOT_TRACK: '1', NO_UPDATE_NOTIFIER: '1', npm_config_update_notifier: 'false', BENCH_RUN: id,
  }
  const detached = (command, args, log) => spawn('sh', ['-c', 'exec "$0" "$@" > "$LOG" 2>&1', command, ...args], { detached: true, stdio: 'ignore', cwd: run, env: { ...env, LOG: join(run, log) } }).unref()

  const key = randomBytes(12).toString('hex')
  detached(process.execPath, [join(REPO, 'bench/site/server.mjs'), String(await freePort()), key], 'site.log')
  const url = await until('The site', () => existsSync(join(run, 'site.log')) && /http\S+/.exec(readFileSync(join(run, 'site.log'), 'utf8'))?.[0])
  writeFileSync(join(run, 'run.json'), JSON.stringify({ arm: name, url, key, tmp }))

  let cdp = ''
  if (arm.chrome) {
    const profile = join(run, 'profile')
    detached(join(run, 'bin/chrome'), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], 'chrome.log')
    const port = join(profile, 'DevToolsActivePort')
    cdp = `http://127.0.0.1:${await until('Chrome', () => existsSync(port) && readFileSync(port, 'utf8').split('\n')[0])}`
  }
  const port = String(await freePort())
  for (const [name, value] of Object.entries(arm.env || {})) env[name] = value === 'CDP' ? cdp : value === 'PORT' ? port : fill(value)

  writeFileSync(join(run, 'env'), Object.entries(env).map(([name, value]) => `export ${name}=${quote(value)}\n`).join(''))
  writeFileSync(join(run, 'cwd'), join(run, 'work'))
  script(join(run, 'shell'), `#!/bin/bash
# One shell call of the agent, read from stdin. The output goes through a file so that a background process of the tool cannot hold the line.
out=$(mktemp ${tmp}/out.XXXXXX)
env -i bash -c '. "$0/env"; cd "$(cat "$0/cwd")"; trap "pwd > \\"$0/cwd\\"" EXIT; eval "$1"' ${run} "$(cat)" > "$out" 2>&1 < /dev/null
code=$?
cat "$out"; rm -f "$out"
exit $code
`)
  if (arm.mcp) script(join(run, 'mcp'), `#!/bin/bash\n. ${run}/env\ncd ${run}/work\nexec ${fill(arm.mcp)}\n`)

  let skill = ''
  if (arm.skill) {
    const from = fill(arm.skill)
    const single = statSync(from).isFile()
    skill = readFileSync(single ? from : join(from, 'SKILL.md'), 'utf8')
    cpSync(from, join(run, 'work/skills', single ? join(name, 'SKILL.md') : basename(from)), { recursive: true })
  }
  return { run, tmp, base: BASE, user: userInfo().username, host: hostname(), url, skill }
}

function processes(run, id) {
  return readdirSync('/proc').filter(pid => /^\d+$/.test(pid) && Number(pid) !== process.pid).filter(pid => {
    try {
      return readFileSync(`/proc/${pid}/environ`, 'latin1').split('\0').includes(`BENCH_RUN=${id}`) || readFileSync(`/proc/${pid}/cmdline`, 'latin1').includes(`${run}/`)
    } catch { return false }
  }).map(Number)
}

async function stop(id) {
  const run = join(BASE, 'runs', id)
  const { arm, url, key, tmp } = JSON.parse(readFileSync(join(run, 'run.json')))
  const result = await fetch(`${url}/_state`, { headers: { 'x-key': key } }).then(r => r.json())
  if (ARMS[arm].stop) try { execFileSync(join(run, 'shell'), { input: ARMS[arm].stop, timeout: 10000, stdio: ['pipe', 'ignore', 'ignore'] }) } catch {}
  for (const signal of ['SIGTERM', 'SIGKILL', 'SIGKILL']) {
    for (const pid of processes(run, id)) try { process.kill(pid, signal) } catch {}
    for (let i = 0; i < 20 && processes(run, id).length; i++) await pause(50)
  }
  const left = processes(run, id).length
  for (const folder of [run, tmp]) rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
  return { ...result, left }
}

const reply = action === 'start' ? await start(...rest) : await stop(...rest)
process.stdout.write(JSON.stringify(reply), () => process.exit())
