// The command. It reads the steps, hands them to the background process, and
// prints what comes back.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import { HOME } from './chrome.js'
import { VERSION, killStuck, reach, reachOrStart } from './door.js'
import { Misread, TEXTS, help, join, namesIn, parse, parseArgs } from './script.js'

const SILENT = 15000

export async function main(args) {
  const out = text => process.stdout.write(text + '\n')
  // `superfast look | head` closes our output early, and that is fine.
  process.stdout.on('error', () => {})
  try {
    let session
    const at = /^(-s|--session)$/.test(args[0]) ? 0 : args.length > 2 && /^(-s|--session)$/.test(args.at(-2)) ? args.length - 2 : -1
    if (at >= 0) {
      if (!args[at + 1]) throw new Misread('-s needs a name')
      session = args[at + 1]
      args = args.toSpliced(at, 2)
    }
    if (/^(-[vV]|--version)$/.test(args[0])) return out(VERSION), 0
    const helpFlag = /^(-h|--help)$/
    if (helpFlag.test(args[0])) args = ['help', ...args.slice(1, 2)]
    else if (helpFlag.test(args.at(-1))) args = ['help', args[0]]
    if (args[0] === 'mcp') return (await import('./mcp.js')).serve(session)
    const typed = !args.length || args[0] === '-' ? await input() : null
    const steps = await expand(typed === null ? parseArgs(args) : parse(typed))
    const question = steps.find(s => s.verb === 'help')
    if (question || !steps.length) return out(help(question?.words[0]?.t)), 0
    if (steps.length === 1 && steps[0].verb === 'stop' && !(await reach().then(s => s?.destroy()))) return out('nothing is running'), 0

    const cancel = new AbortController()
    process.once('SIGINT', () => cancel.abort())
    process.once('SIGTERM', () => cancel.abort())
    return await send(request(steps, session), { out, signal: cancel.signal })
  } catch (error) {
    out(await safe(error.message))
    return error.code === 2 ? 2 : 1
  }
}

export const request = (steps, session) => ({
  steps, session: session || ownSession(), secrets: secrets(steps), hidden: hidden(steps), cwd: process.cwd(), allow: process.env.SUPERFAST_ALLOW,
})

// Agents that work at the same time must not share tabs, and most of them have an id of their own.
const ownSession = () => process.env.SUPERFAST_SESSION || process.env.CLAUDE_CODE_SESSION_ID || process.env.CODEX_THREAD_ID || 'main'

const textsOf = steps => steps.flatMap(s => [...s.words.map(w => w.t), ...Object.values(s.flags).filter(v => typeof v === 'string')])
const used = steps => [...new Set(textsOf(steps).flatMap(namesIn))]
const valuesOf = names => names.map(name => [name, process.env[name]]).filter(([, value]) => value)

// The values to fill in.
function secrets(steps) {
  const found = {}
  for (const name of used(steps)) {
    if (!process.env[name]) throw new Misread(`$${name} is ${process.env[name] === '' ? 'empty' : 'not set'} in your environment. For the text itself write '$${name}' in single quotes, in a script`)
    found[name] = process.env[name]
  }
  return found
}

// The values that must not be printed, as [name, value]. A page can show one that was typed
// yesterday or by another agent, so all that we know of go along every time.
function hidden(steps) {
  const texts = textsOf(steps), filled = used(steps.filter(s => TEXTS.has(s.verb)))
  const named = used(steps).filter(name => filled.includes(name) || !isPlace(process.env[name]))
  const known = remembered(named.filter(name => !COMMON.test(name) && !isPlace(process.env[name])))
  // With a step as arguments the shell has already put the value in.
  const guessed = likely().filter(([, value]) => isTelling(value) || texts.some(t => value.length > 5 ? t.includes(value) : t === value))
  return [...valuesOf([...named, ...known]), ...guessed]
}

// AUTH_TYPE=password, KEY=1: to hide these everywhere would only spoil other pages.
const isTelling = value => value.length > 5 && !/^[a-z]{1,11}$/i.test(value)

// The names that were used as $NAME before, on this machine. Only the names, never a value.
const COMMON = /^(USER|USERNAME|LOGNAME|HOST|HOSTNAME|LANG)$/
function remembered(more = []) {
  const file = resolve(HOME, 'names')
  let known = []
  try { known = readFileSync(file, 'utf8').split('\n').filter(Boolean) } catch {}
  const fresh = more.filter(name => !known.includes(name))
  if (fresh.length) try {
    mkdirSync(HOME, { recursive: true, mode: 0o700 })
    appendFileSync(file, fresh.join('\n') + '\n', { mode: 0o600 })
  } catch {}
  return known
}

// For what is printed without the background process.
export async function safe(text) {
  const { redactor } = await import('./report.js')
  return redactor([...valuesOf(remembered()), ...likely()])(text)
}

const SECRETLY = /pass|secret|token|api_?key|credential|(^|_)(pw|pwd|pin|otp|key|auth|licen[cs]e|card|cvv|cvc|iban|ssn)(_|$)/i
// How many tokens a model may write is no secret, and neither is a switch or the folder we are in.
const SWITCH = /^(true|false|yes|no|on|off|enabled|disabled|none|null|auto|basic|bearer)$/i
const HARMLESS = ([name, value]) => (/tokens$/i.test(name) && /^\d+$/.test(value)) || /^(OLD)?PWD$/.test(name) || SWITCH.test(value) || isPlace(value)
const likely = () => Object.entries(process.env).filter(entry => entry[1] && SECRETLY.test(entry[0]) && !HARMLESS(entry))

// A file, or the address of a login page. A web address can be a secret too: with a password, a query or a long key in it.
const isPlace = value => (isAbsolute(value) && existsSync(value)) ||
  (/^(https?|wss?):\/\/[^\s@?#]+$/i.test(value) && !value.split(/[^\w-]+/).some(part => part.length > 15 && /\d/.test(part)))

export async function expand(steps, depth = 0) {
  const all = []
  for (const step of steps) {
    if (step.verb !== 'run') { all.push(step); continue }
    const file = join(step.words)
    if (depth > 9) throw new Misread(`${file} runs itself`)
    let text
    try { text = readFileSync(resolve(file), 'utf8') } catch { throw new Misread(`there is no file ${resolve(file)}`) }
    try { all.push(...await expand(parse(text), depth + 1)) } catch (error) {
      if (error.code === 2) error.message = `${file}, ${error.message}`
      throw error
    }
  }
  return all
}

// Nothing to read and nobody typing: show the help, and never wait for ever.
async function input() {
  const { stdin } = process
  if (stdin.isTTY) return 'help'
  let text = ''
  const silent = setTimeout(() => stdin.destroy(new Misread('no steps came in. Use: superfast STEP, or superfast <<\'E\' ... E')), 10000)
  stdin.setEncoding('utf8')
  for await (const chunk of stdin) { clearTimeout(silent); text += chunk }
  clearTimeout(silent)
  return text
}

// A request is sent again only when it is certain that no step of it has begun.
export async function send(request, { out, image, signal }) {
  const line = JSON.stringify({ ...request, version: VERSION, images: !!image }) + '\n'
  for (let tries = 0; tries < 5; tries++) {
    const socket = await reachOrStart()
    const end = await talk(socket, line, { out, image, signal })
    if (end.code !== undefined) return end.code
    if (end.stuck) killStuck(socket.number)
    if (end.started) {
      out('the background process ended during this step, so it is not known what the step did. Do not repeat it blindly. Next: open the page again and look')
      return 3
    }
  }
  throw new Error('the background process keeps ending. Next: superfast stop all, then try again')
}

function talk(socket, line, { out, image, signal }) {
  return new Promise(done => {
    let text = '', started = false, timer
    const end = result => { clearTimeout(timer); signal?.removeEventListener('abort', cancelled); socket.destroy(); done(result) }
    const cancelled = () => end({ code: 130 })
    const listen = () => { clearTimeout(timer); timer = setTimeout(end, SILENT, { stuck: true, started }) }
    if (signal?.aborted) return cancelled()
    signal?.addEventListener('abort', cancelled)
    socket.setEncoding('utf8')
    socket.on('error', () => {})
    socket.on('close', () => end({ started }))
    socket.on('data', chunk => {
      listen()
      text += chunk
      const rows = text.split('\n')
      text = rows.pop()
      for (const row of rows) {
        const message = JSON.parse(row)
        if (message.hello) socket.write(line)
        if (message.start) started = true
        if (message.out !== undefined) out(message.out)
        if (message.image) image?.(message.image)
        if (message.code !== undefined) end({ code: message.code })
        if (message.again) end({})
      }
    })
    listen()
  })
}
