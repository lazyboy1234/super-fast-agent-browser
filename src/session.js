// One agent at work: its tabs, its handles, what it has been shown so far.
// Sessions share the logins of a browser, never a tab.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { HOME } from './chrome.js'
import { Handles } from './handles.js'
import { many, shortAddress } from './report.js'
import { Act, Failed } from './act.js'
import { VERBS } from './verbs.js'

// A bare "read" beside a bare "look" asks for one page twice. It is printed once: whole, with handles.
const bare = step => /^(look|read)$/.test(step?.verb) && !step.words.length && !Object.keys(step.flags).length
const twins = (a, b) => bare(a) && bare(b) && a.verb !== b.verb
const LEAVES = new Set(['open', 'back', 'forward', 'reload', 'tab', 'close', 'use', 'stop'])

export class Session {
  places = [] // its tabs: { n, tab, opener, and what the agent has seen of them }
  here = null
  handles = new Handles()
  menus = new Map() // the menus it has read, see page() in report.js
  allow = [] // lists of allowed sites. Every one of them holds until the session is stopped
  played = []
  which = 'main'
  fresh = false
  busy = false
  usedAt = Date.now()
  #tabs = 0
  #queue = Promise.resolve()

  constructor(name, host) {
    Object.assign(this, { name, host })
    try {
      const { which, fresh, url, allow = [] } = JSON.parse(readFileSync(this.#file(), 'utf8'))
      if (which) Object.assign(this, { which, fresh })
      this.allow = allow
      this.lost = url
    } catch {}
  }

  #file() { return join(HOME, 'sessions', encodeURIComponent(this.name).slice(0, 100) + '.json') }

  // After a crash the next step can say which page is gone.
  save(ended = false) {
    if (this.over) return
    const url = this.host.redact(this.here?.tab.url ?? this.lost ?? ''), { which, fresh, allow } = this
    const state = JSON.stringify(ended ? { url, allow } : { which, fresh, url, allow })
    if (state === this.saved) return
    mkdirSync(join(HOME, 'sessions'), { recursive: true, mode: 0o700 })
    writeFileSync(this.#file(), this.saved = state, { mode: 0o600 })
  }

  forget() {
    this.over = true
    rmSync(this.#file(), { force: true })
  }

  // Steps of one session run one after the other, those of different sessions side by side.
  turn(work) {
    const mine = this.#queue.then(work)
    this.#queue = mine.catch(() => {})
    return mine
  }

  async run({ steps, secrets = {}, hidden = [], cwd, allow }, { write, image, signal }) {
    this.host.learn(hidden, secrets)
    if (allow && !this.allow.includes(allow)) this.allow.push(allow)
    let printed = ''
    const say = this.say = text => { printed += text + '\n'; write(this.host.redact(text)) }
    this.busy = true
    this.named = null
    let whole = false
    try {
      for (const [i, step] of steps.entries()) {
        if (twins(step, steps[i + 1])) { whole = true; continue }
        await this.host.moving
        this.acting = true
        const act = new Act(this, step, { say, image, signal, cwd, secrets, whole, first: !i, last: i === steps.length - 1, next: bare(steps[i + 1]) })
        whole = false
        try {
          await this.sync(say)
          if (i && LEAVES.has(step.verb)) act.leaving()
          await act.run(VERBS[step.verb])
          if (act.last) act.moments(printed)
        } catch (error) {
          if (signal.aborted) return 1
          const left = steps.length - 1 - i
          say((steps.length > 1 ? `step ${i + 1}: ` : '') + error.message)
          for (const line of error.lines || []) say(line)
          if (error.context) await act.context().catch(() => {})
          act.moments(printed)
          if (left) say(`${many(left, 'step')} not run`)
          return error instanceof Failed || error.code === 2 ? error.code : 1
        } finally { this.acting = false }
      }
      return 0
    } finally {
      this.busy = false
      this.usedAt = Date.now()
      this.save()
    }
  }

  // ---------------------------------------------------------------- tabs
  add(tab, opener) {
    const place = { n: ++this.#tabs, tab, opener, known: null, more: {} }
    this.places.push(place)
    return place
  }

  async open() {
    const browser = await this.host.browser(this.which)
    const tab = await browser.open(this.name, { fresh: this.fresh })
    await this.prepare(tab)
    if (browser.exposed && !this.host.warned) {
      this.host.warned = true
      this.say?.('(you are root, and Chrome has no sandbox then: a page that breaks out of Chrome owns this machine. A normal user is safer)')
    }
    this.lost = this.why = null
    return this.here = this.add(tab)
  }

  // Close every tab and let go of the browser.
  async leave() {
    const browsers = new Set(this.places.map(p => p.tab.browser))
    this.places = []
    this.here = null
    for (const browser of browsers) if (!browser.closed) await browser.drop(this.name)
  }

  // Pages open and close tabs on their own. Notice it before doing anything else.
  async sync(say) {
    const { here } = this
    const last = here?.tab.url
    this.places = this.places.filter(p => !p.tab.closed)
    if (here?.tab.closed) {
      const { browser, crashed } = here.tab
      this.here = this.places.find(p => p === here.opener) || this.places.at(-1) || null
      if (this.here) say(`tab ${here.n} ${crashed ? 'crashed' : 'closed'}, now in tab ${this.here.n}: ${shortAddress(this.here.tab.url)}`)
      else { this.lost = last; this.why = browser.closed ? 'Chrome was closed' : crashed ? 'the page crashed' : 'the tab closed itself' }
    }
    for (const { tab } of this.places) await this.guard(tab)
    for (const place of await this.arrivals()) say(`tab ${place.n} opened by itself: ${shortAddress(place.tab.url)}`)
  }

  async arrivals() {
    const found = []
    for (const place of [...this.places]) {
      for (const tab of await Promise.all(place.tab.children.splice(0))) {
        if (!tab || tab.closed || this.places.some(p => p.tab === tab)) continue
        await this.prepare(tab)
        if (tab.barred || !this.allowed(tab.url)) {
          Object.assign(place.tab, { barred: tab.barred || tab.url, sent: tab.sent || !tab.barred })
          await tab.close()
          continue
        }
        found.push(this.add(tab, place))
      }
    }
    return found
  }

  allowed(url) {
    if (!this.allow.length || /^(about|data|blob):/.test(url)) return true
    let at
    try { at = new URL(url) } catch { return false }
    const port = at.port || { 'http:': '80', 'https:': '443' }[at.protocol]
    const fits = entry => {
      const [, name, only = port] = /^(?:\*\.)?(.*?)(?::(\d+))?$/.exec(entry)
      return only === port && (at.hostname === name || at.hostname.endsWith('.' + name))
    }
    return this.allow.every(list => list.toLowerCase().split(/[\s,]+/).filter(Boolean).some(fits))
  }

  async prepare(tab) {
    if (this.size) await tab.resize(...this.size)
    await this.guard(tab)
  }

  async guard(tab) { if (this.allow.length) await tab.fence(url => this.allowed(url)) }
}
