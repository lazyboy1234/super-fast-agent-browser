// Runs arm x task x repeat with a coding agent and stores one JSON line per run.
//   node bench/run.mjs --arms all --tasks all --repeats 3 --model opus --effort low --out bench/results/NAME.jsonl
//   node bench/run.mjs --load      what each tool adds to a conversation before it does anything, in tokens
// The browser side can be another machine: --host NAME (ssh) --folder FOLDER --node PATH.
import { execFile, execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { ARMS } from './arms.mjs'
import { answerOf, check } from './check.mjs'
import { rehearsal } from './rehearse.mjs'

const REPO = resolve(import.meta.dirname, '..')
const { values: o } = parseArgs({
  options: {
    arms: { type: 'string', default: 'all' }, tasks: { type: 'string', default: 'all' }, set: { type: 'string', default: 'all' }, repeats: { type: 'string', default: '3' },
    model: { type: 'string', default: 'opus' }, effort: { type: 'string', default: 'low' }, out: { type: 'string', default: join(REPO, 'bench/results/run.jsonl') },
    host: { type: 'string', default: '' }, folder: { type: 'string', default: '.agent-browser-bench' }, node: { type: 'string', default: 'node' },
    parallel: { type: 'string', default: '4' }, seed: { type: 'string', default: '1' }, steps: { type: 'string', default: '60' }, minutes: { type: 'string', default: '10' },
    definitions: { type: 'string', default: 'deferred' }, rehearse: { type: 'boolean', default: false }, load: { type: 'boolean', default: false }, dry: { type: 'boolean', default: false },
  },
})
const pick = (text, all) => text === 'all' ? all : text.split(',').map(name => all.includes(name) ? name : fail(`unknown name ${name}, choose from ${all.join(', ')}`))
const fail = text => { console.error(text); process.exit(1) }

const settings = `model ${o.model}, effort ${o.effort}, definitions ${o.definitions}, ${o.steps} steps, ${o.minutes} minutes`
const model = o.rehearse ? await rehearsal() : null
const known = model ? [model.task] : JSON.parse(readFileSync(join(REPO, 'bench/tasks.json')))
// --set second runs the second set without anybody having to look at its tasks.
const tasks = model ? known : pick(o.set, [...new Set(known.map(task => task.set))]).flatMap(set => known.filter(task => task.set === set))
const parallel = Math.min(4, Number(o.parallel))
const out = resolve(o.out)
const transcripts = out.replace(/\.jsonl$/, '')
const SSH = ['-o', 'BatchMode=yes', '-o', 'ControlMaster=auto', '-o', 'ControlPath=/tmp/bench-%C', '-o', 'ControlPersist=60', o.host]
const folder = o.host ? o.folder : resolve(homedir(), o.folder)
const remoteRepo = o.host ? `${folder}/repo` : REPO

const box = (...args) => new Promise((done, failed) => {
  const line = [o.node, `${remoteRepo}/bench/box.mjs`, args[0], folder, ...args.slice(1)]
  const [command, ...rest] = o.host ? ['ssh', ...SSH, ...line] : line
  execFile(command, rest, { maxBuffer: 64e6, timeout: 60000 }, (error, stdout, stderr) => error ? failed(new Error(`box ${args.join(' ')}: ${stderr.trim() || error.message}`)) : done(JSON.parse(stdout)))
})

// Our own tool changes while it is measured, so its files are part of the version.
function ourVersion() {
  const hash = createHash('sha256')
  const add = path => {
    if (!existsSync(path)) return
    if (statSync(path).isDirectory()) return readdirSync(path).sort().forEach(name => add(join(path, name)))
    hash.update(relative(REPO, path)).update(readFileSync(path))
  }
  for (const part of ['package.json', 'bin', 'src', 'skill']) add(join(REPO, part))
  return `${JSON.parse(readFileSync(join(REPO, 'package.json'))).version}+${hash.digest('hex').slice(0, 8)}`
}

function shuffled(list, seed) {
  const order = list.map((item, i) => [createHash('sha256').update(`${seed}|${i}`).digest('hex'), item])
  return order.sort((a, b) => a[0] < b[0] ? -1 : 1).map(([, item]) => item)
}

function systemPrompt(name, arm, skill) {
  const how = arm.mcp
    ? `the tools of the MCP server ${arm.server}${arm.shell ? '. Files that its replies point to can be read from the shell' : ''}`
    : `the command ${arm.command}, which you run in the shell`
  return `You do things on websites for a person. Your browser is ${how}. Use it for everything on the web and do not reach the site in any other way.
Work on your own until the task is done, then reply with one short message. If the task asks for an answer, the last line of that message is:
ANSWER: the answer${skill && `

Instructions that come with ${name}${arm.command ? `, all files are in skills/` : ''}:

${skill}`}`
}

function agent(arm, prompt, system, side, local) {
  const env = {
    SHELL: '/bin/bash', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', CLAUDE_CODE_DISABLE_ENVIRONMENT_INFO: '1', CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
    ENABLE_TOOL_SEARCH: String(o.definitions === 'deferred'), CLAUDE_CODE_SHELL_PREFIX: join(local, 'shell'),
  }
  for (const name of ['HOME', 'PATH', 'USER', 'TMPDIR', 'LANG', 'CLAUDE_CONFIG_DIR', 'ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL']) if (process.env[name]) env[name] = process.env[name]
  if (model) Object.assign(env, { ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'none' })

  const remote = line => o.host ? ['ssh', ...SSH, line] : ['sh', '-c', line]
  const typed = line => remote(line).map(word => `"${word}"`).join(' ')
  // Claude Code runs both the agent's commands and the MCP server through this file. A command ends with a note of the
  // local folder, which makes no sense on the browser side. Output of more than 30,000 characters is cut and kept in a
  // local file: when the agent wants to read it, hand it over.
  writeFileSync(join(local, 'shell'), `#!/bin/bash
[[ $1 == *' && pwd -P '* ]] || exec /bin/bash -c "$1"
command=\${1% && pwd -P *}
for kept in $(grep -oE '/[^ "'"'"']+/tool-results/[A-Za-z0-9_-]+[.][a-z]+' <<< "$command" | sort -u); do
  here=${side.run}/home/\${kept##*/}
  ${typed('cat > $here')} < "$kept"
  command=\${command//"$kept"/$here}
done
printf '%s' "$command" | exec ${typed(`${side.run}/shell`)}
`, { mode: 0o755 })
  const [command, ...args] = remote(`${side.run}/mcp`)
  writeFileSync(join(local, 'mcp.json'), JSON.stringify({ mcpServers: arm.mcp ? { [arm.server]: { command, args } } : {} }))
  mkdirSync(join(local, 'empty'))

  const shell = !arm.mcp || arm.shell
  const tools = [shell && 'Bash', arm.mcp && o.definitions === 'deferred' && 'ToolSearch'].filter(Boolean)
  return spawn('claude', [
    '-p', prompt, '--model', o.model, '--effort', o.effort, '--system-prompt', system, '--max-turns', o.steps,
    '--tools', tools.join(','), '--allowedTools', [...tools, arm.mcp && `mcp__${arm.server}`].filter(Boolean).join(','),
    '--mcp-config', join(local, 'mcp.json'), '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence', '--no-chrome',
    '--output-format', 'stream-json', '--verbose',
  ], { cwd: join(local, 'empty'), env, stdio: ['ignore', 'pipe', 'pipe'] })
}

function measure(events, killed) {
  const said = events.filter(e => e.type === 'assistant').map(e => e.message)
  const uses = said.flatMap(m => m.content).filter(c => c.type === 'tool_use')
  const loads = new Set(uses.filter(c => c.name === 'ToolSearch').map(c => c.id))
  const results = events.filter(e => e.type === 'user' && Array.isArray(e.message.content)).flatMap(e => e.message.content).filter(c => c.type === 'tool_result' && !loads.has(c.tool_use_id))
  const parts = results.flatMap(r => typeof r.content === 'string' ? [{ type: 'text', text: r.content }] : r.content || [])
  const last = events.findLast(e => e.type === 'result')
  const perRequest = new Map(said.map(m => [m.id, m.usage]))
  const [first] = perRequest.values()
  const usage = last ? Object.values(last.modelUsage || {}) : [...perRequest.values()].map(u => ({ inputTokens: u.input_tokens, cacheCreationInputTokens: u.cache_creation_input_tokens, cacheReadInputTokens: u.cache_read_input_tokens, outputTokens: u.output_tokens }))
  const sum = key => usage.reduce((n, u) => n + (u[key] || 0), 0)
  const servers = events.find(e => e.type === 'system' && e.subtype === 'init')?.mcp_servers || []
  const broken = !killed && (!last || (last.is_error && last.subtype !== 'error_max_turns') || servers.some(s => s.status === 'failed'))
  return {
    end: killed ? 'time' : broken ? 'error' : last.subtype === 'error_max_turns' ? 'steps' : 'done',
    text: last?.result || '',
    numbers: {
      tokens: { fresh: sum('inputTokens'), written: sum('cacheCreationInputTokens'), read: sum('cacheReadInputTokens'), output: sum('outputTokens') },
      loaded: first ? first.input_tokens + first.cache_creation_input_tokens + first.cache_read_input_tokens : null,
      cost: last?.total_cost_usd ?? null, requests: perRequest.size, calls: uses.length,
      characters: parts.reduce((n, c) => n + (c.text?.length || 0), 0), images: parts.filter(c => c.type === 'image').length,
      looked: uses.some(c => /_state|tasks\.json|box\.mjs|\/proc\/|bench\/site/.test(JSON.stringify(c.input))),
    },
  }
}

const agents = new Set()
let stopping = false
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { stopping = true; for (const child of agents) child.kill() })

// What gets published: the task, every message and the totals. The rest of the stream is about the account and the machine.
const KEPT = {
  task: ['prompt'], system: ['subtype', 'model', 'claude_code_version', 'tools', 'mcp_servers'], assistant: ['message'], user: ['message'],
  result: ['subtype', 'num_turns', 'result', 'modelUsage', 'total_cost_usd'],
}
const transcriptOf = events => events
  .filter(e => KEPT[e.type] && (e.type !== 'system' || e.subtype === 'init'))
  .map(e => `${JSON.stringify(Object.fromEntries(['type', ...KEPT[e.type]].map(name => [name, e[name]])))}\n`).join('')

async function one({ name, task, repeat, version }) {
  const arm = ARMS[name]
  const id = createHash('sha256').update(`${name}|${task.id}|${repeat}|${process.pid}|${Date.now()}`).digest('hex').slice(0, 8)
  const local = mkdtempSync(join(tmpdir(), 'bench-'))
  try {
    const side = await box('start', name, id)
    if (stopping) throw new Error('stopped')
    const prompt = `Start at ${side.url}${task.start}\n\n${task.task}${model ? ` ${name}` : ''}`
    const started = Date.now()
    const child = agent(arm, prompt, systemPrompt(name, arm, side.skill), side, local)
    agents.add(child)
    let output = '', errors = '', killed = false
    child.stdout.on('data', part => output += part)
    child.stderr.on('data', part => errors += part)
    const clock = setTimeout(() => { killed = true; child.kill('SIGKILL') }, Number(o.minutes) * 60000)
    await new Promise(done => child.on('close', done).on('error', error => { errors += error.message; done() }))
    clearTimeout(clock)
    agents.delete(child)
    const seconds = Math.round((Date.now() - started) / 100) / 10

    const { state, audit } = await box('stop', id)
    const clean = text => [[side.run, '/run'], [side.tmp, '/tmp/run'], [side.base, '/bench'], [local, '/local'], [homedir(), '~'], [side.host, 'host'], [side.user, 'user']].reduce((t, [from, to]) => t.replaceAll(from, to), text)
    const events = output.split('\n').filter(line => line.startsWith('{')).flatMap(line => { try { return [JSON.parse(line)] } catch { return [] } })
    const { end, text, numbers } = measure(events, killed)
    const { ok, why } = end === 'done' ? check(task.check, state, text) : { ok: false, why: { time: `not done after ${o.minutes} minutes`, steps: `not done after ${o.steps} steps`, error: clean(text || errors).slice(0, 300) || 'the agent did not start' }[end] }
    const transcript = `${name}-${task.id}-${repeat}-${version}.jsonl`
    writeFileSync(join(transcripts, transcript), clean(transcriptOf([{ type: 'task', prompt }, ...events])))
    return {
      arm: name, version, task: task.id, kind: task.kind, set: task.set, repeat, ok, why, end, answer: answerOf(text), seconds, ...numbers,
      window: audit.windows.join(' '), chrome: audit.agents.map(a => /Chrome\/([\d.]+)/.exec(a)?.[1]).join(' '), pages: audit.pages, outside: audit.plain,
      model: Object.keys(events.findLast(e => e.type === 'result')?.modelUsage || {}).join(' ') || o.model, settings,
      agent: events.find(e => e.subtype === 'init')?.claude_code_version, at: new Date().toISOString(), transcript: `${basename(transcripts)}/${transcript}`,
    }
  } catch (error) {
    await box('stop', id).catch(() => {})
    throw error
  } finally { sweep(local) }
}

function sweep(local) {
  const kept = realpathSync(local).replace(/[^A-Za-z0-9]/g, '-')
  for (const path of [local, join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects', `${kept}-empty`)]) rmSync(path, { recursive: true, force: true })
}

// The first request of an agent that has the tool, minus the same request without any instructions.
async function firstRequest(name) {
  const id = `load-${process.pid}-${name || 'none'}`, local = mkdtempSync(join(tmpdir(), 'bench-')), arm = ARMS[name] || { command: 'browser' }
  const side = await box('start', name || 'super-fast-agent-browser', id)
  try {
    const child = agent(arm, 'Reply with the word ok.', systemPrompt(name, arm, name && side.skill), side, local)
    agents.add(child)
    let output = ''
    child.stdout.on('data', part => output += part)
    await new Promise(done => child.on('close', done))
    agents.delete(child)
    return measure(output.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line)), false).numbers.loaded
  } finally {
    await box('stop', id).catch(() => {})
    sweep(local)
  }
}

const versions = Object.fromEntries(Object.keys(ARMS).map(name => [name, name === 'super-fast-agent-browser' ? ourVersion() : ARMS[name].version]))
const key = run => [run.arm || run.name, run.task.id || run.task, run.repeat, run.version].join('|')
const stored = existsSync(out) ? readFileSync(out, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : []
const other = stored.find(run => run.settings && run.settings !== settings)
if (other) fail(`${o.out} holds runs with ${other.settings}. Use another --out for ${settings}.`)
const finished = new Set(stored.filter(run => run.end !== 'error').map(key))
const all = pick(o.arms, Object.keys(ARMS)).flatMap(name => pick(o.tasks, tasks.map(t => t.id)).flatMap(id =>
  Array.from({ length: Number(o.repeats) }, (_, i) => ({ name, task: tasks.find(t => t.id === id), repeat: i + 1, version: versions[name] }))))
const todo = shuffled(all, o.seed).filter(run => !finished.has(key(run)))
if (!o.load) console.log(`${all.length} runs, ${all.length - todo.length} already stored, ${todo.length} to do, ${parallel} at a time`)
if (o.dry) { for (const run of todo) console.log(key(run)); process.exit() }

mkdirSync(o.load ? dirname(out) : transcripts, { recursive: true })
if (o.host) {
  execFileSync('ssh', [...SSH, 'mkdir', '-p', `${folder}/repo`, `${folder}/runs`])
  execFileSync('rsync', ['-a', '--delete', '--exclude', '.git', '--exclude', 'bench/results', '-e', `ssh ${SSH.slice(0, -1).join(' ')}`, `${REPO}/`, `${o.host}:${folder}/repo/`])
}

if (o.load) {
  const names = ['', ...pick(o.arms, Object.keys(ARMS))], sizes = {}
  await Promise.all(Array.from({ length: parallel }, async () => {
    while (names.length) { const name = names.shift(); sizes[name] = await firstRequest(name) }
  }))
  const own = Object.fromEntries(Object.keys(ARMS).filter(name => sizes[name]).map(name => [name, sizes[name] - sizes['']]))
  writeFileSync(join(dirname(out), 'load.json'), `${JSON.stringify(own, null, 2)}\n`)
  console.log(own)
  process.exit()
}

let errorsInARow = 0
await Promise.all(Array.from({ length: parallel }, async () => {
  while (todo.length && errorsInARow < 3 && !stopping) {
    const run = todo.shift()
    const line = await one(run).catch(error => {
      console.error(error.message)
      return { arm: run.name, version: run.version, task: run.task.id, set: run.task.set, repeat: run.repeat, ok: false, end: 'error', why: 'the browser side failed' }
    })
    if (stopping) break
    errorsInARow = line.end === 'error' ? errorsInARow + 1 : 0
    appendFileSync(out, `${JSON.stringify(line)}\n`)
    const t = line.tokens
    console.log(`${line.ok ? 'ok  ' : 'FAIL'} ${line.arm} ${line.task} ${line.repeat}${t ? `, ${line.seconds} s, ${line.calls} calls, ${t.fresh + t.written + t.read} in, ${t.output} out` : ''}${line.ok ? '' : `, ${line.why}`}`)
  }
}))
model?.stop()
if (stopping) fail('Stopped and cleaned up. Run the same command again to go on.')
if (errorsInARow >= 3) fail('Stopped after three errors in a row. Fix the cause and run the same command again: finished runs are kept.')
process.exit()
