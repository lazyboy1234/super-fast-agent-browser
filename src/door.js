// Where the background process is found, and how one is started.
// Every process takes the next number for its socket. A dead socket can then be
// told from a live one, and two that start at the same moment end up as one.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { accessSync, chmodSync, closeSync, constants, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { HOME } from './chrome.js'

export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version
const WINDOWS = process.platform === 'win32'
const ID = createHash('sha256').update(HOME).digest('hex').slice(0, 12)

// Everything we keep is in one folder, so a folder that is closed to us needs one answer.
function writing(work) {
  try { return work() } catch (error) {
    if (!/^(EACCES|EPERM|EROFS)$/.test(error.code)) throw error
    throw new Error(`cannot write in ${HOME} (${error.code}). Next: set AGENT_BROWSER_HOME to a folder you can write to`)
  }
}

let made
export function runFolder() {
  if (made) return made
  let dir = join(HOME, 'run')
  if (dir.length > 85) dir = join(tmpdir(), 'agent_browser-' + ID)
  writing(() => mkdirSync(dir, { recursive: true, mode: 0o700 }))
  if (!WINDOWS) {
    const { uid, mode } = lstatSync(dir)
    if (uid !== process.getuid()) throw new Error(`${dir} belongs to another user. Set AGENT_BROWSER_HOME to a folder of your own`)
    if (mode & 0o077) chmodSync(dir, 0o700)
  }
  return made = dir
}

const numbers = () => WINDOWS ? [1] : readdirSync(runFolder()).flatMap(f => /^(\d+)\.sock$/.exec(f)?.[1] ?? []).map(Number).sort((a, b) => b - a)
const address = n => WINDOWS ? `\\\\.\\pipe\\agent_browser-${ID}` : join(runFolder(), n + '.sock')
const pidFile = n => join(runFolder(), n + '.pid')

function dial(n) {
  return new Promise((resolve, reject) => {
    const socket = connect(address(n))
    socket.once('connect', () => { socket.removeAllListeners('error'); resolve(Object.assign(socket, { number: n })) })
    socket.once('error', error => {
      if (error.code === 'EPERM' || error.code === 'EACCES') reject(new Error(`this shell may not talk to the background process (${error.code} on ${address(n)}). If it is a sandbox, allow agent_browser to run outside it`))
      else resolve(null)
    })
  })
}

export async function reach() {
  const [newest] = numbers()
  return newest === undefined ? null : dial(newest)
}

export async function reachOrStart() {
  let socket = await reach(), failed, running = false, starts = 0
  if (socket) return socket
  const log = join(runFolder(), 'background.log')
  writing(() => { mkdirSync(HOME, { recursive: true, mode: 0o700 }); accessSync(HOME, constants.W_OK) })
  for (const end = Date.now() + 15000; Date.now() < end && !failed;) {
    if (!running && starts++ < 4) {
      running = true
      const file = writing(() => openSync(log, 'w', 0o600))
      const child = spawn(process.execPath, [fileURLToPath(new URL('./server.js', import.meta.url))], {
        detached: true, windowsHide: true, cwd: HOME, stdio: ['ignore', file, file],
        env: { ...process.env, AGENT_BROWSER_HOME: HOME }, // it runs in another folder
      })
      child.once('error', error => { failed = error.message })
      child.once('exit', () => { running = false })
      child.unref()
      closeSync(file)
    }
    await sleep(15)
    if (socket = await reach()) return socket
  }
  const said = failed || readFileSync(log, 'utf8').trim().split('\n').slice(-3).join(' ')
  throw new Error(`the background process did not start${said ? ': ' + said.slice(0, 400) : ''}`)
}

// A process that holds its socket but does not answer is stuck for good.
export function killStuck(n) {
  try { process.kill(+readFileSync(pidFile(n), 'utf8'), 'SIGKILL') } catch {}
}

const listen = (server, path) => new Promise((resolve, reject) => {
  const failed = error => error.code === 'EADDRINUSE' ? resolve(false) : reject(error)
  server.once('error', failed)
  server.listen(path, () => { server.off('error', failed); resolve(true) })
})

async function alive(n) {
  const socket = await dial(n)
  socket?.destroy()
  return !!socket
}

let ours, gate
// From now on nobody is let in: a Windows pipe goes with its server, a socket with its file.
export const release = () => {
  if (!ours) return
  if (WINDOWS) gate.close()
  forget(ours)
}

// Returns true when this process is now the one, false when another already is.
export async function claim(server) {
  for (let tries = 0; tries < 20; tries++) {
    const [newest = 0] = numbers()
    if (!WINDOWS && newest && await alive(newest)) return false
    const mine = WINDOWS ? 1 : newest + 1
    if (!await listen(server, address(mine))) {
      if (WINDOWS) return false
      continue
    }
    writeFileSync(pidFile(mine), String(process.pid), { mode: 0o600 })
    ours = mine
    gate = server
    if (WINDOWS) return true
    const others = numbers().filter(n => n !== mine)
    let first = !others.some(n => n > mine)
    for (const n of others) if (first && await alive(n)) first = false
    for (const n of first ? others : [mine]) forget(n)
    return first
  }
  return false
}

function forget(n) {
  if (!WINDOWS) rmSync(address(n), { force: true })
  rmSync(pidFile(n), { force: true })
}
