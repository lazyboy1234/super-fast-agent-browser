// One step being carried out: find the thing, use it, wait for the page, and
// say what came of it. The verbs are in verbs.js.
import { setTimeout as sleep } from 'node:timers/promises'
import { siteOf } from './browser.js'
import { christen, closest, find, nameOf, norm, readings, single, times, under } from './match.js'
import { brief, changes, compare, cut, isLocal, many, oneLine, page, plain, quoted, render, shortAddress, size, snapshot, title } from './report.js'
import { join, quote, reveal } from './script.js'

const ARRIVED = 2500, CONTEXT = 1500, CALM = 4000
const FIELDS = new Set(['text', 'combo', 'select', 'slider', 'file'])
const LONG = { show: 120, hide: 120, use: 120 }
const BUSY = /(…|\.{3})$|^(saving|sending|loading|working|processing|submitting|searching|checking|please wait)\b|^no name$|^icon .*(spin|load)/i
const CLOCK = /\b(?:\d+:)?\d+:\d\d\b|\b\d+ ?(?:s|sec|seconds?)\b/gi

export class Failed extends Error {
  constructor(message, { code = 1, lines = [], context = true } = {}) {
    super(message)
    Object.assign(this, { code, lines, context })
  }
}

const place = url => { try { const u = new URL(url); return u.origin + u.pathname } catch { return url } }
export const elsewhere = (a, b) => place(a) !== place(b)
// An error of the page before must not look like one of the page that is open now.
export const whence = (entry, tab) => entry.page && elsewhere(entry.page, tab.url) ? ` on ${shortAddress(entry.page)}` : ''
const search = url => { try { return new URL(url).search } catch { return '' } }
const sameList = (a, b) => !elsewhere(a, b) && search(a) === search(b)
const local = url => { try { const u = new URL(url); return u.protocol === 'file:' || isLocal(u.host) } catch { return false } }

export const SELECTOR = /^([#.][\w-]+|h[1-6]|html|body|div|\/\/.*|(css|xpath|text)=.*|\w*\[[\w-]+([*^$~|]?=.*)?\].*)$/

// "wait 90s": how many milliseconds.
export function span({ verb, words }) {
  const [, n, unit] = verb === 'wait' && words.length === 1 && !words[0].q && /^(\d+(?:\.\d+)?)(ms|s|m)?$/.exec(words[0].t) || []
  return n && (unit === 'ms' || (!unit && n >= 100) ? +n : n * (unit === 'm' ? 60000 : 1000))
}

export class Act {
  replay = [] // what `steps` will print for this one

  constructor(session, step, io) {
    Object.assign(this, { session, step }, io)
    const open = text => typeof text === 'string' ? reveal(text, io.secrets) : text
    this.words = step.words.map(w => ({ ...w, t: open(w.t) }))
    this.flags = Object.fromEntries(Object.entries(step.flags).map(([name, value]) => [name, open(value)]))
  }

  get place() { return this.session.here }
  get tab() { return this.place?.tab }

  async run(verb) {
    const most = (LONG[this.step.verb] ?? 60) + (this.flags.timeout ?? 0) + (span(this.step) ?? 0) / 1000
    this.signal = AbortSignal.any([this.signal, AbortSignal.timeout(most * 1000)])
    const halted = new Promise((_, fail) => this.signal.addEventListener('abort', () => {
      if (this.tab?.navigating) this.tab.send('Page.stopLoading').catch(() => {})
      fail(new Failed(`gave up after ${most} s. Next: look, or reload`, { context: false }))
    }, { once: true }))
    try { await Promise.race([verb(this), halted]) } catch (error) {
      throw error instanceof Failed || error.code === 2 ? error : this.#explain(error)
    }
    this.session.played.push(...this.replay)
  }

  // Nothing may touch the page any more once the step was cancelled.
  go() { if (this.signal.aborted) throw new Failed('cancelled') }
  async pause(ms) { await sleep(ms); this.go() }

  #explain(error) {
    const { tab } = this, again = tab && tab.url !== 'about:blank' ? `open ${shortAddress(tab.url)}` : 'open URL'
    const plainly = text => new Failed(text, { context: false })
    if (tab?.browser.closed) return plainly(`Chrome was closed during this step. Next: ${again}`)
    if (tab?.crashed) return plainly(`the page crashed. Next: ${again}`)
    if (tab?.closed) return plainly('the tab was closed during this step. Next: tabs')
    if (tab?.dialog) return plainly(this.question())
    if (error.timeout || /not answering/.test(error.message)) return plainly(`the page does not answer, its own script keeps it busy. Next: wait 5s, or reload`)
    return plainly(oneLine(error.message))
  }

  question() {
    const { type, message } = this.tab.dialog
    return `the page asks (${type}): ${quoted(message, 400)}. Next: dialog accept${type === 'prompt' ? ' "answer"' : ''}, or dialog dismiss`
  }

  need() {
    const { tab, session: { lost, why } } = this
    if (tab && !this.session.allowed(tab.url)) throw new Failed(`${shortAddress(tab.url)} is open here, and it is not on the list of allowed sites (AGENT_BROWSER_ALLOW). Next: open URL`, { context: false })
    if (tab) return tab
    const from = lost && lost !== 'about:blank' ? shortAddress(lost) : ''
    throw new Failed(from ? `no page is open any more${why ? `, ${why}` : ''}. Next: open ${from}` : 'no page is open. Next: open URL', { context: false })
  }

  // ---------------------------------------------------------------- seeing
  async see() {
    const tab = this.need()
    if (tab.dialog) throw new Failed(this.question(), { context: false })
    const view = await tab.view(), { stuck, view: old } = this.place
    if (stuck?.moves === tab.moves && stuck.text === view.busy) view.busy = ''
    christen(view, old)
    view.at = Date.now()
    this.session.handles.adopt(view, tab)
    const toasts = this.place.toasts ??= new Map()
    for (const toast of view.toasts) toasts.set(toast.key, { ...toasts.get(toast.key), ...toast })
    return this.view = this.place.view = view
  }

  // The same, with patience for a page that has nothing on it yet or says "Loading".
  // On a page with a lot to read that is one corner of it, and may never go away. So wait for it once.
  async seeReady({ blank = true, busy = true } = {}) {
    for (const start = Date.now(); ;) {
      const view = await this.see(), waited = Date.now() - start
      const empty = blank && !view.lines.length && !/^about:/.test(view.url)
      const late = waited > (view.lines.length > 60 ? 1000 : 5000)
      if (late && view.busy) this.place.stuck = { moves: this.tab.moves, text: view.busy }
      if (!(empty && waited < 3000) && (!busy || !view.busy || late)) return view
      await this.pause(100)
    }
  }

  // Long lists keep only a part of themselves in the page. Does this one go on, and which way?
  async unloaded() {
    const { tab, place } = this, { ways = [] } = await tab.ask(tab.main, 'scroll').catch(() => ({}))
    if (!ways.length && place.grew === tab.moves) ways.push('down')
    return ways.length ? ` in the part that is loaded, but the page goes on. Next: scroll ${ways.join(', or scroll ')}` : ''
  }

  number = (control, view) => this.session.handles.number(control, view, this.tab)

  // A thing by its handle, the way the page view writes it.
  label(control, view = this.view) {
    if (control.kind === 'plain') return `the text ${quoted(control.name)}`
    const later = this.session.handles.now(control, view), now = later || control
    const n = control.n ?? (later ? this.number(later, view) : this.number(control, this.view))
    const both = `${now.name} ${now.beside}`, own = /^(check|radio)$/.test(now.kind) && now.beside !== now.name && plain(view.lines[now.line] || { text: '' }).includes(both) ? both : now.name
    return brief({ ...now, name: own }, n, '"')
  }

  lines(controls, view = this.view, most = 8) {
    const rows = [...new Set(controls.map(c => c.line))].filter(i => i !== undefined)
    const out = rows.slice(0, most).map(i => {
      const line = view.lines[i], alone = rows.some(j => j !== i && plain(view.lines[j]) === plain(line))
      const near = alone && nameOf(view, controls.find(c => c.line === i))?.near
      return ' ' + render(line, view, this.number, 300) + (near ? `   (near ${quoted(near)})` : '')
    })
    if (rows.length > most) out.push(`... ${rows.length - most} more`)
    return out
  }

  closest(want, kinds) {
    const { view } = this, found = closest(view, want, kinds), rows = found.filter(c => plain(view.lines[c.line]).includes(' | '))
    return [...this.lines(rows, view, 5), ...found.filter(c => !rows.includes(c)).map(c => ' ' + this.label(c))].slice(0, this.place.shown ? 5 : 1)
  }

  // ---------------------------------------------------------------- finding
  // `kinds` are the ones this verb can use. Something else with that name is still
  // returned, so that the verb can say what it is.
  async locate(words, { kinds, text = false, near = this.flags.near } = {}) {
    const held = words.length === 1 && /^@(\d+)$/.exec(words[0].t)?.[1]
    const start = Date.now()
    let found
    for (;;) {
      const view = await this.see()
      found = held ? this.#held(+held, view) : this.#named(words, view, kinds, near)
      if (found.around) found = await this.#together(found, near, view)
      if (found.control) return this.#chosen(found.control, kinds)
      const waited = Date.now() - start
      const plainly = text && !found.noNear && shows(view, join(words))
      if (waited > (found.several || plainly ? 300 : found.final ? 0 : view.busy ? 3000 : 1000)) break
      await this.pause(80)
    }
    if (held) throw new Failed(found.why, { lines: found.lines })
    const want = join(words), { view } = this
    if (found.several) {
      throw new Failed(`${found.several.length} things are called ${quoted(want)}. Use a handle, or add --near "text beside it":`, { lines: this.lines(found.several), context: false })
    }
    if (found.apart !== undefined) throw new Failed(`${quoted(want)} is not at ${quoted(near)}. There:`, { lines: [' ' + render(view.lines[found.apart], view, this.number, 300)] })
    if (found.noNear) throw new Failed(`the text ${quoted(near)} of --near is not on the page`)
    if (text) {
      const control = await this.plainText(want, view)
      if (control) return control
    }
    const on = await this.unloaded()
    if (on) throw new Failed(`nothing here is called ${quoted(want)}${on}`, { context: false })
    if (SELECTOR.test(want)) throw new Failed(`${quoted(want)} looks like a selector. Use a handle (@12) or the visible name`)
    const [, n] = /^(?:ref=)?e(\d+)$/.exec(want) || []
    if (this.session.handles.get(+n)) throw new Failed(`nothing here is called ${quoted(want)}. A handle is written @${n}`, { context: false })
    const alike = this.closest(want, kinds)
    const all = alike.length || !kinds ? [] : this.lines([...view.controls.values()].filter(c => kinds.includes(c.kind)), view)
    const hint = alike.length ? '. Closest:' : all.length ? '. Here is:' : this.place.shown ? '. Next: look' : ''
    throw new Failed(`nothing here is called ${quoted(want)}${hint}`, { lines: [...alike, ...all], context: !this.place.shown })
  }

  #chosen(control, kinds) {
    this.number(control, this.view)
    this.target = nameOf(this.view, control, kinds?.includes(control.kind) ? kinds : undefined)
    return control
  }

  #named(words, view, kinds, near) {
    if (/^@\d+$/.test(near)) near = this.session.handles.at(+near.slice(1), view) || near
    let noNear = false, first
    for (const only of kinds ? [kinds, undefined] : [undefined]) {
      for (const { kinds: role, text } of readings(words)) {
        const both = role && only ? role.filter(k => only.includes(k)) : role || only
        const found = find(view, text, { kinds: both, near })
        if (found.control) return found
        first ??= (found.several || found.around?.all.length) && found
        noNear ||= found.noNear
      }
      if (first) return first
    }
    return { noNear }
  }

  // Lines say little about cards and boxes. "Add" near "Lamp" must never be the one of the next lamp,
  // so what counts is whose item the text stands in. In a text outside of all items only a title says which are meant.
  async #together(found, near, view) {
    const { tab } = this, { all, picks, texts, spot, told, beside, thing } = found.around, sorted = Map.groupBy(all, f => f.c.frame)
    const each = await Promise.all([...sorted].map(async ([frame, some]) => {
      const ask = some.map(({ c }) => ({ id: c.id, name: c.name, field: FIELDS.has(c.kind) }))
      const boxes = thing && thing.frame !== frame ? [] : await tab.ask(frame, 'boxes', ask, texts, near, thing?.id).catch(() => [])
      return some.map((f, i) => ({ f, frame, up: [], ...boxes[i] }))
    }))
    const every = each.flat(), first = some => { const rank = Math.min(...some.map(b => b.f.rank)); return single(some.filter(b => b.f.rank === rank).map(b => b.f.c)) }
    let best = every.filter(b => !b.apart)
    if (!best.length) return { apart: spot }
    const own = Math.max(...best.map(b => b.own || 0))
    if (own) {
      best = best.filter(b => b.own === own)
      const least = Math.min(...best.map(b => told.get(b.f)))
      return first(best.filter(b => told.get(b.f) === least || !b.f.c.row || b.f.c.row[0].length > 19))
    }
    if (best.some(b => b.box)) best = best.filter(b => b.box && !best.some(o => o.frame === b.frame && o.up.includes(b.box)))
    const close = best.some(b => picks.has(b.f)) ? best.filter(b => picks.has(b.f)) : best
    if (!close.some(b => b.said && !beside(b.f))) return first(close)
    const titled = under(view, thing || near, best.map(b => b.f.c)), those = best.filter(b => titled.includes(b.f.c))
    if (those.length) return first(those)
    return best.length > 1 && best.length < every.length ? first(best) : { apart: spot }
  }

  #held(n, view) {
    const { handles } = this.session, held = handles.get(n)
    if (!held) return { final: true, why: `there is no @${n}. Handles are the numbers in what was printed` }
    if (held.tab !== this.tab) {
      const at = this.session.places.find(p => p.tab === held.tab)
      return { final: true, why: at ? `@${n} is in tab ${at.n}, and this is tab ${this.place.n}. Next: tab ${at.n}` : `@${n} was in a tab that is closed` }
    }
    const control = handles.at(n, view), other = view.controls.get(held.key)
    if (control) return { control }
    if (other) {
      const places = plain(held.line) === plain(view.lines[other.line]) ? handles.why(n, view) : [], near = i => places[i] ? `   (near ${quoted(cut(places[i], 80))})` : ''
      return { final: !view.busy, why: `@${n} is another one now. It was, and is:`, lines: [` ${plain(held.line)}${near(0)}`, ` ${render(view.lines[other.line], view, this.number, 300)}${near(1)}`] }
    }
    const twins = [...view.controls.values()].filter(c => c.kind === held.kind && norm(c.name) === norm(held.name))
    return { why: `@${n} (${cut(oneLine(held.name), 60)}) is not on the page any more${twins.length ? '. The same name now:' : ''}`, lines: this.lines(twins) }
  }

  // Text that is no button or link by any sign, but may still react to a click.
  async plainText(want, view) {
    const { tab } = this, frames = [...new Set([tab.main, ...tab.worlds.keys()])]
    const found = await Promise.all(frames.map(frame => tab.ask(frame, 'byText', want).catch(() => null))), at = found.findIndex(Boolean)
    if (at < 0) return null
    const [id, said] = found[at], frame = frames[at]
    const spot = { id, frame, key: `${tab.worlds.get(frame)?.key}:${id}`, kind: 'plain', name: want, region: 'page' }
    const says = text => norm(text.replace(/^\(image: (.*)\)$/, '$1')) === norm(want)
    spot.line = view.lines.findIndex(l => norm(plain(l)).includes(norm(want)))
    this.target = { name: want }
    if (!says(said) || spot.line < 0) return null
    const places = view.lines.flatMap(l => plain(l).split(' | ')).filter(says).length
    if (places > 1) throw new Failed(`${places} places say ${quoted(want)}, and none is a button or link. Use text that is there only once`)
    return spot
  }

  // ---------------------------------------------------------------- aiming
  // While it scrolled or waited, the page may have written another row into the same boxes: then the press goes
  // to where the row is now, or nowhere. Beside a clock the words never rest, so three looks are enough.
  async aim(control) {
    const { tab } = this
    let spot, found
    for (let start = Date.now(), looks = 0; Date.now() - start < 2000;) {
      this.go()
      spot = await tab.aim(control)
      if (spot.x !== undefined && (!spot.changed || looks > 2)) { this.used = { control, view: this.view }; return spot }
      if (!spot.gone && !spot.changed) continue
      looks++
      found = await this.#again(control)
      if (found.control) control = found.control
      else if (found.final) throw new Failed(found.why, { lines: found.lines })
      else await this.pause(100)
    }
    if (spot.x !== undefined && found?.why) throw new Failed(found.why, { lines: found.lines })
    return this.#blocked(control, spot)
  }

  // The same thing in a new view. One that was asked for by its name, and is still the only one of
  // that name, is meant whatever the words above it say by now.
  async #again(control) {
    const { handles } = this.session, n = control.kind !== 'plain' && (control.n ?? this.number(control, this.view)), view = await this.see()
    if (!n) {
      const now = await this.plainText(control.name, view)
      return { control: now, final: !now, why: `${this.label(control)} went away before it could be used` }
    }
    const found = this.#held(n, view), now = view.controls.get(control.key)
    const alone = now && !handles.get(n).row && !this.words.some(w => w.t === `@${n}`) && [...view.controls.values()].every(c => c === now || c.kind !== now.kind || norm(c.name) !== norm(control.name))
    return alone && norm(now.name) === norm(control.name) ? { control: now } : found
  }

  async #blocked(control, spot) {
    const view = await this.see(), name = this.label(control)
    if (spot.off) {
      const empty = [...view.controls.values()].filter(c => /^(text|combo|select)$/.test(c.kind) && !c.value && !c.off)
      throw new Failed(`${name} is disabled${empty.length ? '. Still empty:' : ''}`, { lines: this.lines(empty, view, 6) })
    }
    if (spot.covered) {
      const alike = [...view.controls.values()].filter(c => c.frame === control.frame && c.key !== control.key && c.kind === control.kind && norm(c.name) === norm(control.name) && !c.off)
      const id = alike.length && await this.tab.ask(control.frame, 'twin', control.id, alike.map(c => c.id)).catch(() => null), twin = alike.find(c => c.id === id)
      if (twin && (await this.tab.aim(twin).catch(() => ({}))).x !== undefined) {
        throw new Failed(`${name} is covered by ${described(spot.covered)}. The same one in front of it is free. Next: ${this.step.verb} @${this.number(twin, view)}`, { context: false })
      }
      const squeezed = text => text.replace(/\s+/g, ''), cover = spot.covered.replace(/^"(.*)"$/s, '$1')
      const says = c => /[\p{L}\p{N}×✕✖]/u.test(plain(view.lines[c.line]))
      const over = [...view.controls.values()].filter(c => says(c) && (c.region === 'dialog' || c.region === 'banner' || squeezed(cover).includes(squeezed(plain(view.lines[c.line]).replace(/[[\]]/g, '')))))
      throw new Failed(`${name} is covered by ${described(spot.covered)}. ${over.length ? 'Close that first:' : 'Next: press Escape, or shot to see it'}`, { lines: this.lines(over, view, 6) })
    }
    throw new Failed(spot.gone ? `${name} went away before it could be used` : `${name} is there, but has no visible place to click`)
  }

  // Presses it, and is sure that it got the click.
  async click(control, options) {
    if (/^https?:/.test(control.href) && !this.session.allowed(control.href)) {
      throw new Failed(`${this.label(control)} leads to ${shortAddress(control.href)}, which is not on the list of allowed sites (AGENT_BROWSER_ALLOW)`, { context: false })
    }
    let got, looked
    for (let looks = 0; looks < 4 && (!got || got.changed); looks++) {
      const { view } = this, spot = await this.aim(control)
      this.go()
      if (this.view !== view || got) looked = true
      control = this.used.control
      got = await this.tab.click(spot, { control, strict: looks < 3, ...options })
    }
    if (got.slid) this.slid = true
    if (got === true || got.slid) return looked && { control, before: this.view }
    if (!got) throw new Failed('the click did not reach the page: Chrome has a window of its own open over it. Next: reload. If that does not help: tab new URL', { context: false })
    if (got.by) throw new Failed(`the page changed at that moment, and the click went to ${described(got.by)} instead of ${this.label(control)}. Look before you go on`)
    if (!got.lost) return this.#blocked(control, got)
    // A menu that acts on the press is gone before the click comes. But when the same thing
    // stands there again, the page has drawn it anew under the mouse.
    const view = await this.see(), now = this.session.handles.now(control, view)
    if (now) throw new Failed(`the page drew ${this.label(now)} again while it was pressed, and no click came of it. Look before you repeat it`)
  }

  // ---------------------------------------------------------------- doing
  // `head` says what was done. It may be a function of the page afterwards.
  //   control what was used
  //   told    a field that `head` already reports, so its own line is not news
  //   check   says what went wrong after all, when the page did not take it
  //   silent  no change on the page is no news either
  //   patient wait for a change all the same
  //   stale   `before` is newer than what the agent knows
  //   most    how long to wait for a change, in milliseconds
  //   form    this could have sent a form, which the browser may have refused
  async act(head, work, options = {}) {
    const before = this.view || this.place.view, since = Date.now()
    this.go()
    // Where the page changed before the press, what counts is what the press did after that.
    const now = await work()
    await this.outcome(head, { ...options, ...now?.before && { control: now.control, told: options.told && now.control, stale: true }, before: now?.before || before, since })
  }

  async outcome(head, { before, since, told, control = told, stale, check, silent, patient, form, most = 600 }) {
    const from = this.place, { expect, timeout } = this.flags
    const old = before ? { lines: snapshot(before), url: before.url, title: before.title } : { lines: [], url: '' }
    if (before && !from.known) Object.assign(from, { known: old.lines, url: old.url })
    const until = Date.now() + (expect ? (timeout ?? 10) * 1000 : most), news = []
    const already = expect && count(old.lines, expect) > 0
    let view, moved, diff, found, changed, last, calm, owed, stirred = Date.now()
    let thin, clock, ticks = 0, patience = 0
    const began = Date.now()
    await from.tab.settle(since)
    for (;;) {
      await this.#follow(from)
      news.push(...await this.events(from))
      if (!this.tab) {
        this.say(`${await said(head)}; the tab closed itself, and it was the last one`)
        few(news).forEach(this.say)
        return
      }
      if (this.tab.dialog) {
        this.say(await said(head))
        few(news).forEach(this.say)
        if (expect) throw new Failed(`${this.question()}. ${quoted(expect)} can only come after that`, { code: 3, context: false })
        return this.say(this.question())
      }
      view = await this.seeReady({ busy: !before?.busy })
      const now = snapshot(view), { tab } = this
      if (!last || tab.pending.size || tab.navigating || !compare(last, now).same) stirred = Date.now()
      last = now
      moved = this.place !== from || elsewhere(view.url, old.url)
      diff = compare(old.lines, now)
      changed = moved || !diff.same || view.url !== old.url
      found = expect && this.#proof(expect, old, { lines: now, title: view.title }, moved, news)
      if (found) break
      // An order that is still on its way must not be cut off by the next step.
      owed = tab.owed(since)
      if (owed && !this.last && owed.method !== 'GET' && Date.now() - since < 30000) { await this.pause(100); continue }
      thin = !expect && !silent && most >= 600 && !moved && view.url === old.url && !news.length && before ? this.#unanswered(diff, old.lines, now, control, before, view) : ''
      if (thin.startsWith('clock')) {
        const time = now.map(l => l.text).join('\n')
        if (clock && clock !== time) ticks++
        clock = time
      }
      if (expect ? already && Date.now() - stirred > 2000 : (silent && !patient) || (changed && !thin) || news.length) break
      // A button that went off, and is on again without a word, is still about to say something.
      const asked = owed && !changed && !expect && !silent && most >= 600
      if (thin || asked) patience = Math.max(patience, asked || (thin === 'busy' && owed) || thin === 'named' ? 3000 : thin === 'clock?' && !ticks ? 1100 : 1500)
      // The page has answered with something new and is not loading: what has not come by now will not come.
      calm = expect && !timeout && !view.busy && (moved || diff.added.length) && Date.now() - stirred > CALM
      const left = Math.max(until, began + patience) - Date.now()
      if (calm || left <= 0) break
      await this.pause(Math.min(100, left))
      if (left > 100) await this.tab.settle(since, 1000)
    }

    if (before && !moved) this.session.handles.touched(control, before, view, this.tab)
    const wrong = check?.(view)
    if (wrong) throw new Failed(wrong)
    if (moved && !this.first) this.leaving(from, before)
    const refused = form && !moved && await this.#refused(from), answered = changed && !(thin && (ticks || !thin.startsWith('clock')))
    const wait = owed && (owed.method !== 'GET' || !answered), more = 'wait "text it brings"'
    let line = await said(head, view)
    if (this.place !== from) line += from.tab.closed ? `; tab ${from.n} closed, now in tab ${this.place.n}: ${this.named(view)}` : `, opened tab ${this.place.n}: ${this.named(view)}`
    else if (view.url !== old.url) line += `, now at ${this.last || this.next ? this.named(view) : shortAddress(view.url) + (view.status >= 400 && moved ? ` (HTTP ${view.status})` : '')}`
    if (found) line += `, found ${quoted(expect)}`
    else if (wait) line += `; still waiting for ${owed.method} ${this.path(owed.url)} (${Math.round((Date.now() - owed.at) / 1000)} s). Next: ${more}. Do not repeat the step`
    else if (!answered && changed && !ticks) line += `; only what you used has changed so far. If more should come: ${more}`
    else if (!answered && !silent && !news.length && !refused) {
      const late = !changed && this.last && (this.place.shown || stale) && !compare(this.place.known, snapshot(view)).same
      const looks = await this.tab.ask(this.tab.touched && this.tab.worlds.has(this.tab.touched) ? this.tab.touched : this.tab.main, 'restyled', Date.now() - since).catch(() => null)
      line += (before && !changed && old.title !== view.title ? `; only the title changed: ${quoted(view.title, 200)}` : looks ? '; no text changed, but its look did. Next: shot' : changed ? `; nothing on the page changed but a clock. If more should come: ${more}` : '; nothing on the page changed') + (late ? '. Before it, this did:' : '')
    }
    this.say(line)
    this.tell(news)
    this.troubles(changed).forEach(this.say)
    if (wait && !this.last && owed.method !== 'GET') throw new Failed('there is no answer to it yet, so the steps after it were not done', { code: 3 })
    if (refused) throw new Failed(refused, { context: false })
    if (told) this.#told(told, before, view)
    if (expect && !found) {
      throw new Failed(shows(view, expect) ? `${quoted(expect)} was on the page before this step already, so it proves nothing. Do not repeat the step blindly`
        : `it was sent, but ${quoted(expect)} did not come${calm ? ' and the page is quiet' : ` in ${timeout ?? 10} s`}. Do not repeat the step blindly${calm ? `. If it can still come: wait ${quote(expect)}` : ''}`, { code: 3 })
    }
    const wall = moved && this.wall(view)
    if (wall) this.say(wall)
    if (this.last) this.show(view, { fresh: moved && !(this.place !== from && this.place.shown) })
    else this.pass(view)
  }

  // A change that is no answer yet. 'busy': only what was used went off, 'named': it says "Saving…" now.
  // 'clock': only the time on a clock went on. 'clock?': a line with a time in it is new, and may be a clock.
  #unanswered(diff, old, now, control, before, view) {
    if (diff.moved || !diff.added.length) return ''
    const was = control && before.controls.get(control.key), is = was && this.session.handles.now(control, view)
    const offs = line => line?.text.split('(disabled').length ?? 0
    const named = is && is.name !== was.name && BUSY.test(is.name) && !BUSY.test(was.name), busy = named || (is && offs(now[is.line]) > offs(old[was.line]))
    const bare = (line, c) => {
      const text = busy ? line.text.replace(/\(disabled(?:, )?([^)]*)\)/g, (_, more) => more && `(${more})`) : line.text
      return (named && line.keys.includes(c.key) ? text.replace(oneLine(c.name), '') : text).replace(CLOCK, '0:00')
    }
    const times = line => (line.text.match(CLOCK) || []).map(t => t.split(':').reduce((sum, n) => sum * 60 + parseInt(n), 0))
    const passed = (view.at - before.at) / 1000 + 2, left = diff.removed.map(i => old[i])
    for (const line of diff.added.map(i => now[i])) {
      const i = left.findIndex(l => bare(l, was) === bare(line, is) && times(l).every((t, n) => Math.abs(t - times(line)[n]) <= passed))
      if (i < 0) return diff.added.length === 1 && !left.length && times(line).length ? 'clock?' : ''
      left.splice(i, 1)
    }
    return left.length ? '' : named ? 'named' : busy ? 'busy' : 'clock'
  }

  // The text is proof when the page says it more often than before, or when the title or a
  // heading of another page says it. So does an alert, and the name of a file that has come.
  #proof(expect, old, now, moved, news) {
    const all = ({ lines, title }) => [...lines, { text: title || '' }], top = page => all({ ...page, lines: page.lines.filter(l => l.text.startsWith('#')) })
    return news.some(text => /^(alert:|downloaded) /.test(text) && count([{ text }], expect)) ||
      count(all(now), expect) > count(all(old), expect) || (moved && count(top(now), expect) > 0 && !count(top(old), expect))
  }

  // Go where a person's eyes would go: to the tab that has just opened, or back when it closed.
  async #follow(from) {
    const opened = (await this.session.arrivals()).at(-1)
    if (opened) {
      this.session.here = opened
      const start = Date.now()
      while (!opened.tab.closed && !opened.tab.moves && !opened.tab.barred && Date.now() - start < 3000) await this.pause(50)
      if (opened.tab.barred) { Object.assign(from.tab, { barred: opened.tab.barred, sent: opened.tab.sent }); await opened.tab.close() } else await opened.tab.settle(start, 10000)
    }
    if (this.tab?.closed) await this.session.sync(() => {})
    if (this.place !== from && this.tab && !opened) await this.tab.settle(Date.now() - 100)
  }

  // The browser itself refuses to send a form with a field left empty. Its little bubble is not on the page.
  async #refused({ tab }) {
    for (const frame of new Set([tab.main, tab.touched])) {
      const bad = frame && tab.worlds.has(frame) && await tab.ask(frame, 'complaint').catch(() => null)
      if (!bad) continue
      const control = this.view.controls.get(`${tab.worlds.get(frame).key}:${bad.id}`)
      return `the form was not sent. ${control ? this.label(control) : quoted(bad.name)}: ${oneLine(bad.message)}`
    }
  }

  // ---------------------------------------------------------------- telling
  // What the agent has not been shown yet: the changed lines, or the page when it is another one.
  show(view, { fresh = false, max } = {}) {
    const { place } = this, now = snapshot(view)
    const diff = !fresh && place.known && sameList(view.url, place.url) && compare(place.known, now)
    if (diff && diff.most <= 0.6) {
      const lines = changes(diff, place.known, now, view, this.number, max)
      lines.forEach(this.say)
      if (!lines.some(isCut)) this.session.handles.told(view, this.tab)
    } else {
      if (diff) this.say('most of the page changed:')
      this.page(view, { max: max ?? ARRIVED })
      place.shown = true
    }
    this.pass(view, true)
  }

  // What is new since the agent was last told, if a few lines can say all of it.
  news(view, { place = this.place, max } = {}) {
    const number = (control, view) => this.session.handles.number(control, view, place.tab)
    const now = snapshot(view), diff = compare(place.known, now), lines = changes(diff, place.known, now, view, number, max)
    if (diff.most > 0.6 || lines.some(isCut)) return
    lines.forEach(this.say)
    this.session.handles.told(view, place.tab)
    Object.assign(place, { known: now, url: view.url })
    return lines.length
  }

  // A look at a page that was printed before, by an earlier step or call.
  again(view) {
    const { place } = this, told = place.shown && view.url === place.url ? this.news(view) : undefined
    if (told === 0) this.say(`nothing else on the page changed. ${place.more.look ? 'The rest of it: look --more' : 'All of it again: look --full'}`)
    return told !== undefined
  }

  // The page is being left. What the steps before did to it could not be seen any more after that.
  leaving(place = this.place, view = place?.view) {
    if (view && place.known && !elsewhere(view.url, place.url)) this.news(view, { place, max: 600 })
  }

  // Which page this is. A look or read right after that leaves it out.
  named(view) { return this.session.named = title(view) }
  title(view) { if (title(view) !== this.session.named) this.say(this.named(view)) }

  // Remember the page as it is now, as the state that later changes are measured from.
  pass(view, always = false) {
    const { place } = this
    if (!always && place.known && sameList(view.url, place.url)) return
    if (!always) place.shown = false
    place.known = snapshot(view)
    place.url = view.url
  }

  page(view, options) {
    const { place, flags, session } = this
    const { text, left, end } = page(view, this.number, { menus: session.menus, again: true, ...options, max: flags.max ?? options.max })
    text.forEach(this.say)
    place.more = { look: end }
    if (left) this.say(`... ${many(left, 'more line')}: look --more${left > 50 ? ', or look word' : ''}`)
    else if (!text.length) this.say('the page shows no text. Next: shot, or wait "text"')
  }

  // After a failure: what the agent needs to see to decide what to do next.
  async context() {
    if (!this.tab || this.tab.closed || this.tab.dialog) return
    const view = await this.see()
    const { place } = this
    if (!place.shown) this.say(title(view))
    this.show(view, { fresh: !place.shown, max: CONTEXT })
  }

  #told(control, before, view) {
    const { known } = this.place, now = this.session.handles.now(control, view), was = before.controls.get(control.key)
    if (!known || !now || !was) return
    const value = c => `="${oneLine(c.value || '')}"`
    const bare = (text, c) => c.kind === 'radio' ? text.replaceAll('(o)', '( )') : c.kind === 'check' ? text.replace(/\[[x -]\] /g, '')
      : FIELDS.has(c.kind) ? text.replace(view.lines[now.line].keys.length > 1 ? value(c) : /=".*"/, '=') : text.replace(oneLine(c.name), '')
    for (const line of now.kind === 'radio' ? view.lines : [view.lines[now.line]]) {
      const i = known.findIndex(l => l.keys.some(k => line.keys.includes(k)) || l.keys.includes(control.key))
      if (i < 0) continue
      if (bare(known[i].text, was) === bare(plain(line), now)) known[i] = snapshot({ lines: [line] })[0]
      else if (FIELDS.has(now.kind)) for (const part of ['text', 'bare']) known[i] = { ...known[i], [part]: known[i][part].replace(value(was), () => value(now)) }
    }
  }

  // Messages that came and went during this call, and that nobody was shown.
  moments(printed) {
    const bare = text => text.replace(/@\d+/g, '').replace(/[^\p{L}]+/gu, '').toLowerCase(), said = [bare(printed)], missed = []
    for (const { toasts, view } of this.session.places) {
      for (const toast of toasts?.values() ?? []) {
        if (toast.heard) continue
        toast.heard = true
        if (!toast.gone || [...said, bare(view.lines.map(plain).join(' '))].some(text => text.includes(bare(toast.text)))) continue
        said.push(bare(toast.text))
        missed.push(toast.text)
      }
    }
    for (const text of missed.slice(-3)) this.say(`for a moment: ${quoted(text, 200)}`)
  }

  tell(news) {
    for (const text of few(news)) if (/^the download of /.test(text)) throw new Failed(text, { code: this.flags.expect ? 3 : 1 }); else this.say(text)
  }

  // Alerts, downloads and closed gates, each told once.
  async events({ tab }) {
    const out = [], tabs = new Set([tab, this.tab].filter(Boolean))
    for (const t of tabs) for (const text of t.alerts?.splice(0) ?? []) out.push(`alert: ${quoted(text, 400)}`)
    for (const t of tabs) {
      if (!t.barred) continue
      const to = `${shortAddress(t.barred)}, which is not on the list of allowed sites (AGENT_BROWSER_ALLOW)`
      out.push(t.sent ? `the page opened ${to}. It was closed at once, but that site got the request` : `the page wanted to go to ${to}`)
      t.barred = t.sent = null
    }
    const files = [...tab.browser.downloads.values()].filter(f => !f.told && (!f.tab || tabs.has(f.tab) || tabs.has(f.tab.opener)))
    for (const file of files) {
      const end = Date.now() + (file.late ? 0 : (this.flags.timeout ?? 30) * 1000)
      while (file.state === 'inProgress' && Date.now() < end) await this.pause(50)
      const name = oneLine(file.name)
      if (file.state === 'inProgress') {
        if (!file.late) out.push(`still downloading ${quoted(name)}, ${size(file.bytes || 0)} so far. Next: wait 30s`)
        file.late = true
        continue
      }
      file.told = true
      if (file.state === 'completed') out.push(`downloaded ${quoted(file.path || name, 1000)} (${size(file.bytes || 0)})`)
      else out.push(file.late && this.step.verb !== 'wait' ? `an earlier download, ${quoted(name)}, broke off` : `the download of ${quoted(name)} broke off`)
    }
    return out
  }

  // Errors of the page are news on your own site, or when a step had no effect.
  troubles(changed, opening = false) {
    const { tab, place } = this, out = new Map()
    const add = text => out.set(text, (out.get(text) || 0) + 1)
    for (const entry of tab.log) {
      if (entry.told) continue
      entry.told = true
      if (entry.level === 'error' && (local(entry.page) || (!changed && !opening))) add(`page error${whence(entry, tab)}: ${quoted(entry.text)}${entry.where ? ` (${oneLine(entry.where)})` : ''}`)
    }
    const mine = local(tab.url)
    for (const r of tab.requests) {
      if (r.told || !(r.status >= 400 || r.error)) continue
      r.told = true
      if ((r.type === 'Document' && r.frame === tab.main) || r.url.endsWith('/favicon.ico')) continue
      if (/BLOCKED/.test(r.error || '') || siteOf(r.url) !== siteOf(tab.url)) continue
      if (mine || (!opening && /^(XHR|Fetch|Document)$/.test(r.type))) add(`request failed: ${r.method} ${this.path(r.url)} ${r.status >= 400 ? r.status : r.error.replace('net::', '')} (net ${this.count(r, place)})`)
    }
    const all = [...out].map(([text, n]) => n > 1 ? `${text} x${n}` : text)
    return all.length > 3 ? [...all.slice(0, 3), `... ${all.length - 3} more: log, net`] : all
  }

  count(request, place = this.place) {
    for (const r of place.tab.requests) r.n ??= place.requests = (place.requests || 0) + 1
    return request.n
  }

  path(url) {
    try {
      const u = new URL(url), own = u.origin === new URL(this.tab.url).origin
      return cut(oneLine(own ? u.pathname + u.search : shortAddress(url)), 160)
    } catch { return cut(oneLine(url), 160) }
  }

  wall(view) {
    if (view.lines.length > 15) return ''
    const asks = /just a moment|attention required|verify (that )?you are (a )?human|are you a (human|robot)|robot check|security check/i
    const frames = [...this.tab.frames.values()].some(f => /challenges\.cloudflare\.com|recaptcha\/(api2|enterprise)\/bframe|hcaptcha\.com|arkoselabs/.test(f.url || ''))
    if (!frames && !asks.test(view.title) && !view.lines.some(l => asks.test(plain(l)))) return ''
    return 'this is a check against robots, and agent_browser does not solve those. Next: show, let a person pass it, then wait "text" --timeout 300. Or: use mine'
  }

  // Names, because handles mean nothing tomorrow.
  play(...parts) {
    const { flags } = this.step, near = flags.near && !/^@\d+$/.test(flags.near) ? flags.near : this.target?.near
    const line = parts.map(part => part === '--near' ? part : quote(part))
    if (near && !parts.includes('--near')) line.push('--near', quote(near))
    if (flags.expect) line.push('--expect', quote(flags.expect))
    this.replay.push(line.join(' '))
  }
}

// A page may call alert() hundreds of times.
export function few(news) {
  const all = news.filter(text => text.startsWith('alert: ')).length
  let n = 0
  return news.flatMap(text => !text.startsWith('alert: ') || ++n <= 3 ? [text] : n === all ? [`... ${many(all - 3, 'more alert')}`] : [])
}

// What page.js says of a thing: its text in quotes, or "a div with no text".
const described = text => /^"/.test(text) ? quoted(text.slice(1, -1)) : text
const said = (head, view) => typeof head === 'function' ? head(view) : head

// "... 12 more lines" says that not all was said.
const isCut = line => /^(- )?\.\.\. /.test(line)

export const shows = (view, text) => count([...snapshot(view), { text: view.title }], text) > 0

// How often these lines say it, as whole words.
function count(lines, text) {
  const want = norm(text)
  return times(norm(lines.map(l => want.includes('(') ? l.text : l.bare ?? l.text).join(' ')), want)
}
