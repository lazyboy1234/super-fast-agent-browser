// The background process. It keeps the browsers and the sessions between two
// commands, and ends by itself when nobody has needed it for a while.
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { Browser } from './browser.js'
import { HOME, SIZE, join_, launch } from './chrome.js'
import { VERSION, claim, release } from './door.js'
import { redactor } from './report.js'
import { Session } from './session.js'

const IDLE = (+process.env.AGENT_BROWSER_IDLE || 30) * 60000
const newer = (a, b) => a.localeCompare(b, 'en', { numeric: true }) > 0

class Host {
  sessions = new Map()
  browsers = new Map() // name -> Promise<Browser>
  shown = new Set()
  moving = null
  #hidden = new Map() // value -> name
  #redact = null

  // All sessions share the logins of a browser, so what one has typed can stand on the page of another.
  learn(values, used) {
    for (const [name, value] of values) {
      const old = this.#hidden.get(value)
      if (old === name || (old && !used[name])) continue
      this.#hidden.set(value, name)
      this.#redact = null
    }
  }

  get known() { return [...this.#hidden].map(([value, name]) => [name, value]) }

  redact(text) {
    this.#redact ??= redactor(this.known)
    return this.#redact(text)
  }

  session(name) {
    if (!this.sessions.has(name)) this.sessions.set(name, new Session(name, this))
    return this.sessions.get(name)
  }

  browser(which) {
    if (!this.browsers.has(which)) {
      const browser = this.#start(which)
      this.browsers.set(which, browser)
      browser.catch(() => this.browsers.delete(which))
    }
    return this.browsers.get(which)
  }

  async #start(which) {
    const downloads = join(HOME, 'downloads')
    mkdirSync(downloads, { recursive: true, mode: 0o700 })
    const chrome = /^(mine|\d+|(wss?|https?):.*)$/.test(which) ? await join_(which === 'mine' ? undefined : which) : await this.#launch(which)
    const browser = new Browser(chrome, { downloads, size: SIZE })
    browser.onclose = () => this.browsers.delete(which)
    return browser.start()
  }

  // A Chrome that is just quitting still holds its profile for a moment.
  async #launch(profile) {
    for (const end = Date.now() + 6000; ;) {
      try { return await launch({ profile, show: this.shown.has(profile) }) } catch (error) {
        if (!/open in another Chrome/.test(error.message) || Date.now() > end) throw error
        await sleep(300)
      }
    }
  }

  // A Chrome that hangs would make every later command hang too.
  async check(session) {
    const browser = await this.browsers.get(session.which)?.catch(() => null)
    if (!browser || browser.closed) return
    const answer = await browser.wire.send('Browser.getVersion', {}, undefined, 5000).catch(error => error)
    if (answer.timeout && browser.own) browser.child.kill('SIGKILL')
    if (answer.timeout) browser.wire.close()
  }

  // The same profile again with or without a window. Chrome has to start anew for
  // that, so the logins of private sessions are carried over by hand.
  async reopen(session, show) {
    const { which } = session, old = await this.browser(which)
    if (!old.own) throw new Error('that Chrome belongs to a person and has its window already')
    if (!!old.show === show) return true
    if (show && process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
      throw new Error('this machine has no screen (DISPLAY is not set), so there can be no window')
    }
    let done
    this.moving = new Promise(go => { done = go })
    try {
      const here = [...this.sessions.values()].filter(s => s.places.some(p => p.tab.browser === old))
      for (const end = Date.now() + 30000; here.some(s => s !== session && s.acting) && Date.now() < end;) await sleep(50)
      const cookies = async browserContextId => (await old.wire.send('Storage.getCookies', { browserContextId })).cookies
      const fresh = new Map()
      for (const [name, context] of old.contexts) fresh.set(name, await cookies(context))
      const pages = here.flatMap(s => s.places.map(p => ({ s, p, url: p.tab.url })))
      await old.close()
      this.browsers.delete(which)
      this.shown[show ? 'add' : 'delete'](which)
      const browser = await this.browser(which).catch(async error => {
        this.shown.delete(which)
        if (!show) throw error
        await this.browser(which)
        throw error
      })
      for (const { s, p, url } of pages) {
        p.tab = await browser.open(s.name, { fresh: s.fresh })
        await s.prepare(p.tab)
        if (fresh.has(s.name)) {
          await browser.wire.send('Storage.setCookies', { cookies: fresh.get(s.name), browserContextId: browser.contexts.get(s.name) })
          fresh.delete(s.name)
        }
        Object.assign(p, { known: null, view: null, shown: false, more: {} })
        if (url !== 'about:blank') await p.tab.goto(url)
      }
    } finally {
      this.moving = null
      done()
    }
  }

  async end(only) {
    const ended = only ? [only] : [...this.sessions.values()], n = ended.filter(s => s.places.length).length
    for (const session of ended) {
      this.sessions.delete(session.name)
      await session.leave()
      session.forget()
    }
    if (!this.sessions.size) await this.quit()
    return n
  }

  async rest() {
    if (process.uptime() * 1000 < IDLE) return
    for (const session of this.sessions.values()) {
      if (session.busy || Date.now() - session.usedAt < IDLE) continue
      session.save(true)
      this.sessions.delete(session.name)
      await session.leave()
    }
    if (!this.sessions.size && !talking.size) { await this.quit(); process.exit() }
  }

  async quit() {
    this.leaving = true
    release()
    const open = await Promise.allSettled(this.browsers.values())
    await Promise.all(open.map(b => b.value?.close()))
  }
}

const host = new Host(), talking = new Set(), LONGEST = 64e6

function read(line) {
  try {
    const request = JSON.parse(line)
    if (Array.isArray(request.steps) && request.session) return request
  } catch {}
}

const server = createServer(socket => {
  const cancel = new AbortController()
  let text = ''
  const send = message => { if (!socket.destroyed) socket.write(JSON.stringify(message) + '\n') }
  const beat = setInterval(send, 2000, {})
  talking.add(socket)
  socket.setEncoding('utf8')
  socket.on('error', () => {})
  socket.on('close', () => { clearInterval(beat); talking.delete(socket); cancel.abort() })
  socket.on('data', async chunk => {
    text += chunk
    if (!chunk.endsWith('\n') && text.length < LONGEST) return
    const request = read(text)
    text = ''
    let code = 1
    if (request) code = await answer(request, send, cancel.signal).catch(error => { send({ out: host.redact(error.message) }); return 1 })
    else send({ out: 'the background process did not understand this' })
    clearInterval(beat)
    socket.end(JSON.stringify(code === null ? { again: true } : { code }) + '\n')
    if (host.leaving) setTimeout(() => process.exit(), 20)
  })
  send({ hello: VERSION })
})

async function answer(request, send, signal) {
  if (host.leaving) return null
  if (newer(request.version, VERSION)) {
    const inUse = [...host.sessions.values()].some(s => s.busy || (s.name !== request.session && Date.now() - s.usedAt < 300000))
    if (!inUse) {
      for (const session of host.sessions.values()) session.save()
      await host.quit()
      return null
    }
    send({ out: `(the background process is still version ${VERSION}. It is replaced as soon as no other session is at work)` })
  }
  const session = host.session(request.session)
  const waiting = setTimeout(send, 1500, { out: `(waiting: another command of session ${request.session} is still running. To work side by side use -s NAME)` })
  return session.turn(async () => {
    clearTimeout(waiting)
    if (signal.aborted) return 1
    send({ start: true })
    await host.check(session)
    return session.run(request, { write: out => send({ out }), image: request.images && (image => send({ image })), signal })
  })
}

if (await claim(server)) {
  setInterval(() => host.rest(), Math.min(IDLE / 4, 60000))
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, async () => {
    for (const session of host.sessions.values()) session.save()
    await host.quit()
    process.exit()
  })
  process.on('SIGHUP', () => {})
} else process.exit()
