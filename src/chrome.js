// Find Chrome, start our own copy, or join one that is already running.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, platform } from 'node:os'
import { join, resolve } from 'node:path'
import { Pipe, Socket } from './cdp.js'

export const HOME = resolve(process.env.AGENT_BROWSER_HOME || join(homedir(), '.agent_browser'))

const PLACES = {
  darwin: [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  ],
  linux: [
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
    '/usr/bin/microsoft-edge', '/usr/bin/brave-browser',
  ],
  win32: ['ProgramFiles', 'ProgramFiles(x86)', 'LocalAppData'].flatMap(k => {
    const base = process.env[k]
    return base ? [
      join(base, 'Google/Chrome/Application/chrome.exe'),
      join(base, 'Microsoft/Edge/Application/msedge.exe'),
      join(base, 'Chromium/Application/chrome.exe'),
    ] : []
  }),
}

export function findChrome() {
  const asked = process.env.AGENT_BROWSER_CHROME || process.env.CHROME_PATH
  if (asked) {
    if (existsSync(asked)) return asked
    throw new Error(`no browser at ${asked}`)
  }
  const found = (PLACES[platform()] || PLACES.linux).find(p => existsSync(p))
  if (!found) throw new Error('Chrome was not found. Install it, or set AGENT_BROWSER_CHROME to its path')
  return found
}

export const SIZE = [1280, 720]

// Our own Chrome. It talks over a private pipe, so no other program on the
// machine can drive it, and it cannot outlive us as a zombie.
export async function launch({ profile, show = false, size = SIZE }) {
  const path = findChrome(), extra = (process.env.AGENT_BROWSER_FLAGS || '').split(/\s+/).filter(Boolean)
  const try_ = agent => start(path, profile, show, size, agent ? [`--user-agent=${agent}`, ...extra] : extra)
  // macOS was seen killing Chrome in the moment it started. Then it gets a second try.
  const begin = agent => try_(agent).catch(error => { if (error.killed) return try_(agent); throw error })
  if (show || extra.some(flag => flag.startsWith('--user-agent'))) return begin()

  // Hidden Chrome calls itself HeadlessChrome, and some sites then send a different page.
  // Only the start flag fixes that everywhere (popups, workers) and keeps the client hints.
  // It holds the version, which the first start on a machine or after an update has to learn.
  const agents = remembered(), major = text => /Chrome\/(\d+)/.exec(text)?.[1]
  for (let tries = 0; ; tries++) {
    const chrome = await begin(agents[path])
    const { userAgent, product } = await chrome.wire.send('Browser.getVersion')
    const headless = /Headless/.test(userAgent)
    if (tries === 2 || (!headless && major(userAgent) === major(product))) return chrome
    agents[path] = headless ? userAgent.replace('Headless', '') : undefined
    writeFileSync(join(HOME, 'agents.json'), JSON.stringify(agents), { mode: 0o600 })
    await stop(chrome)
  }
}

function remembered() {
  try { return JSON.parse(readFileSync(join(HOME, 'agents.json'), 'utf8')) } catch { return {} }
}

async function start(path, profile, show, size, extra) {
  const dir = join(HOME, 'profiles', profile)
  mkdirSync(join(dir, 'Default'), { recursive: true, mode: 0o700 })
  prepare(join(dir, 'Default', 'Preferences'))
  const flags = [
    '--remote-debugging-pipe',
    `--user-data-dir=${dir}`,
    `--window-size=${size.join(',')}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--no-service-autorun',
    '--hide-crash-restore-bubble',
    '--disable-search-engine-choice-screen',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    // Without this Chrome throws away every press and key that comes before a new page is drawn for the first time.
    '--allow-pre-commit-input',
    '--disable-features=Translate,OptimizationHints,MediaRouter,DialMediaRouteProvider',
    // The same cookie store in both modes: a login made with `show` still works hidden.
    '--password-store=basic',
    '--use-mock-keychain',
  ]
  if (!show) flags.push('--headless=new', '--mute-audio', '--hide-scrollbars')
  const exposed = platform() === 'linux' && process.getuid() === 0
  if (exposed) flags.push('--no-sandbox')
  let command = [path, ...flags, ...extra, 'about:blank']
  // Where Linux keeps the memory of crashed programs, a page that crashes takes minutes to be over.
  if (platform() === 'linux') command = ['/bin/sh', '-c', 'ulimit -c 0; exec "$0" "$@"', ...command]
  const child = spawn(command[0], command.slice(1), { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] })
  let noise = ''
  child.stderr.on('data', d => { noise = (noise + d).slice(-2000) })
  const ended = new Promise(done => {
    child.once('error', error => done(error))
    child.once('close', (code, signal) => done(Object.assign(new Error(startupHelp(code, signal, noise)), { killed: !!signal })))
  })
  const wire = new Pipe(child)
  try {
    await wire.send('Browser.getVersion', {}, undefined, 30000)
  } catch (error) {
    if (error.timeout) child.kill('SIGKILL')
    throw error.timeout ? new Error('Chrome started but does not answer') : await ended
  }
  return { wire, child, own: true, show, exposed, dir }
}

const NO_PRELOADING = 2

function prepare(file) {
  let settings = {}
  if (existsSync(file)) try { settings = JSON.parse(readFileSync(file, 'utf8')) } catch { return }
  const before = JSON.stringify(settings), set = (group, values) => { settings[group] = { ...settings[group], ...values } }
  // After a login with a password from a known leak, Chrome opens a warning of its own over the
  // tab. Pages, pictures and we cannot see it, and from then on no click reaches the page.
  set('profile', { password_manager_leak_detection: false })
  // A page may ask Chrome to load others ahead of time. They would come past the list of allowed sites.
  set('net', { network_prediction_options: NO_PRELOADING })
  // What is typed into forms, like card numbers and tax ids, is not for Chrome to keep.
  set('autofill', { profile_enabled: false, credit_card_enabled: false })
  settings.credentials_enable_service ??= false
  settings.profile.password_manager_enabled ??= false
  if (JSON.stringify(settings) !== before) writeFileSync(file, JSON.stringify(settings), { mode: 0o600 })
}

export async function stop({ wire, child, dir }) {
  const over = () => child.exitCode !== null || child.signalCode !== null
  const gone = over() ? null : new Promise(done => child.once('exit', done))
  await wire.send('Browser.close', {}, undefined, 3000).catch(() => {})
  let timer
  await Promise.race([gone, new Promise(done => { timer = setTimeout(done, 4000) })])
  clearTimeout(timer)
  if (!over()) { child.kill('SIGKILL'); await gone }
  wire.close()
  forget(dir)
}

// The list of open tabs holds what was typed into them. We never open those tabs again.
const forget = dir => { try { rmSync(join(dir, 'Default', 'Sessions'), { recursive: true, force: true }) } catch {} }

const PROFILE_IN_USE = 21 // how Chrome ends then, on Windows without a word

function startupHelp(code, signal, noise) {
  if (code === 0 || code === PROFILE_IN_USE || /user data directory is already in use|ProcessSingleton|SingletonLock/i.test(noise))
    return 'this profile is open in another Chrome. Close that one, or use another profile'
  if (/sandbox/i.test(noise))
    return 'Chrome could not start its sandbox here. In a container set AGENT_BROWSER_FLAGS=--no-sandbox'
  const last = noise.trim().split('\n').pop()
  return `Chrome stopped while starting (${signal || 'code ' + code})${last ? ': ' + last.slice(0, 200) : ''}`
}

const USER_DATA = {
  darwin: ['Library/Application Support/Google/Chrome', 'Library/Application Support/Google/Chrome Beta', 'Library/Application Support/Chromium'],
  linux: ['.config/google-chrome', '.config/google-chrome-beta', '.config/chromium'],
  win32: ['AppData/Local/Google/Chrome/User Data', 'AppData/Local/Google/Chrome Beta/User Data'],
}

// The Chrome a person already uses. Chrome asks that person to allow it, once per connection.
export async function join_(where) {
  if (where) return { wire: await Socket.open(await address(where)), own: false, show: true }
  const shared = (USER_DATA[platform()] || USER_DATA.linux).map(dir => join(homedir(), dir, 'DevToolsActivePort')).filter(existsSync)
  if (!shared.length) throw new Error('your Chrome is not sharing yet. In that Chrome open chrome://inspect/#remote-debugging, switch it on, then run this again')
  for (const file of shared) {
    // The file stays behind when Chrome closes, so only a connection proves anything.
    const [port, path] = readFileSync(file, 'utf8').trim().split('\n')
    const wire = await Socket.open(`ws://127.0.0.1:${port}${path}`).catch(() => null)
    if (wire) return { wire, own: false, show: true }
  }
  throw new Error('could not join your Chrome: it is closed, sharing is off in chrome://inspect/#remote-debugging, or nobody pressed Allow')
}

async function address(where) {
  if (/^wss?:/.test(where)) return where
  const at = /^\d+$/.test(where) ? `http://127.0.0.1:${where}` : where
  const reply = await fetch(new URL('/json/version', at)).catch(() => null)
  if (!reply?.ok) throw new Error(`no Chrome answers at ${at}`)
  return (await reply.json()).webSocketDebuggerUrl
}
