// One Chrome and its tabs. A Tab knows how to look at a page, wait for it to
// finish reacting, and press real mouse buttons and keys. It decides nothing.
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, parse } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { stop } from './chrome.js'
import { strokes } from './keys.js'
import { oneLine } from './report.js'

const PAGE_CODE = readFileSync(new URL('./page.js', import.meta.url), 'utf8')
const WORLD = 'agent_browser'
const WAIT_FOR = new Set(['Document', 'Script', 'XHR', 'Fetch', 'Stylesheet'])
const DOCUMENTS = { patterns: [{ urlPattern: '*', resourceType: 'Document' }] }
const FUNCTION = /^\s*(async\b\s*)?(function\b|\([^()]*\)\s*=>|[\w$]+\s*=>)/
const MARKED = /([\uE000\uE002])(\d+)\uE001/g

const within = (work, ms, late) => {
  let timer
  return Promise.race([work, new Promise(done => { timer = setTimeout(done, ms, late) })]).finally(() => clearTimeout(timer))
}

const screen = (width, height, mobile = false) => ({ width, height, screenWidth: width, screenHeight: height, deviceScaleFactor: 0, mobile })
export const siteOf = url => {
  try { const { hostname } = new URL(url); return /^[\d.]+$|:/.test(hostname) ? hostname : hostname.split('.').slice(-2).join('.') } catch { return '' }
}

// Chrome saves under a random name, because it would replace an older file of the same name.
// The name is text of the page: without signs that nobody sees, and no longer than a name is.
export function fileName(wanted) {
  const whole = oneLine(wanted.replace(/[\p{Co}\u200b-\u200f\u2060\ufeff]/gu, '')).replace(/[<>:"/\\|?*]/g, '_').replace(/^\.+/, '').trim() || 'download'
  const [ext] = /\.[\p{L}\p{N}]{1,10}$/u.exec(whole) || [''], letters = [...whole.slice(0, whole.length - ext.length)]
  if (letters.length <= 80 && Buffer.byteLength(whole) < 230) return { name: letters.join(''), ext }
  while (letters.length > 79 || Buffer.byteLength(letters.join('')) > 200) letters.pop()
  return { name: letters.join('').trim() + '…', ext }
}

function named(path, wanted) {
  const { dir } = parse(path), { name, ext } = fileName(wanted)
  let to = join(dir, name + ext)
  for (let n = 1; existsSync(to); n++) to = join(dir, `${name} (${n})${ext}`)
  renameSync(path, to)
  return to
}

// What `net` says of a request that the list of allowed sites held back.
const BARRED = 'BLOCKED (not on the list of allowed sites)'

export class Browser {
  tabs = new Map() // targetId -> Tab
  lines = new Map() // sessionId -> Tab
  contexts = new Map() // session name -> browser context of a throwaway session
  downloads = new Map()
  closed = false
  get #file() { return join(this.dir, 'logins.json') }

  constructor({ wire, child, own, show, exposed, dir }, options = {}) {
    Object.assign(this, { wire, child, own, show, exposed, dir, options, hidden: own && !show })
    wire.on((method, params, sessionId) => this.#event(method, params, sessionId))
  }

  async start() {
    this.version = (await this.wire.send('Browser.getVersion')).product
    await this.wire.send('Target.setDiscoverTargets', { discover: true })
    // In our own Chrome a new window waits for us before it loads anything, so nothing in it is missed.
    if (this.own) await this.wire.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: 'page' }] })
    this.spare = this.own && this.show && [...this.tabs.values()][0]
    await this.#downloadsTo()
    if (this.own) await this.#logins()
    return this
  }

  // Many sites end a login when the browser closes. Ours closes when it has nothing to do, which nobody
  // asked for, so these cookies wait in a file for the next start. After a crash there is none.
  async #keepLogins() {
    const { cookies } = await this.wire.send('Storage.getCookies', {}, undefined, 3000).catch(() => ({ cookies: [] })), kept = cookies.filter(c => c.session)
    rmSync(this.#file, { force: true })
    if (kept.length) writeFileSync(this.#file, JSON.stringify(kept), { mode: 0o600 })
  }

  async #logins() {
    let cookies
    try { cookies = JSON.parse(readFileSync(this.#file, 'utf8')) } catch { return }
    const set = cookies => this.wire.send('Storage.setCookies', { cookies })
    // One that Chrome refuses would keep all the others out.
    await set(cookies).catch(() => Promise.all(cookies.map(c => set([c]).catch(() => {}))))
    rmSync(this.#file, { force: true })
  }

  #downloadsTo(browserContextId) {
    const { downloads } = this.options
    return this.wire.send('Browser.setDownloadBehavior', this.own && downloads
      ? { behavior: 'allowAndName', downloadPath: downloads, eventsEnabled: true, browserContextId }
      : { behavior: 'default', eventsEnabled: true }).catch(() => {})
  }

  async open(owner, { fresh = false } = {}) {
    let browserContextId
    if (fresh) {
      browserContextId = this.contexts.get(owner)
      if (!browserContextId) {
        ({ browserContextId } = await this.wire.send('Target.createBrowserContext', { disposeOnDetach: true }))
        this.contexts.set(owner, browserContextId)
        await this.#downloadsTo(browserContextId)
      }
    }
    const { spare } = this
    if (spare && !fresh) {
      this.spare = null
      if (!spare.closed) return this.#adopt(spare.targetId, owner)
    }
    // Behind another tab a page is drawn once a second, and slow to the touch. A hidden window for each costs little.
    const newWindow = this.hidden && this.busy
    this.busy = true
    const { targetId } = await this.wire.send('Target.createTarget', { url: 'about:blank', browserContextId, newWindow, background: !this.own })
    return this.#adopt(targetId, owner)
  }

  async #adopt(targetId, owner, opener, sessionId) {
    let tab = this.tabs.get(targetId)
    if (!tab) {
      tab = new Tab(this, targetId, owner, opener)
      this.tabs.set(targetId, tab)
      tab.ready = (async () => {
        sessionId ??= (await this.wire.send('Target.attachToTarget', { targetId, flatten: true })).sessionId
        this.lines.set(sessionId, tab)
        await tab.begin(sessionId)
      })()
    }
    tab.owner ??= owner
    try { await tab.ready } catch (error) { this.tabs.delete(targetId); throw error }
    return tab
  }

  #popup(targetId, opener, sessionId) {
    const tab = this.#adopt(targetId, opener.owner, opener, sessionId).catch(() => null)
    opener.children.push(tab)
    opener.activity++
  }

  #event(method, params, sessionId) {
    if (method === 'closed') {
      this.closed = true
      for (const tab of this.tabs.values()) { tab.closed = true; tab.gone?.() }
      this.tabs.clear()
      this.onclose?.()
      return
    }
    if (method === 'Target.attachedToTarget') {
      const { targetId, openerId, type } = params.targetInfo
      if (sessionId) {
        const tab = this.lines.get(sessionId)
        if (!tab) return
        this.lines.set(params.sessionId, tab)
        tab.join(params.sessionId, targetId).catch(() => {})
      } else if (this.own && type === 'page' && !this.tabs.has(targetId)) {
        const opener = this.tabs.get(openerId)
        if (opener) this.#popup(targetId, opener, params.sessionId)
        else this.#adopt(targetId, undefined, undefined, params.sessionId).catch(() => {})
      } else this.wire.send('Runtime.runIfWaitingForDebugger', {}, params.sessionId).catch(() => {})
      return
    }
    if (method === 'Target.detachedFromTarget') {
      const tab = this.lines.get(params.sessionId)
      this.lines.delete(params.sessionId)
      tab?.leave(params.sessionId)
      return
    }
    if (method === 'Target.targetCreated') {
      const { targetId, type, openerId } = params.targetInfo
      const opener = this.tabs.get(openerId)
      if (!this.own && type === 'page' && opener && !this.tabs.has(targetId)) this.#popup(targetId, opener)
      return
    }
    if (method === 'Target.targetInfoChanged') {
      const tab = this.tabs.get(params.targetInfo.targetId)
      if (tab) { tab.title = params.targetInfo.title; tab.url = params.targetInfo.url }
      return
    }
    if (method === 'Target.targetDestroyed' || method === 'Target.targetCrashed') {
      const tab = this.tabs.get(params.targetId)
      if (!tab) return
      tab.closed = true
      tab.gone?.()
      tab.crashed = method === 'Target.targetCrashed'
      this.tabs.delete(params.targetId)
      for (const line of tab.sessions) this.wire.drop(line)
      if (tab.crashed) this.wire.send('Target.closeTarget', { targetId: tab.targetId }).catch(() => {})
      return
    }
    if (method === 'Browser.downloadWillBegin') {
      const tab = [...this.tabs.values()].find(t => t.frames.has(params.frameId))
      // What a person saves in their own Chrome is their own affair.
      if (!tab && !this.own) return
      const file = { name: params.suggestedFilename, state: 'inProgress', tab }
      this.downloads.set(params.guid, file)
      if (tab) { tab.navigating = null; tab.activity++ }
      return
    }
    if (method === 'Browser.downloadProgress') {
      const file = this.downloads.get(params.guid)
      if (!file) return
      if (params.state === 'completed') file.path = this.own && this.options.downloads ? named(params.filePath, file.name) : params.filePath
      Object.assign(file, { state: params.state, bytes: params.receivedBytes })
      return
    }
    this.lines.get(sessionId)?.event(method, params, sessionId)
  }

  // With its last tab the window closes, and on Windows Chrome with it: the logins that live in memory
  // would be lost. So an empty tab stays, and the next `open` takes it.
  async keepWindow() {
    if (this.own && this.show && [...this.tabs.values()].every(t => t.closing)) this.spare = await this.open()
  }

  tabsOf(owner) { return [...this.tabs.values()].filter(t => t.owner === owner && !t.closed) }

  async drop(owner) {
    await Promise.all(this.tabsOf(owner).map(t => t.close()))
    const context = this.contexts.get(owner)
    this.contexts.delete(owner)
    if (context) await this.wire.send('Target.disposeBrowserContext', { browserContextId: context }).catch(() => {})
  }

  async close() {
    if (this.closed) return
    if (!this.own) {
      await Promise.all([...this.tabs.values()].map(t => t.close().catch(() => {})))
      return this.wire.close()
    }
    await this.#keepLogins().catch(() => {})
    await stop(this)
  }
}

export class Tab {
  sessions = new Set()
  worlds = new Map() // frameId -> { sessionId, contextId, key }
  frames = new Map() // frameId -> { parent, sessionId, url }
  holders = new Map() // frameId -> { parent, id } the <iframe> element that holds it
  helped = new Map() // frameId -> when we last put our code into it by hand
  seen = new Map() // frameId -> { lines, controls } how a frame looked when it last answered
  pending = new Map()
  requests = []
  log = []
  children = []
  onDialog = new Set()
  activity = 0
  used = 0 // when we last pressed something
  moves = 0
  built = 0 // when the page stood, or 0
  since = 0 // when the step began that we are waiting for
  navigating = null
  dialog = null
  barred = null // the address that a fence kept it from
  sent = false // true when that site got the request all the same
  status = 0
  closed = false
  title = ''
  url = 'about:blank'

  constructor(browser, targetId, owner, opener) {
    Object.assign(this, { browser, wire: browser.wire, targetId, owner, opener, main: targetId, allowed: opener?.allowed })
  }

  send(method, params, timeout) { return this.wire.send(method, params, this.sessionId, timeout) }

  begin(sessionId) {
    this.sessionId = sessionId
    const { hidden, options: { size } } = this.browser
    const extra = [['Emulation.setFocusEmulationEnabled', { enabled: true }]]
    if (hidden && size) extra.push(['Emulation.setDeviceMetricsOverride', screen(...size)])
    return this.join(sessionId, this.main, extra)
  }

  resize(width, height, mobile) { return this.send('Emulation.setDeviceMetricsOverride', screen(width, height, mobile)) }

  // From now on `allowed` is asked before a page or a frame loads, here and in every tab that this one opens.
  async fence(allowed) {
    const first = !this.allowed
    this.allowed = allowed
    // A frame may go away at this very moment. The page itself may not.
    if (first) await Promise.all([...this.sessions].map(s => this.wire.send('Fetch.enable', DOCUMENTS, s).catch(error => { if (s === this.sessionId) throw error })))
  }

  // A page that Chrome had loaded ahead of time gets past the fence. Leave it at once.
  #turnBack(url, frameId, sessionId) {
    if (frameId === this.main) Object.assign(this, { barred: url, sent: true })
    this.wire.send('Page.navigate', { url: 'about:blank', frameId }, sessionId).catch(() => {})
  }

  // Listen to a page, or to a frame from another site that runs in its own process.
  // It may be waiting for us, and a waiting page answers nothing: send everything, then let it run.
  async join(sessionId, frameId, extra = []) {
    this.sessions.add(sessionId)
    this.frames.set(frameId, { ...this.frames.get(frameId), sessionId })
    const send = (method, params) => this.wire.send(method, params, sessionId)
    const optional = extra.map(([method, params]) => send(method, params).catch(() => {}))
    const [{ frameTree }] = await Promise.all([
      send('Page.getFrameTree'),
      send('Page.enable'),
      send('Runtime.enable'),
      send('Network.enable'),
      send('Log.enable'),
      this.allowed && send('Fetch.enable', DOCUMENTS),
      send('Page.setLifecycleEventsEnabled', { enabled: true }),
      send('Runtime.addBinding', { name: 'agent_browser_felt', executionContextName: WORLD }),
      send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_CODE, worldName: WORLD, runImmediately: true }),
      // Frames must not wait for us: Chrome would then hold back every web worker too.
      send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true, filter: [{ type: 'iframe' }] }),
      send('Runtime.runIfWaitingForDebugger'),
      ...optional,
    ])
    this.#addFrames(frameTree, sessionId)
  }

  leave(sessionId) {
    this.sessions.delete(sessionId)
    for (const [id, world] of this.worlds) if (world.sessionId === sessionId) this.worlds.delete(id)
    if (sessionId === this.sessionId) this.closed = true
  }

  #addFrames({ frame, childFrames = [] }, sessionId) {
    const known = this.frames.get(frame.id)
    this.frames.set(frame.id, { parent: frame.parentId ?? known?.parent, sessionId, url: known?.url || frame.url })
    for (const child of childFrames) this.#addFrames(child, sessionId)
  }

  event(method, p, sessionId) {
    switch (method) {
      case 'Runtime.executionContextCreated': {
        const { name, id, uniqueId, auxData } = p.context
        if (name === WORLD) this.worlds.set(auxData.frameId, { sessionId, contextId: id, key: uniqueId })
        return
      }
      case 'Runtime.executionContextDestroyed':
        for (const [frame, world] of this.worlds) if (world.sessionId === sessionId && world.contextId === p.executionContextId) this.worlds.delete(frame)
        return
      case 'Runtime.executionContextsCleared':
        for (const [frame, world] of this.worlds) if (world.sessionId === sessionId) this.worlds.delete(frame)
        return
      case 'Runtime.bindingCalled':
        this.felt?.(JSON.parse(p.payload))
        return
      case 'Page.frameAttached':
        this.frames.set(p.frameId, { parent: p.parentFrameId, sessionId })
        return
      case 'Page.frameDetached':
        if (p.reason !== 'swap') this.frames.delete(p.frameId)
        return
      case 'Page.frameNavigated': {
        const { id, parentId, url, loaderId, unreachableUrl } = p.frame
        const parent = parentId ?? this.frames.get(id)?.parent
        if (id === this.main) {
          this.frames.clear()
          this.holders.clear()
          this.helped.clear()
          this.seen.clear()
          // What the old page was still loading will never be reported as finished.
          for (const [key, request] of this.pending) if (request.loaderId !== loaderId) this.pending.delete(key)
          this.url = unreachableUrl || url
          this.activity++
          this.moves++
          this.built = 0
          this.navigating = p.type === 'BackForwardCacheRestore' ? null : { loaderId, at: Date.now(), committed: true }
        }
        this.frames.set(id, { parent, sessionId, url })
        if (this.allowed && !this.allowed(unreachableUrl || url)) this.#turnBack(url, id, sessionId)
        return
      }
      case 'Page.navigatedWithinDocument':
        if (p.frameId === this.main) { this.url = p.url; this.activity++ }
        return
      case 'Page.lifecycleEvent':
        if (p.frameId === this.main && p.name === 'DOMContentLoaded' && (!this.navigating || this.navigating.loaderId === p.loaderId)) { this.navigating = null; this.built = Date.now() }
        return
      case 'Page.javascriptDialogOpening':
        this.dialog = { type: p.type, message: p.message, value: p.defaultPrompt, sessionId }
        if (p.type === 'alert' || p.type === 'beforeunload') {
          if (p.type === 'alert') (this.alerts ??= []).push(p.message)
          this.answer(true).catch(() => {})
        } else for (const fn of this.onDialog) fn()
        return
      case 'Page.javascriptDialogClosed':
        this.dialog = null
        return
      case 'Page.fileChooserOpened':
        this.chooser?.(p, sessionId)
        return
      case 'Input.dragIntercepted':
        this.dragged?.(p.data)
        return
      case 'Fetch.requestPaused': {
        const { requestId, frameId, networkId, request: { url } } = p, fine = this.allowed(url), frame = this.frames.get(frameId), asked = this.pending.get(networkId)
        if (!fine && frameId === this.main) { this.barred = url; this.activity++ }
        else if (frame) frame.barred = fine ? null : url
        if (!fine && asked) asked.error = BARRED
        // An aborted request leaves the old page where it is.
        this.wire.send(fine ? 'Fetch.continueRequest' : 'Fetch.failRequest', { requestId, errorReason: fine ? undefined : 'Aborted' }, sessionId).catch(() => {})
        return
      }
      case 'Network.requestWillBeSent': {
        const before = this.pending.get(p.requestId)
        if (before && p.redirectResponse) Object.assign(before, { status: p.redirectResponse.status, ms: Date.now() - before.at })
        const request = { id: p.requestId, sessionId, url: p.request.url, method: p.request.method, type: p.type, at: Date.now(), frame: p.frameId, loaderId: p.loaderId }
        const path = request.url.split('?')[0], last = this.requests.findLast(r => r.url.split('?')[0] === path)
        // A long poll goes out again by itself when the last one ends. A search that takes long goes out when we press.
        const rest = request.at - last?.at - last?.ms
        request.longPoll = last?.ms > 2500
        request.polls = request.longPoll && rest < 1000 && (rest < 100 || request.at - this.used > 300)
        this.pending.set(p.requestId, request)
        if (!p.request.url.startsWith('data:')) { this.requests.push(request); if (this.requests.length > 300) this.requests.shift() }
        if (this.#counts(request)) this.activity++
        if (p.type === 'Document' && p.frameId === this.main && p.requestId === p.loaderId) this.navigating = { loaderId: p.loaderId, at: Date.now() }
        return
      }
      case 'Network.responseReceived': {
        const request = this.pending.get(p.requestId)
        if (request) Object.assign(request, { status: p.response.status, mime: p.response.mimeType, heard: Date.now() })
        if (p.type === 'Document' && p.frameId === this.main) {
          this.status = p.response.status
          // "No content" leaves the old page where it is.
          if (this.status === 204 || this.status === 205) this.navigating = null
        }
        if (p.type === 'EventSource' || /event-stream/.test(p.response.mimeType)) this.pending.delete(p.requestId)
        return
      }
      case 'Network.dataReceived': {
        const request = this.pending.get(p.requestId)
        if (request) request.heard = Date.now()
        return
      }
      case 'Network.loadingFinished':
      case 'Network.loadingFailed': {
        const request = this.pending.get(p.requestId)
        this.pending.delete(p.requestId)
        if (!request) return
        request.ms = Date.now() - request.at
        if (method === 'Network.loadingFailed') {
          if (!p.canceled) request.error = p.errorText
          if (this.navigating?.loaderId === p.requestId && !this.navigating.committed) this.navigating = null
        }
        return
      }
      case 'Runtime.exceptionThrown': {
        const d = p.exceptionDetails
        this.#note('error', (d.exception?.description || d.text || '').split('\n')[0], d.url, d.lineNumber)
        return
      }
      case 'Runtime.consoleAPICalled': {
        if (p.executionContextId && [...this.worlds.values()].some(w => w.contextId === p.executionContextId && w.sessionId === sessionId)) return
        const text = p.args.map(a => a.value !== undefined ? String(a.value) : (a.description || a.unserializableValue || a.type).split('\n')[0]).join(' ')
        const at = p.stackTrace?.callFrames[0]
        this.#note(p.type === 'warning' ? 'warn' : p.type, text, at?.url, at?.lineNumber)
        return
      }
      case 'Log.entryAdded':
        if (p.entry.source !== 'network' && p.entry.level !== 'verbose') this.#note(p.entry.level, p.entry.text, p.entry.url, p.entry.lineNumber)
    }
  }

  #note(level, text, url, line) {
    let where = ''
    try { if (url) where = new URL(url).pathname.split('/').pop() + (line === undefined ? '' : ':' + (line + 1)) } catch {}
    this.log.push({ level, text: text.length > 500 ? text.slice(0, 500) + '…' : text, where, page: this.url })
    if (this.log.length > 300) this.log.shift()
  }

  // ---------------------------------------------------------------- talking to page.js
  async #world(frameId) {
    for (let i = 0; i < 60; i++) {
      if (this.closed) throw Object.assign(new Error(this.crashed ? 'the page crashed' : 'the tab was closed'), { gone: true })
      const world = this.worlds.get(frameId)
      if (world) return world
      if (i === 8) this.#help(frameId)
      await sleep(25)
    }
    throw new Error('the page is not answering')
  }

  // Now and then Chrome does not run our code in a frame, or never tells us of the frame. Then do it by hand.
  async #help(frameId) {
    if (Date.now() - (this.helped.get(frameId) || 0) < 2000) return
    this.helped.set(frameId, Date.now())
    const sessionId = this.frames.get(frameId)?.sessionId || this.sessionId
    try {
      const { executionContextId: contextId } = await this.wire.send('Page.createIsolatedWorld', { frameId, worldName: WORLD }, sessionId)
      await this.wire.send('Runtime.evaluate', { expression: PAGE_CODE, contextId }, sessionId)
      if (!this.worlds.has(frameId)) this.worlds.set(frameId, { sessionId, contextId, key: `${sessionId}.${contextId}` })
    } catch (error) {
      if (error.timeout || this.closed || this.worlds.has(frameId)) return
      const line = (await this.wire.send('Target.attachToTarget', { targetId: frameId, flatten: true }).catch(() => ({}))).sessionId
      if (!line) return
      this.browser.lines.set(line, this)
      await this.join(line, frameId).catch(() => {})
    }
  }

  // While confirm() is open the page cannot answer anything, so do not wait for it.
  async ask(frameId, name, ...args) {
    const world = await this.#world(frameId)
    const { result, exceptionDetails } = await this.#unlessDialog(() => this.wire.send('Runtime.callFunctionOn', {
      functionDeclaration: 'async function (name, args) { return ab.pack(await ab[name](...args)) }',
      arguments: [{ value: name }, { value: args.filter(a => a !== undefined) }],
      executionContextId: world.contextId, returnByValue: true, awaitPromise: true,
    }, world.sessionId))
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text)
    return JSON.parse(Buffer.from(result.value, 'base64'))
  }

  async #unlessDialog(work) {
    const answer = await this.#orDialog(work)
    if (!answer) throw Object.assign(new Error(`a ${this.dialog?.type || 'dialog'} window is open`), { dialog: true })
    return answer
  }

  async #object(frameId, id) {
    const world = await this.#world(frameId)
    const { result } = await this.wire.send('Runtime.callFunctionOn', {
      functionDeclaration: 'function (id) { return ab.el(id) }', arguments: [{ value: id }], executionContextId: world.contextId,
    }, world.sessionId)
    return { objectId: result.objectId, sessionId: world.sessionId }
  }

  // The whole page as lines, with frames from other sites put back in their place.
  // Every usable thing gets a key that stays the same as long as the thing lives.
  async view(options) {
    for (let tries = 0; ; tries++) {
      try { return await this.#look(options) } catch (error) {
        // The page moved on while we were reading it.
        if (this.closed || this.dialog || error.timeout || tries === 3) throw error
        await this.settle(Date.now())
      }
    }
  }

  async #look(options = {}) {
    const controls = new Map(), toasts = []
    let first
    const read = async (frameId, depth) => {
      const world = await this.#world(frameId)
      const seen = await this.ask(frameId, 'view', { ...options, fenced: !!this.allowed })
      first ??= seen
      const key = id => world.key + ':' + id
      const mine = seen.controls.map(c => ({ ...c, key: key(c.id), frame: frameId, row: seen.rows[c.row], mate: c.mate && key(c.mate) }))
      for (const c of mine) controls.set(c.key, c)
      for (const toast of seen.toasts) toasts.push({ ...toast, key: key(toast.n) })
      const inner = new Map()
      if (depth < 4) {
        await Promise.all(seen.frames.map(async id => {
          const child = await this.#frameIn(frameId, id).catch(() => null)
          if (child) inner.set(id, await frame(child, depth + 1))
        }))
      }
      return seen.lines.flatMap(([region, text, titled]) => {
        if (text[0] === '\uE002') return (inner.get(+text.slice(1, -1)) || []).map(l => ({ ...l, region: l.region === 'page' || l.region === 'main' ? region : l.region }))
        const keys = []
        return [{ region, text: text.replace(MARKED, (_, mark, id) => { keys.push(key(id)); return mark + '\uE001' }), titled, keys }]
      })
    }
    // A frame whose script hangs is not gone. It stays in the view as it was, and that is said.
    const frame = async (id, depth) => {
      const { url, barred } = this.frames.get(id) || {}, off = barred || (url && this.allowed && !this.allowed(url) && url), note = text => ({ region: 'page', text: `\uE004(${text})`, keys: [] })
      if (off) return [note(`a frame from ${siteOf(off)}, which is not on the list of allowed sites`)]
      const before = this.seen.get(id), lines = await within(read(id, depth), before?.late ? 300 : 3000).catch(() => null)
      if (lines) {
        this.seen.set(id, { lines, controls: new Map(lines.flatMap(l => l.keys).map(k => [k, controls.get(k)])) })
        return lines
      }
      this.seen.set(id, { lines: before?.lines || [], controls: before?.controls || new Map(), late: true })
      for (const [k, c] of before?.controls || []) controls.set(k, c)
      return [note('the frame here does not answer' + (before?.lines.length ? '. This is how it was:' : '')), ...before?.lines || []]
    }
    const lines = await read(this.main, 0)
    lines.forEach((line, i) => { for (const k of line.keys) { const c = controls.get(k); if (c) c.line = i } })
    return { title: first.title, url: first.url, busy: first.busy, modal: first.modal, status: this.status, lines, controls, toasts }
  }

  async #frameIn(parent, id) {
    const { objectId, sessionId } = await this.#object(parent, id)
    if (!objectId) return null
    const { node } = await this.wire.send('DOM.describeNode', { objectId }, sessionId)
    if (node.frameId) this.holders.set(node.frameId, { parent, id })
    return node.frameId
  }

  // Left, top, width and height, seen from the whole tab.
  async boxOf(control) {
    let box = await this.ask(control.frame, 'box', control.id)
    for (let holder = this.holders.get(control.frame); box && holder; holder = this.holders.get(holder.parent)) box = await this.ask(holder.parent, 'out', holder.id, box)
    return box
  }

  alive(control) { return !!control && this.worlds.get(control.frame)?.key === control.key.slice(0, control.key.lastIndexOf(':')) }

  // ---------------------------------------------------------------- waiting
  // Done when the page stops reacting: no navigation, no request that began after
  // `since`, and no change to the page for a moment.
  async settle(since, most = 5000) {
    const end = Date.now() + most
    this.since = since
    await sleep(20)
    while (Date.now() < end && !this.closed && !this.dialog) {
      const now = Date.now()
      // Some pages never rest. Once the page stands, a person does not wait for its last advertisement.
      if (this.built > since && now - this.built > 4000) return false
      const moving = this.navigating && now - this.navigating.at < 15000
      if (moving || [...this.pending.values()].some(r => r.at >= since - 5 && this.#matters(r, now))) { await sleep(15); continue }
      const before = this.activity
      const frames = this.touched && this.worlds.has(this.touched) ? [this.main, this.touched] : [this.main]
      const calm = await within(Promise.all(frames.map(f => this.ask(f, 'quiet', 80, 600, now - since))), end - now).catch(() => null)
      if (!calm) await sleep(25)
      else if (this.activity === before) return true
    }
    return false
  }

  // Ads ask for more ads without end. So what other sites are asked for counts only at first.
  #counts(request) {
    // The script of a web worker has no loader, and its end is told to the worker only.
    if (!WAIT_FOR.has(request.type) || !request.loaderId) return false
    if (request.sessionId !== this.sessionId && request.frame !== this.touched) return false
    return siteOf(request.url) === siteOf(this.url) || request.at < Math.max(this.since, this.built) + 1500
  }

  // Ads and trackers must not hold us up. The page's own calls get more time.
  #matters(request, now) {
    if (!this.#counts(request)) return false
    // A page that never reads the answer never gets a "finished". Silence after it will do.
    if (request.heard && now - request.heard > 80) return false
    return now - request.at < (request.longPoll ? 500 : siteOf(request.url) === siteOf(this.url) ? 4000 : 1500)
  }

  // A call of the page itself that began after `since` and has no answer yet, what it sends before what it asks.
  owed(since) {
    const open = [...this.pending.values()].filter(r => r.at >= since - 5 && !r.heard && !r.polls && /^(XHR|Fetch|Document)$/.test(r.type) && siteOf(r.url) === siteOf(this.url))
    return open.find(r => r.method !== 'GET') || open[0]
  }

  async goto(url, patience = 30000) {
    const since = Date.now(), before = this.status
    this.status = 0
    this.touched = this.barred = null
    let answer
    try { answer = await this.send('Page.navigate', { url }, patience) } catch (error) {
      if (/invalid URL/i.test(error.message)) return { error: 'not a valid address' }
      if (!error.timeout) throw error
      this.navigating = null
      await this.send('Page.stopLoading').catch(() => {})
      return { error: `no answer in ${patience / 1000} s` }
    }
    if (this.status === 204 || this.status === 205) {
      this.status = before
      return { error: 'the server sent an empty answer, so the page did not change' }
    }
    if (this.barred) { this.barred = null; return { error: 'ERR_BLOCKED_BY_CLIENT' } }
    if (answer.errorText && !answer.isDownload && answer.errorText !== 'net::ERR_ABORTED') return { error: answer.errorText.replace('net::', '') }
    await this.settle(since, 10000)
    return {}
  }

  // ---------------------------------------------------------------- hands
  // A command that opens confirm() does not return until somebody answers it.
  #orDialog(work) {
    if (this.dialog) return Promise.resolve()
    let stop
    const opened = new Promise(done => { stop = done; this.onDialog.add(done) })
    return Promise.race([work(), opened]).finally(() => this.onDialog.delete(stop))
  }

  // In a tab that is not in front, Chrome does not find the frame from another site that is
  // under the mouse. So the frame itself gets the event, with the place as seen from there.
  hand(method, type, { x, y, sessionId = this.sessionId }, more) {
    if (type !== 'mouseMoved') this.used = Date.now()
    return this.#orDialog(() => this.wire.send(`Input.dispatch${method}Event`, { type, x, y, ...more }, sessionId))
  }

  mouse(type, spot, more) { return this.hand('Mouse', type, spot, { button: 'none', ...more }) }

  // Where to press so that a person's click would land on this thing, seen from the whole tab, and
  // from the frame that gets the event. Otherwise the reason: gone, off, unseen, or covered (by what).
  // `again`: only look whether it is still so, without scrolling or waiting.
  async aim(control, again) {
    if (!this.alive(control)) return { gone: true }
    this.touched = control.frame
    const holders = []
    for (let holder = this.holders.get(control.frame); holder; holder = this.holders.get(holder.parent)) holders.push(holder)
    for (const holder of [...holders].reverse()) await this.ask(holder.parent, 'bring', holder.id)
    let spot = await this.ask(control.frame, 'aim', control.id, again), own = { ...spot, sessionId: this.worlds.get(control.frame)?.sessionId }
    const more = spot.changed && { changed: true }
    for (const holder of holders) {
      if (spot.x === undefined) return spot
      spot = await this.ask(holder.parent, 'pass', holder.id, spot.x, spot.y)
      if (this.worlds.get(holder.parent)?.sessionId === own.sessionId) own = { ...spot, sessionId: own.sessionId }
    }
    return { ...spot, ...more, ...spot.x !== undefined && { own } }
  }

  // Chrome tells a page where the mouse is when it draws it next: in a tab behind another one that takes up
  // to a second. A hidden tab comes to the front. Where a person looks on, a press goes ahead: it brings the move along.
  async move(spot, { press = false } = {}) {
    const { hidden } = this.browser, moved = this.mouse('mouseMoved', spot).then(() => true)
    if (await within(moved, 60)) return
    if (hidden) await this.send('Page.bringToFront').catch(() => {})
    if (hidden || !press) await moved
  }

  // Something may come up under the mouse, or push the thing away. So go there first and look again.
  async #reach(spot, control, strict) {
    for (let i = 0; ; i++) {
      await this.move(spot.own || spot, { press: true })
      const now = control && !this.dialog ? await this.aim(control, true) : spot
      if (now.x === undefined || (strict && now.changed) || i === 3 || Math.hypot(now.x - spot.x, now.y - spot.y) < 2) return now
      spot = now
    }
  }

  // True when `control` got the click. False when the press never reached the page: Chrome has a window of
  // its own open over the tab (an app link, a passkey, a password the server asks for), and a reload or a
  // new tab gets rid of it. Otherwise what was in the way: a spot as from aim(), `by`: the press hit
  // something else, or `lost`: the thing went away under the press. `strict`: also stop before the press when
  // the words around the thing have `changed` since the last view, for it may stand in another row now.
  // `slid`: it moved away under the press, and nobody can tell whether the page took that for a click.
  async click(spot, { control, button = 'left', count = 1, strict } = {}) {
    for (let moved = false, dropped = false; ;) {
      spot = await this.#reach(spot, control, strict)
      if (spot.x === undefined || (strict && spot.changed)) return spot
      const at = spot.own || spot, got = {}, { moves } = this, buttons = { left: 1, right: 2, middle: 4 }[button]
      const from = Date.now(), over = () => this.dialog || this.closed || this.moves !== moves
      const arrived = new Promise(done => {
        this.felt = event => { got[event.type] = event; if (event.type === 'click' || button !== 'left') done() }
      })
      for (let n = 1; n <= count && !this.dialog; n++) {
        await this.mouse('mousePressed', at, { button, buttons, clickCount: n })
        await this.mouse('mouseReleased', at, { button, clickCount: n })
      }
      if (!this.dialog) await within(arrived, 200)
      // Once the page has answered something else, a press that was still on its way is here. If it is not,
      // Chrome dropped it, as it does in a page that it has not drawn yet, and pressing again is safe.
      if (!got.pointerdown && !over()) await this.ask(this.touched || this.main, 'now', 0).catch(() => {})
      this.felt = null
      if (over()) return true
      if (!got.pointerdown) {
        if (dropped) return false
        dropped = true
        continue
      }
      if (!control || got.click?.ok || (button !== 'left' && got.pointerdown.ok)) return true
      if (!got.pointerdown.ok) return { by: got.pointerdown.by }
      // The page moved it while the button was down. When only the field before it did that, by its complaint or
      // by the end of its hint, a person presses again. But some buttons act on the press, and never twice.
      spot = await this.aim(control)
      const { left, acted } = await this.ask(control.frame, 'slipped').catch(() => null) || {}
      if (spot.gone || (spot.x === undefined && !acted)) return { lost: true }
      if (moved || spot.x === undefined || !left || acted || this.requests.some(r => r.at >= from && !r.polls)) return { slid: true }
      moved = true
    }
  }

  async drag(from, to) {
    if (from.own && from.own.sessionId === to.own?.sessionId) [from, to] = [from.own, to.own]
    const { sessionId } = from
    let data = null
    const caught = new Promise(done => { this.dragged = d => { data = d; done() } })
    await this.send('Input.setInterceptDrags', { enabled: true })
    try {
      await this.move(from)
      await this.mouse('mousePressed', from, { button: 'left', buttons: 1, clickCount: 1 })
      const steps = 12
      for (let i = 1; i <= steps; i++) {
        const at = { x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps, sessionId }
        if (data) await this.hand('Drag', i === 3 ? 'dragEnter' : 'dragOver', at, { data })
        else await this.mouse('mouseMoved', at, { button: 'left', buttons: 1 })
        await (i === 2 ? Promise.race([caught, sleep(120)]) : sleep(12))
      }
      if (data) await this.hand('Drag', 'drop', to, { data })
      await this.mouse('mouseReleased', to, { button: 'left', clickCount: 1 })
    } finally {
      this.dragged = null
      await this.send('Input.setInterceptDrags', { enabled: false }).catch(() => {})
    }
  }

  insert(text) { return this.#orDialog(() => this.send('Input.insertText', { text })) }

  async press(combo) {
    this.used = Date.now()
    for (const event of strokes(combo)) await this.#orDialog(() => this.send('Input.dispatchKeyEvent', event))
  }

  async type(text) {
    for (const char of text) await this.press({ '\n': 'Enter', '\t': 'Tab' }[char] || char)
  }

  async answer(accept, promptText) {
    const { sessionId } = this.dialog || {}
    this.dialog = null
    await this.wire.send('Page.handleJavaScriptDialog', { accept, promptText }, sessionId || this.sessionId)
  }

  async setFiles(control, files) {
    this.touched = control.frame
    const { objectId, sessionId } = await this.#object(control.frame, control.id)
    await this.wire.send('DOM.setFileInputFiles', { files, objectId }, sessionId)
  }

  async dropFiles(spot, files) {
    const data = { items: [], files, dragOperationsMask: 1 }
    for (const type of ['dragEnter', 'dragOver', 'drop']) await this.hand('Drag', type, spot.own || spot, { data })
  }

  // Press something that opens the file window, and answer that window.
  async chooseFiles(press, files) {
    await Promise.all([...this.sessions].map(s => this.wire.send('Page.setInterceptFileChooserDialog', { enabled: true }, s).catch(() => {})))
    try {
      const opened = new Promise(done => { this.chooser = (p, sessionId) => done({ ...p, sessionId }) })
      await press()
      const chooser = await within(opened, 3000)
      if (!chooser?.backendNodeId) return false
      await this.wire.send('DOM.setFileInputFiles', { files, backendNodeId: chooser.backendNodeId }, chooser.sessionId)
      return true
    } finally {
      this.chooser = null
      await Promise.all([...this.sessions].map(s => this.wire.send('Page.setInterceptFileChooserDialog', { enabled: false }, s).catch(() => {})))
    }
  }

  // The page's own JavaScript, not our private world. A control is handed over as `el`.
  async js(code, control) {
    let answer, at = this.sessionId
    if (control) {
      const { objectId, sessionId } = await this.#object(control.frame, control.id)
      const { node } = await this.wire.send('DOM.describeNode', { objectId }, sessionId)
      const { object } = await this.wire.send('DOM.resolveNode', { backendNodeId: node.backendNodeId }, at = sessionId)
      const body = FUNCTION.test(code) ? code : `el => (${code})`
      answer = await this.#run('callFunctionOn', { functionDeclaration: `function () { return (${body})(this) }`, objectId: object.objectId }, at)
    } else {
      const run = expression => this.#run('evaluate', { expression, awaitPromise: true, replMode: true }, at)
      answer = await run(code)
      // `return x` only works inside a function. Agents write it both ways.
      if (/Illegal return/.test(answer?.exceptionDetails?.exception?.description)) answer = await run(`(async () => { ${code} })()`)
    }
    const value = await this.#plain(answer, at, FUNCTION.test(code))
    this.wire.send('Runtime.releaseObjectGroup', { objectGroup: 'js' }, at).catch(() => {})
    return value
  }

  #run(method, params, sessionId) {
    return this.#orDialog(() => this.wire.send('Runtime.' + method, { objectGroup: 'js', userGesture: true, ...params }, sessionId, 30000))
  }

  // Promises are awaited, a function that was written is called, data comes back as data.
  async #plain(answer, sessionId, call) {
    if (!answer) return { value: undefined }
    if (answer.exceptionDetails) return { error: (answer.exceptionDetails.exception?.description || answer.exceptionDetails.text).split('\n').slice(0, 2).join(' ') }
    const { type, subtype, objectId, value, unserializableValue, description } = answer.result
    if (!objectId) return { value: unserializableValue ?? value }
    if (subtype === 'promise') return this.#plain(await this.#run('awaitPromise', { promiseObjectId: objectId }, sessionId), sessionId)
    if (type === 'function' && call) return this.#plain(await this.#run('callFunctionOn', { functionDeclaration: 'function () { return this() }', objectId }, sessionId), sessionId)
    if (type === 'object' && (!subtype || /array/.test(subtype))) {
      const data = await this.#run('callFunctionOn', { functionDeclaration: 'function () { return this }', objectId, returnByValue: true }, sessionId).catch(() => null)
      if (data?.result) return { value: data.result.value }
    }
    return { value: description }
  }

  async body(request) {
    const ask = method => this.wire.send(method, { requestId: request.id }, request.sessionId)
    // An answer that the page itself never read counts as unfinished, and only the second way gives it.
    const { body, base64Encoded } = await ask('Network.getResponseBody')
      .catch(async () => ({ body: Buffer.from((await ask('Network.streamResourceContent')).bufferedData, 'base64').toString() }))
    return base64Encoded ? `(${Buffer.byteLength(body, 'base64')} bytes of ${request.mime})` : body
  }

  async shot({ full = false, control, type = 'png' } = {}) {
    let clip
    if (control) {
      const box = await this.boxOf(control)
      if (box) clip = { x: Math.max(0, box[0] - 8), y: Math.max(0, box[1] - 8), width: box[2] + 16, height: box[3] + 16, scale: 1 }
    }
    const { cssLayoutViewport: v, cssContentSize: all } = await this.send('Page.getLayoutMetrics')
    if (full) clip = { x: 0, y: 0, width: all.width, height: Math.min(all.height, 16000), scale: 1 }
    if (clip && !full) { clip.x += v.pageX; clip.y += v.pageY }

    // Chrome may not draw a tab in the background at all. A tiny screencast makes it draw, and leaves the tab where it is.
    await this.send('Page.startScreencast', { format: 'jpeg', quality: 1, maxWidth: 10, maxHeight: 10 })
    try {
      const { data } = await this.send('Page.captureScreenshot', { format: type, quality: type === 'png' ? undefined : 80, clip, captureBeyondViewport: !!full || !!control }, 30000)
      return Buffer.from(data, 'base64')
    } finally { await this.send('Page.stopScreencast').catch(() => {}) }
  }

  async close() {
    if (this.closed) return
    this.closing = true
    await this.browser.keepWindow().catch(() => {})
    // Chrome says yes before the tab is gone. In a person's Chrome it must be gone before we leave.
    const gone = new Promise(done => { this.gone = done; setTimeout(done, 2000).unref() })
    const { success } = await this.wire.send('Target.closeTarget', { targetId: this.targetId }).catch(() => ({}))
    if (success) await gone
    this.closed = true
    this.browser.tabs.delete(this.targetId)
  }
}
