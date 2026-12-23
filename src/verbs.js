// What each verb does. How a thing is found, waited for and reported is in act.js.
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join as inside, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { homedir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { Failed, SELECTOR, elsewhere, few, shows, span, whence } from './act.js'
import { HOME } from './chrome.js'
import { beside, find, norm, rowOf, sameText, splitTarget, times } from './match.js'
import { article, clean, compare, cut, fullAddress, list, many, oneLine, page, plain, quoted, shortAddress, size, snapshot, title } from './report.js'
import { Misread, join, quote } from './script.js'

const FIELD = ['text', 'combo', 'slider', 'select', 'file']
const CHOICE = ['select', 'combo'], INPUT = ['combo', 'text']
const OPENER = ['select', 'combo', 'button', 'click', 'tab', 'link', 'text']
const quit = (text, more) => { throw new Failed(text, { context: false, ...more }) }
const HANDLE = /^@\d+$/
const indented = text => clean(text).split('\n').map(l => ' ' + l).join('\n')

export const VERBS = {
  // ---------------------------------------------------------------- see
  async open(act) {
    const text = join(act.words), { session, cwd, flags } = act
    let url = fullAddress(text)
    const file = resolve(cwd, text.replace(/^~(?=[/\\]|$)/, homedir()))
    if (!/^[a-z][a-z\d+.-]+:/i.test(text) && existsSync(file) && (!url || /[/\\]|\.html?$/i.test(text))) url = pathToFileURL(file).href
    // No site ends in .html, and an address begins with its site.
    else if (/^(\.{0,2}[/\\]|~([/\\]|$))/.test(text) || (/\.(html?|pdf|svg|txt)$/i.test(text) && (!url || /^[^/\\?#:]+$/.test(text)))) quit(`there is no file ${file}`)
    if (!url) quit(`${quoted(text)} is not an address. Use: open shop.example/login`, { code: 2 })
    if (!session.allowed(url)) quit(`${shortAddress(url)} is not on the list of allowed sites (AGENT_BROWSER_ALLOW)`)
    const { tab } = session.here || await session.open()
    if (tab.dialog) await tab.answer(true)
    act.go()
    await wake(tab)
    let { error } = await tab.goto(url, flags.timeout && flags.timeout * 1000)
    // A site without https is no reason to stop, but one whose certificate is wrong is.
    const plainly = /CONNECTION_REFUSED/.test(error) && url.startsWith('https://') && !/^https:/i.test(text)
    if (plainly) ({ error } = await tab.goto('http://' + text))
    if (error) quit(unreachable(error, url))
    act.play('open', act.step.words.length === 1 ? act.step.words[0].t : url)
    await arrive(act, 'opened ', plainly && 'this site has no https, so everything here travels without encryption')
  },

  async look(act) {
    const { flags, words, place } = act, want = flags.find || join(words)
    act.need()
    if (flags.more && !place.more.look) quit('the last look showed everything. Next: look')
    const view = await act.seeReady()
    if (flags.only) {
      const { text, left } = list(view, act.number, flags.only, flags.max)
      if (!text.length) quit(`this page has no ${flags.only}. Next: look`)
      text.forEach(act.say)
      return left && act.say(`... ${many(left, 'more line')}: use a larger --max`)
    }
    if (want) return part(act, view, want)
    const later = !act.first && !flags.full && !flags.more && !flags.max
    if (later && !act.whole && act.again(view)) return
    if (!flags.more) act.title(view)
    act.page(view, { max: act.whole ? 8000 : 4000, full: flags.full, long: act.whole, after: flags.more && place.more.look, again: later })
    place.shown = true
    act.pass(view, true)
  },

  async read(act) {
    const { flags, words, place } = act, want = flags.find || join(words), tab = act.need()
    if (act.whole || flags.only || HANDLE.test(want)) return VERBS.look(act)
    if (flags.more && !place.more.read) quit('the last read showed everything. Next: read')
    if (tab.dialog) quit(act.question())
    await act.seeReady()
    const view = await tab.view({ md: true, links: flags.links })
    const { text, left, end, found, where, skipped } = article(view, { max: flags.max ?? 8000, words: want, after: flags.more && place.more.read })
    if (!found) quit(want ? `nothing on this page is about ${quoted(want)}${await act.unloaded() || (SELECTOR.test(want) ? ', which looks like a selector. Use words of the page' : `. Next: read, or look ${want}`)}` : 'the page shows no text. Next: shot')
    if (!flags.more && !want) act.title(view)
    if (where !== undefined) act.say(`outside the main part${where && ` (${where})`}:`)
    text.forEach(act.say)
    place.more.read = want ? null : end
    if (left > 0) act.say(`... ${many(left, 'more character')}: ${want ? 'use a larger --max' : 'read --more'}`)
    else if (skipped && !want) act.say(`(${many(skipped, 'line')} outside the main part left out: look, or read "words")`)
  },

  async shot(act) {
    const { words, flags, cwd } = act, tab = act.need(), type = /\.jpe?g$/i.test(words.at(-1)?.t || '') ? 'jpeg' : 'png'
    const name = /\.(png|jpe?g)$/i.test(words.at(-1)?.t || '') ? words.pop().t : null
    if (tab.dialog) quit(act.question())
    const control = words.length ? await act.locate(words) : null
    if (control) await act.aim(control).catch(() => {})
    const data = await tab.shot({ full: flags.full, control, type })
    const file = name ? resolve(cwd, name) : nextShot()
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, data)
    if (act.image) act.image({ data: data.toString('base64'), type: 'image/' + type })
    const [wide, high] = type === 'png' ? [data.readUInt32BE(16), data.readUInt32BE(20)] : []
    act.say(`${file} (${wide ? `${wide}x${high}, ` : ''}${size(data.length)})`)
  },

  // ---------------------------------------------------------------- do
  click: act => click(act),
  doubleclick: act => click(act, { count: 2 }, 'double-clicked'),
  rightclick: act => click(act, { button: 'right' }, 'right-clicked'),

  async fill(act) {
    const [target, rest] = split(act, await act.see(), FIELD)
    if (!rest.length) throw new Misread(`what should go into ${quoted(join(target))}? Use: fill ${join(target)} "text"`)
    const control = await act.locate(target, { kinds: FIELD }), text = join(rest)
    if (control.kind === 'select') { act.play('pick', name(act, target), text); return choose(act, control, text) }
    const { password } = await act.tab.ask(control.frame, 'now', control.id)
    let boxes
    act.play('fill', name(act, target), password && !/\uE010/.test(join(act.step.words)) ? '\uE010PASSWORD\uE011' : join(act.step.words.slice(target.length)))
    const hint = act.step.backslash ? `. The \\n in it is a backslash and an n. For a new line write $'one\\ntwo'` : ''
    const held = now => now && (act.tab?.alive(control) || sameText(now.value, text))
    await act.act(view => `filled ${held(act.session.handles.now(control, view)) ? act.label(control, view) : went(act, control, { value: password ? '***' : cut(text, 120) })}${boxes || ''}${hint}`, async () => { boxes = await put(act, control, text) }, { silent: true, told: control })
  },

  async pick(act) {
    const view = await act.see(), [target, rest] = split(act, view, OPENER), option = join(rest), called = join(target)
    if (!rest.length) throw new Misread(`which option of ${quoted(called)}? Use: pick ${called} "option"`)
    // A dropdown often shows its value as its name, and has its label beside it. So do radio buttons.
    const label = !/^@\d+$/.test(called) && !find(view, called).control ? beside(view, called, [...CHOICE, 'button', 'click', 'radio']) : []
    if (label[0]?.kind === 'radio') {
      const { control, several } = find({ ...view, controls: new Map(label.map(c => [c.key, c])) }, option, { most: 1.5 })
      if (!control) quit(`${quoted(called)} has ${several ? 'several options like' : 'no option'} ${quoted(option)}. It has:`, { lines: act.lines(label, view) })
      act.play('check', option, '--near', called)
      return tick(act, control, true)
    }
    const control = label.length === 1 ? label[0] : await act.locate(target, { kinds: CHOICE })
    act.play('pick', name(act, target), join(act.step.words.slice(target.length)))
    if (control.kind === 'select') await choose(act, control, option)
    else if (control.kind === 'radio') await tick(act, control, true)
    else await chooseDrawn(act, control, option)
  },

  check: act => tick(act, null, true),
  uncheck: act => tick(act, null, false),

  async press(act) {
    const tab = act.need(), keys = act.words.map(w => w.t)
    await act.see()
    act.play('press', ...keys)
    const enter = keys.some(k => /^(enter|return)$/i.test(k)), { fills } = act.place
    if (enter) await settled(act, null, 'enter')
    await act.act(`pressed ${keys.join(' ')}`, async () => { for (const key of keys) { act.go(); await tab.press(key) } }, {
      form: enter, most: keys.every(k => /^(shift[+-])?(tab|home|end|(arrow)?(up|down|left|right))$/i.test(k)) ? 200 : undefined,
    })
    // Other keys may change the text on purpose.
    if (enter) fills?.clear()
    else if (!keys.every(k => /^(shift[+-])?tab$/i.test(k))) fills?.delete([...fills.keys()].at(-1))
  },

  async type(act) {
    const tab = act.need(), [first, ...rest] = act.words
    await act.see()
    let into
    if (/^@\d+$/.test(first.t) && rest.length) {
      into = await act.locate([first])
      await act.click(into)
    } else if (!(await tab.js('!!document.activeElement && document.activeElement !== document.body')).value) {
      quit('no field has the cursor, so the text would go nowhere. Use: fill X text, or click X first')
    }
    const text = join(into ? rest : act.words), { fills } = act.place
    fills?.delete(into ? into.key : [...fills.keys()].at(-1))
    if (into) act.play('click', name(act, [first]))
    act.play('type', join(act.step.words.slice(into ? 1 : 0)))
    const said = nameOf(act, text), frame = into?.frame || [tab.touched, tab.main].find(f => tab.worlds.has(f))
    if (said) await tab.ask(frame, 'hide', into?.id ?? 0, { said, text })
    await act.act(`typed ${quoted(text)}`, async () => { for (const char of text) { act.go(); await tab.type(char) } })
  },

  async hover(act) {
    const control = await act.locate(act.words, { text: true }), spot = await act.aim(control)
    act.play('hover', name(act, act.words))
    await act.act(`the mouse is on ${act.label(control)}`, () => act.tab.move(spot.own))
  },

  async drag(act) {
    const [a, b] = act.words
    const from = await act.locate([a], { text: true, near: undefined }), one = name(act, [a])
    const to = await act.locate([b], { text: true, near: undefined }), two = name(act, [b])
    act.target = null
    act.play('drag', one, two)
    await act.aim(from)
    await act.aim(to)
    const start = await act.aim(from), end = await act.aim(to)
    await act.act(`dragged ${act.label(from)} to ${act.label(to)}`, () => act.tab.drag(start, end))
  },

  async upload(act) {
    const { words, cwd } = act, tab = act.need(), path = w => resolve(cwd, w.t)
    let first = words.findIndex(w => existsSync(path(w)))
    if (first < 0) first = Math.min(1, words.length - 1)
    const target = words.slice(0, first), files = words.slice(first).map(path)
    for (const file of files) if (!existsSync(file) || statSync(file).isDirectory()) quit(`there is no file ${file}`)
    const view = await act.see()
    const fields = [...view.controls.values()].filter(c => c.kind === 'file')
    let control
    if (target.length) {
      control = await act.locate(target, { kinds: ['file'], text: true })
      // Words above a field that has another name are a place to drop files on, and not that field.
      const want = norm(join(target)), says = text => norm(text || '').includes(want)
      if (FIELD.includes(control.kind) && control.kind !== 'file' && says(control.beside) && !says(control.name)) control = await act.plainText(join(target), act.view) || control
    }
    else if (fields.length === 1) [control] = fields
    else if (fields.length) quit('the page has several file fields. Name one: upload X file', { lines: act.lines(fields) })
    else {
      const ids = await tab.ask(tab.main, 'fileInputs')
      if (ids.length !== 1) quit(ids.length ? 'the page has several hidden file fields. Name the button that opens the one you mean: upload X file' : 'the page has no file field. Name the button that asks for the file: upload X file')
      control = { id: ids[0], frame: tab.main, key: `${tab.worlds.get(tab.main).key}:${ids[0]}`, kind: 'hidden' }
    }
    const names = files.map(f => f.split(/[/\\]/).pop()).join(', ')
    if (fields.includes(control)) act.number(control, view)
    const send = async () => {
      if (control.kind === 'file' || control.kind === 'hidden') {
        if ((await tab.js('el => el.matches(":disabled")', control)).value) quit(control.kind === 'file' ? `${act.label(control)} is disabled` : 'the file field of this page is disabled')
        if (files.length > 1 && !(await tab.js('el => el.multiple', control)).value) quit('this field takes one file only')
        return tab.setFiles(control, files)
      }
      if (control.kind === 'plain') return tab.dropFiles(await act.aim(control), files)
      if (!await tab.chooseFiles(() => act.click(control), files)) throw new Failed(`${act.label(control)} did not ask for a file`)
    }
    act.play('upload', ...target.length ? [name(act, target)] : [], ...files)
    const did = control.kind === 'plain' ? 'dropped' : 'uploaded', field = control.kind === 'file'
    await act.act(after => `${did} ${names}${control.kind === 'hidden' ? '' : ` ${field ? 'to' : control.kind === 'plain' ? 'on' : 'with'} ${act.label(control, after)}`}`, send, { told: field && control, silent: field })
  },

  async scroll(act) {
    const tab = act.need(), [, where, by] = /^(up|down|top|bottom)(?: (\d+)(?:px)?)?$/i.exec(join(act.words))?.map(w => w?.toLowerCase()) || []
    if (!where) {
      const control = await act.locate(act.words, { text: true })
      act.play('scroll', name(act, act.words))
      return act.act(`scrolled to ${act.label(control)}`, () => act.aim(control), { silent: true })
    }
    await act.see()
    act.play('scroll', ...join(act.words).split(' '))
    let went
    await act.act(async view => {
      const now = view ? await tab.ask(tab.main, 'scroll').catch(() => went) : went, grew = now.height > went.height + 4
      if (grew) act.place.grew = tab.moves
      if (!went.moved && !grew) return `already at the ${/up|top/.test(where) ? 'top' : 'end'}`
      return `scrolled ${where}${grew ? ', more came. It is not the end yet' : went.end ? ', at the end now' : ''}`
    }, async () => { went = await tab.ask(tab.main, 'scroll', where, +by || 0) }, { silent: true, patient: true })
  },

  back: act => travel(act, -1),
  forward: act => travel(act, 1),
  async reload(act) {
    const tab = act.need(), since = Date.now()
    if (tab.dialog) await tab.answer(false)
    await wake(tab)
    await tab.send('Page.reload')
    await tab.settle(since, 10000)
    act.play('reload')
    await arrive(act, 'reloaded ')
  },

  async dialog(act) {
    const tab = act.need(), yes = /^(accept|ok|yes)$/i.test(act.words[0].t), text = join(act.words.slice(1))
    if (!tab.dialog) quit('no question box is open. Next: look')
    const { type, message, value } = tab.dialog
    act.play('dialog', yes ? 'accept' : 'dismiss', ...text ? [text] : [])
    act.view = null
    await act.act(`${yes ? 'accepted' : 'dismissed'} ${quoted(message, 80)}${yes && type === 'prompt' ? ` with ${quoted(text || value || '')}` : ''}`, () => tab.answer(yes, yes ? text || value : undefined))
  },

  // ---------------------------------------------------------------- wait
  async wait(act) {
    const { words, flags } = act, first = words[0].t, only = words.length === 1 && !words[0].q, ms = span(act.step)
    if (ms !== undefined) {
      if (act.tab && !act.tab.dialog) await act.see()
      await act.pause(ms)
      act.play('wait', first)
      return finish(act, `waited ${ms / 1000} s`)
    }
    act.need()
    if (only && /^(load|idle|networkidle|domcontentloaded|ready)$/i.test(first)) {
      await act.tab.settle(Date.now() - 2000, 10000)
      return finish(act, 'the page is quiet')
    }
    const gone = !words[0].q && first === 'gone' && words.length > 1, address = !words[0].q && first === 'url' && words.length > 1
    const want = join(gone || address ? words.slice(1) : words), handle = /^@(\d+)$/.exec(want)?.[1]
    const most = flags.timeout ?? 15, start = Date.now()
    const there = view => {
      if (address) return view.url.includes(want)
      if (!handle) return shows(view, want)
      if (!act.session.handles.get(+handle)) quit(`there is no @${handle}`)
      const control = act.session.handles.at(+handle, view)
      return !!control && (gone || !control.off)
    }
    for (;;) {
      if (act.tab.dialog) quit(act.question())
      const at = Date.now(), view = await act.see()
      if (there(view) !== gone) break
      if (Date.now() - start > most * 1000) {
        const what = address ? `the address is still ${shortAddress(view.url)}` : `${handle ? want : quoted(want)} ${gone ? 'is still there' : 'did not come'}`
        throw new Failed(`waited ${most} s, ${what}`)
      }
      await act.pause(Math.max(100, (Date.now() - at) * 2))
      await act.session.sync(act.say)
      act.need()
    }
    if (!handle) act.play('wait', ...gone ? ['gone'] : address ? ['url'] : [], join(act.step.words.slice(gone || address ? 1 : 0)))
    await finish(act, `${address ? `the address has ${quoted(want)}` : handle ? want : quoted(want)} ${address ? 'now' : gone ? 'is gone' : 'is there'}`)
  },

  // ---------------------------------------------------------------- tabs
  async tabs(act) {
    const { places, here } = act.session
    if (!places.length) act.need()
    if (!here?.tab.dialog) await act.see().catch(() => {})
    for (const p of places) act.say(`${p === here ? '*' : ' '}${entry(p)}`)
  },

  async tab(act) {
    const { session, words } = act
    if (words[0].t === 'new') {
      if (words.length < 2) { await session.open(); act.play('tab', 'new'); return act.say(`tab ${session.here.n} is open and empty. Next: open URL`) }
      await session.open()
      act.play('tab', 'new')
      act.words = words.slice(1)
      act.step = { ...act.step, words: act.step.words.slice(1) }
      return VERBS.open(act)
    }
    const wanted = session.places.find(p => p.n === +words[0].t)
    if (!wanted) quit(session.places.length ? `there is no tab ${words[0].t}` : 'no tab is open. Next: open URL', { lines: allTabs(session) })
    session.here = wanted
    act.play('tab', words[0].t)
    if (wanted.tab.dialog) return act.say(act.question())
    const view = await act.seeReady()
    act.say(`tab ${wanted.n}: ${act.named(view)}`)
    if (act.last) act.show(view, { fresh: !wanted.shown })
  },

  async close(act) {
    const { session, words } = act, which = words[0]?.t
    if (which === 'all') {
      const n = session.places.length
      await Promise.all(session.places.splice(0).map(p => p.tab.close()))
      session.here = null
      act.play('close', 'all')
      return act.say(`closed ${many(n, 'tab')}`)
    }
    if (!act.tab) act.need()
    const place = which ? session.places.find(p => p.n === +which) : session.here
    if (!place) quit(`there is no tab ${which}`, { lines: allTabs(session) })
    await place.tab.close()
    session.places = session.places.filter(p => p !== place)
    if (place === session.here) session.here = session.places.find(p => p === place.opener) || session.places.at(-1) || null
    act.play('close', ...which ? [which] : [])
    act.say(`closed tab ${place.n}, ${session.here ? `now in tab ${session.here.n}: ${shortAddress(session.here.tab.url)}` : 'no tab is open now'}`)
  },

  // ---------------------------------------------------------------- check your own app
  async js(act) {
    const tab = act.need(), { words, flags } = act
    if (tab.dialog) quit(act.question())
    const control = words.length > 1 ? await act.locate([words[0]]) : null
    const code = words.at(-1).t, url = tab.url, since = Date.now()
    act.go()
    const { value, error } = await tab.js(code, control)
    if (error) quit('the code failed:', { lines: [indented(cut(error.split('\n').filter(l => !/^\s+at /.test(l)).join('\n'), 500))] })
    const text = value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value), max = flags.max ?? 4000
    act.say(text ? indented(cut(text, max)) : value === '' ? 'the result is an empty text' : 'done, no result')
    if (text.length > max) act.say(`... ${many(text.length - max, 'more character')}: use a larger --max`)
    if (!control) act.play('js', code)
    await tab.settle(since, 1000)
    if (tab.dialog) act.say(act.question())
    if (elsewhere(tab.url, url)) act.say(`now at ${shortAddress(tab.url)}`)
  },

  async log(act) {
    const tab = act.need(), want = norm(join(act.words)), rows = []
    for (const entry of tab.log) {
      const { level, text, where } = entry, row = `${level}${whence(entry, tab)} ${oneLine(text)}${where ? ` (${where})` : ''}`
      if (!norm(row).includes(want)) continue
      if (rows.at(-1)?.row === row) rows.at(-1).times++
      else rows.push({ row, times: 1 })
    }
    if (!rows.length) return act.say(want ? `nothing in the log has ${quoted(want)}` : 'the log is empty')
    tail(act, rows.map(({ row, times }) => row + (times > 1 ? ` x${times}` : '')))
  },

  async net(act) {
    const tab = act.need(), want = join(act.words), { requests } = tab
    const from = Math.max(0, requests.findLastIndex(r => r.type === 'Document' && r.frame === tab.main && r.id === r.loaderId))
    if (requests.length) act.count(requests[0])
    const line = r => `${r.n} ${r.method} ${act.path(r.url)} ${r.error ? r.error.replace('net::', '') : r.status ?? 'no answer yet'}`
    if (/^\d+$/.test(want)) {
      const request = requests.find(r => r.n === +want)
      if (!request) quit(`there is no request ${want}. Next: net`)
      act.say(line(request) + (request.mime ? ` ${oneLine(request.mime)}` : ''))
      const body = await tab.body(request).catch(() => null), max = act.flags.max ?? 4000
      if (!body) return act.say(body === '' ? 'the answer is empty' : 'Chrome has no answer to show for this one')
      act.say(indented(cut(body, max)))
      if (body.length > max) act.say(`... ${many(body.length - max, 'more character')}: use a larger --max`)
      return
    }
    const now = requests.slice(from), main = r => /^(XHR|Fetch|Document)$/.test(r.type) || r.error || r.status >= 400
    const rows = now.filter(r => want ? `${r.method} ${r.url} ${r.status}`.includes(want) : act.flags.full || main(r))
    if (!rows.length) return act.say(want ? `no request of this page has ${quoted(want)}` : 'this page asked for nothing')
    tail(act, rows.map(line))
    if (!want && rows.length < now.length) act.say(`${many(now.length - rows.length, 'file')} not listed: net --full`)
  },

  async size(act) {
    const [width, height] = act.words[0].t.split(/[x×,]/i).map(Number), phone = width < 700
    if (!act.tab) await act.session.open()
    act.session.size = [width, height, phone]
    act.view = await act.see()
    act.play('size', act.words[0].t)
    let wide
    await act.act(() => `the page is ${width}x${height} now${wide > width ? `, but it has no viewport meta tag that fits, so a phone draws it ${wide} wide` : ''}`, async () => {
      await act.tab.resize(width, height, phone)
      wide = (await act.tab.js('innerWidth')).value
    }, { silent: true })
  },

  // ---------------------------------------------------------------- the browser itself
  async show(act) {
    const { session } = act
    const already = await session.host.reopen(session, true)
    act.say(`${already ? 'the window is open already' : 'a window is open'}${act.tab ? ` at ${shortAddress(act.tab.url)}` : ''}. A person can use it now. Next: wait "text they will get to" --timeout 300`)
  },

  async hide(act) {
    const { session } = act
    const already = await session.host.reopen(session, false)
    act.say(`${already ? 'it was hidden already' : 'the window is closed, and the browser goes on hidden'}${act.tab ? ` at ${shortAddress(act.tab.url)}` : ''}`)
  },

  async use(act) {
    const { session } = act, asked = act.words[0].t, fresh = asked === 'fresh'
    const which = asked === 'own' || fresh ? 'main' : asked, port = /^\d+$/.test(which), address = /^(wss?|https?):\/\//.test(which)
    if (!port && !address && !/^\w[\w.-]{0,39}$/.test(which)) quit(`${quoted(which)} can not be the name of a profile. Use letters, digits, - and _`, { code: 2 })
    const browser = await session.host.browser(which)
    await session.leave()
    Object.assign(session, { which, fresh, lost: null })
    act.play('use', asked)
    const what = which === 'mine' ? 'your own Chrome' : port || address ? `the Chrome at ${which}` : fresh ? 'a fresh browser without logins' : which === 'main' ? 'the own browser of agent_browser' : `the profile ${quoted(which)}`
    act.say(`using ${what} (${oneLine(browser.version || 'Chrome')}). Next: open URL`)
  },

  async steps(act) {
    const { played } = act.session
    if (!played.length) return act.say('no step has worked yet')
    if (played.some(line => line.includes('$PASSWORD'))) act.say('# Set PASSWORD in your environment first.')
    played.forEach(act.say)
  },

  async stop(act) {
    const { session, words } = act, all = words[0]?.t === 'all'
    const n = await session.host.end(all ? null : session)
    act.say(all ? `stopped ${many(n, 'session')}` : 'stopped')
  },
}

// ------------------------------------------------------------------ parts of the above
const entry = ({ n, tab, view }) => `${n} ${title({ url: tab.url, title: (view?.url === tab.url ? view : tab).title })}`
const allTabs = session => session.places.map(p => ' ' + entry(p))

// The name under which a script finds this thing again.
function name(act, words) {
  const { target } = act
  return /^@\d+$/.test(words[0].t) ? target ? target.name : words[0].t : join(act.step.words.slice(0, words.length))
}

// Where the name ends. On "First name (in passport)", the text in "First name Ada" may also be "name Ada".
function split(act, view, kinds) {
  const [target, rest] = splitTarget(act.words, view, kinds), said = join(target)
  const { control } = rest.length && target.length > 1 ? find(view, said, { kinds }) : {}
  if (control && ![control.name, control.beside || ''].some(name => norm(name) === norm(said))) {
    throw new Misread(`where does the name end? There is ${quoted(control.name)}. Use quotes: ${act.step.verb} ${quote(said)} "..."`)
  }
  return [target, rest]
}

// The row that a click with --near went to, without its other buttons.
const row = (view, control) => plain(view.lines[control.line]).split(' | ').filter(part => !/^\[.*\]$/.test(part)).join(' | ') || rowOf(view, control).join(' | ')

async function click(act, options = {}, did = 'clicked') {
  const control = await act.locate(act.words, { text: true })
  if (control.kind === 'select' && !options.button) {
    const [, options] = /\{([^}]*)/.exec(plain(act.view.lines[control.line])) || []
    quit(`${act.label(control)} is a dropdown, and it opens outside the page. Use: pick ${quoted(control.name)} "option"${options ? `\n {${options}}` : ''}`)
  }
  if (control.kind === 'file') quit(`${act.label(control)} takes a file. Use: upload ${quoted(control.name)} path/to/file`)
  await settled(act, control)
  // With the row that was really used: the list may have moved on before the press.
  const near = () => act.flags.near ? ` in ${quoted(row(act.used.view, act.used.control), 100)}` : act.target?.near ? ` near ${quoted(act.target.near)}` : ''
  act.play(act.step.verb, name(act, act.words))
  const before = act.label(control), box = control.kind === 'check' || control.kind === 'radio'
  await act.act(view => `${did} ${box ? act.label(control, view) : before}${near()}${act.slid ? ', but it moved away under the press. Check what came of it' : ''}`, () => act.click(control, options), { form: !FIELD.includes(control.kind), control, told: box && control })
}

// ---------------------------------------------------------------- what was filled must stay
// Some widgets throw a text away when the cursor leaves the field: they count only real keys, or it is
// not written their way. So what was filled is looked at once more when the next step uses something else.
const holds = (now, text) => now.password ? now.length === text.length : sameText(now.value, text)
const blank = text => !/[\p{L}\p{N}]/u.test(text)
const lost = (now, { text, was }) => now.password ? !now.length : !holds(now, text) && (blank(now.value) || now.value === was)
// The page may write a text its own way, but another number is another number.
function altered(now, { text }) {
  const digits = t => t.replace(/\D/g, ''), number = /^[\p{Sc}\s%+-]*\d[\d.,\s]*[\p{Sc}\s%]*$/u
  if (now.password || holds(now, text) || !number.test(text) || !number.test(now.value)) return false
  return !/[.,]\d/.test(text) || !digits(text).startsWith(digits(now.value).slice(0, -1))
}

// `how`: 'click' lets the cursor leave now, for `next`. 'fill': it is in `next` already. 'enter': it stays where it is.
async function settled(act, next, how = 'click') {
  const { tab, place, session } = act, { fills } = place
  // In another document the same number means another field.
  for (const [key, f] of fills || []) if (!tab.alive(f.control)) fills.delete(key)
  const last = [...fills?.values() ?? []].at(-1)
  if (!last || last.control.key === next?.key) return
  // A suggestion or a day in the calendar of this field: the page fills in the rest, and the cursor has to stay.
  const same = c => c.kind === next.kind && c.name === next.name
  if (how === 'click' && !last.left && (next.option || next.kind === 'item' || /^\d\d?$/.test(next.name) || ![...last.view.controls.values()].some(same))) return fills.delete(last.control.key)
  const ask = (f, verb, ...args) => tab.ask(f.control.frame, verb, f.id, ...args).catch(error => { if (tab.dialog) throw error; return { gone: true } })
  const goal = next?.frame === last.control.frame && !FIELD.includes(next.kind) && next.kind !== 'plain' ? next.id : undefined
  const leave = f => ask(f, 'leave', goal), broken = (now, f) => lost(now, f) || (f === last && altered(now, f))
  let again = false
  for (const f of how === 'fill' ? [last] : fills.values()) {
    if (how === 'enter' && f === last) continue
    let now = await (f === last && how === 'click' && !f.left ? leave(f) : ask(f, 'now'))
    f.left = true
    if (now.gone) { fills.delete(f.control.key); continue }
    if (!broken(now, f)) continue
    // A field that makes a chip of its text has not lost it.
    if (/\p{L}/u.test(f.text) && newly(f.view, await act.see(), f.control, [f.text])) { fills.delete(f.control.key); continue }
    if (!f.keys && (await ask(f, 'grab')).ok) {
      f.keys = again = true
      await tab.press('Backspace')
      for (const char of f.text) { act.go(); await tab.type(char) }
      now = await leave(f)
      if (now.gone || !broken(now, f)) continue
    }
    fills.clear()
    const view = await act.see(), field = session.handles.now(f.control, view) || f.control, called = act.label(field, view)
    const why = lost(now, f) ? `${called} lost its text when the cursor left it` : `the page changed what was filled in: ${called}`
    const say = field.kind === 'combo' ? `pick ${quoted(field.name)} "option"` : 'fill it the way this page wants it, or choose from what it offers'
    throw new Failed(`${why}, so this step was not done. Next: ${say}`)
  }
  if (how === 'click') fills.clear()
  if (how === 'enter' && again) await ask(last, 'grab')
  return again
}

// Does the page say one of these words beside a field now, where it did not before?
function newly(before, view, control, words) {
  const at = (v, c) => c && v.lines[c.line] ? [-1, 0, 1].map(i => v.lines[c.line + i]).filter(Boolean).map(l => norm(plain(l).replace(/="[^"]*"/g, ' '))).join(' | ') : ''
  const now = [...view.controls.values()].find(c => c.key === control.key) || [...view.controls.values()].find(c => c.kind === control.kind && c.name === control.name)
  const was = before.controls.get(control.key) || control
  return words.some(word => times(at(view, now), norm(word)) > times(at(before, was), norm(word)))
}

// A text with a value from $NAME in it, with the name in place of the value.
function nameOf(act, text) {
  let said = text
  for (const [name, value] of act.session.host.known) {
    const secret = value.trim()
    if (secret.length > 2 && (text.trim() === secret || (secret.length > 4 && said.includes(secret)))) said = said.replaceAll(secret, '$' + name)
  }
  return said === text ? null : said
}

// Put text in a field the quick way, look whether it stuck, and use real keys if it did not.
async function put(act, control, text) {
  const { tab } = act, ask = (name, ...args) => tab.ask(control.frame, name, ...args), called = act.label(control)
  tab.touched = control.frame
  const said = nameOf(act, text)
  let field = await ask('grab', control.id, { said, text })
  if (field.off) await act.aim(control)
  if (field.gone) throw new Failed(`${called} went away before it could be filled`)
  if (field.file) quit(`${called} takes a file. Use: upload ${quoted(control.name)} path/to/file`)
  if (field.notField && control.kind === 'slider') return slide(act, control, text)
  if (field.notField) quit(`${called} is not a field. ${control.kind === 'check' || control.kind === 'radio' ? `Use: check ${quoted(control.name)}` : 'Use: click'}`)
  if (field.readOnly) {
    const [, month, day] = /^(\d{4}-\d\d)-(\d\d)$/.exec(text) || [], open = new Set([...act.view.controls.values()].map(c => c.name).filter(n => /^\d\d?$/.test(n))).size > 27
    quit(`${called} cannot be typed into. ${day && open ? `Its calendar is open. Next: go to ${month} there, then click ${+day}` : `The page fills it another way. Next: click @${act.number(control, act.view)}`}`)
  }
  act.go()
  if (field.direct) {
    const got = await ask('direct', field.id, text)
    if (got !== text && !(field.type === 'range' && +got === +text)) quit(`this ${field.type} field does not take ${quoted(text)}${EXAMPLE[field.type] ? `. Write it like ${EXAMPLE[field.type]}` : ` (it became ${quoted(got)})`}`)
    return
  }
  if (!field.ok) {
    await act.click(control)
    field = await ask('grab', control.id)
    if (!field.ok) quit(`${called} does not take the cursor`)
  }
  const fills = act.place.fills ??= new Map(), before = act.view, { was } = field
  if (await settled(act, control, 'fill')) await ask('grab', control.id)
  fills.delete(control.key)
  const note = keys => { if (text && field.plain) fills.set(control.key, { control, id: field.id, text, was, keys, view: before }) }
  if (field.drawn) return pour(act, control, field.id, text)
  if (field.small && [...text].length > 1) {
    const row = await ask('cells', field.id, [...text].length)
    if (row.length) return spell(act, control, text, row, said, () => note(true))
  }
  const kept = async () => {
    // A field that searches by itself may take us to its results. In another document the same number means another field.
    const now = await ask('now', field.id).catch(error => { if (tab.alive(control)) throw error })
    if (!tab.alive(control)) return true
    if (!now.gone) return now.password ? now.length === text.length : sameText(now.value, text) || inUnit(now.value, text, control.value)
    const view = await act.see(), drawn = act.session.handles.now(control, view)
    if (!drawn && !act.flags.expect) throw new Failed(`${called} went away while it was being filled`)
    return !drawn || ['***', said].includes(drawn.value) || sameText(drawn.value, text)
  }
  await (text ? tab.insert(text) : tab.press('Backspace'))
  if (await kept() && (await act.pause(20), await kept())) {
    note(false)
    return field.live && pondered(tab)
  }
  await ask('grab', control.id)
  await tab.press('Backspace')
  for (const char of text) {
    act.go()
    if (!tab.alive(control)) throw new Failed(`the page left while ${called} was being filled`)
    await tab.type(char)
  }
  await act.pause(30)
  if (await kept()) return note(true)
  // A code in single boxes: the cursor went on from box to box.
  const { view } = act, all = [...(await act.see()).controls.values()].filter(c => c.kind === 'text'), at = all.findIndex(c => c.key === control.key)
  const first = said && (await ask('now', field.id)).value, boxes = at < 0 ? [] : all.slice(at, at + [...text].length)
  if (said) for (const c of boxes) if (text.includes(c.value)) await tab.ask(c.frame, 'hide', c.id, { said, text: '' })
  if (boxes.length > 1 && [...text].every((char, i) => (!i && first ? first : boxes[i]?.value) === char)) return ` and the ${text.length - 1} boxes after it`
  // Any other field that the cursor went on to gets back what it had.
  for (const c of all) {
    const was = view.controls.get(c.key)?.value
    if (c.key === control.key || !c.value || c.value === was || !text.includes(c.value) || !(await tab.ask(c.frame, 'grab', c.id)).ok) continue
    await (was ? tab.insert(was) : tab.press('Backspace'))
  }
  const now = await ask('now', field.id)
  quit(now.password ? `${called} kept ${now.length} of ${text.length} characters` : `${act.label(control, await act.see())} did not keep the text. It holds what you see here`)
}

// A drawn code editor: only its own keys select all of it, and it closes brackets and indents what is typed line by line.
async function pour(act, control, id, text) {
  const { tab } = act, ask = (name, ...args) => tab.ask(control.frame, name, ...args), called = act.label(control)
  const squeeze = text => text.replace(/[\s\u00b7]+/g, ''), lines = text.split('\n').map(squeeze).filter(Boolean)
  let now
  const until = async test => {
    for (const start = Date.now(); ; await act.pause(30)) {
      now = await ask('sheet', id)
      if (now.gone) throw new Failed(`${called} went away while it was being filled`)
      if (test()) return true
      if (Date.now() - start > 700) return false
    }
  }
  const holds = () => `It holds: ${quoted(cut(oneLine(now.value.trim() || now.text), 200))}`
  await tab.press('mod+a')
  await tab.press('Backspace')
  // The numbers of the lines stay.
  if (!await until(() => !/\D/.test(squeeze(now.text)))) quit(`${called} could not be emptied, so nothing was typed. ${holds()}`)
  if (!lines.length) return
  act.go()
  if (!await ask('paste', id, text)) await tab.insert(text)
  // Of a long text only the part in sight is drawn.
  const drawn = () => { const shown = squeeze(now.text), has = line => shown.includes(line); return lines.every(has) || (lines.length > 5 && (lines.slice(-3).every(has) || lines.slice(0, 3).every(has))) }
  if (!await until(() => drawn() && !(now.value.length > text.length && squeeze(now.value).length > squeeze(text).length))) quit(`${called} did not keep the text. ${holds()}`)
  if (!sameText(now.value, text)) return ` with ${many(text.split('\n').length, 'line')} of text`
}

// One box per character of a code. The page moves the cursor on by itself, or leaves that to the reader.
async function spell(act, control, text, row, said, note) {
  const { tab } = act, chars = [...text], start = row.findIndex(c => c.first), called = act.label(control), { id } = row[start]
  const ask = (name, ...args) => tab.ask(control.frame, name, ...args), read = async () => { row = await ask('cells', id, chars.length).catch(error => { if (tab.dialog) throw error; return [] }) }
  const until = async (test, ms) => { for (const from = Date.now(); await read(), row.length && !test() && Date.now() - from < ms;) await act.pause(15) }
  const at = () => row.findIndex(c => c.here) - start, whole = () => sameText(row[start]?.value, text)
  const right = () => !row.length || chars.every((char, i) => row[start + i]?.value.toLowerCase() === char.toLowerCase())
  // The second time each box is filled by itself.
  for (let single of [false, true]) {
    for (const [i, char] of chars.entries()) {
      act.go()
      if (i) {
        await until(() => single || at() !== i - 1, 80)
        if (!row.length) throw new Failed(`${called} went away while it was being filled`)
        if (!single && at() === i - 1) {
          // A narrow field that takes all of the text.
          if (i === 1 && !row[start].one) { await tab.type(chars.slice(1).join('')); break }
          single = true
        }
      }
      const cell = row[start + i]
      if (cell && (at() !== i || cell.value)) await ask('grab', cell.id)
      await tab.type(char)
    }
    await until(() => right() || whole(), 300)
    if (right()) {
      const more = row.slice(start + chars.length).filter(c => c.value).length
      return ` and the ${chars.length > 2 ? `${chars.length - 1} boxes` : 'box'} after it${more ? `. The next ${more > 1 ? `${more} still hold` : 'one still holds'} something` : ''}`
    }
    if (whole()) return note()
    // A page that empties them has refused the code, and may count how often.
    if (!row.some(c => c.value)) throw new Failed(`the page emptied ${called} and the boxes after it when ${quoted(text)} was typed`)
  }
  const all = row.slice(start, start + chars.length), full = all.filter(c => c.value).length
  quit(`${called} and the boxes after it did not take ${quoted(text)}. ${said || all[0].password ? `${full} of the ${chars.length} hold something` : `They hold: ${all.map(c => c.value || 'nothing').join(', ')}`}. Next: look, then fill each box by itself`)
}

const EXAMPLE = { date: '2026-12-31', time: '18:30', month: '2026-12', week: '2026-W52', color: '#ff8800', 'datetime-local': '2026-12-31T18:30' }

// Many search boxes ask only when the typing has stopped for a moment.
async function pondered(tab) {
  for (const start = Date.now(); Date.now() - start < 500 && !(tab.requests.at(-1)?.at >= start);) await sleep(20)
}

// "12 pax" holds the 12, when the page wrote its unit there before too, or into an empty field.
const UNIT = /^([^\d.,+\u2212-]*)([+\u2212-]?[\d.,][\d.,\s]*?)(\s*[^\d.,+\u2212-]*)$/
function inUnit(got, text, was) {
  const now = UNIT.exec(got), old = UNIT.exec(was)
  return !!now && /^[+-]?[\d.,]+$/.test(text) && sameText(now[2], text) && (!was || (old?.[1] === now[1] && old[3] === now[3]))
}

// A slider that the page made itself takes keys only.
async function slide(act, control, text) {
  const { tab } = act, called = act.label(control), goal = +text.replace(/[%\s]/g, '').replace(',', '.'), there = () => Math.abs(at - goal) < 1e-6
  const state = async () => (await tab.js('el => ["now", "min", "max"].map(n => el.getAttribute("aria-value" + n) || "").join(" ")', control)).value.split(' ').map(n => n ? +n : NaN)
  let [at, min, max] = await state(), step = 0, leap, jumped, turned
  if (Number.isNaN(at)) quit(`${called} does not say its number. Next: click it, then press ArrowRight or ArrowLeft`)
  if (!/\d/.test(text) || Number.isNaN(goal)) quit(`${called} takes a number`)
  if (goal < min || goal > max) quit(`${called} goes from ${min} to ${max}`)
  await tab.js('el => { el.scrollIntoView({ block: "nearest", behavior: "instant" }); el.focus({ preventScroll: true }) }', control)
  const keys = ['ArrowLeft', 'ArrowRight'], press = async key => {
    const was = at
    act.go()
    await tab.press(key)
    for (let i = 0; i < 20; i++) {
      [at] = await state()
      if (at !== was) break
      await act.pause(15)
    }
    return at - was
  }
  for (let n = 0; n < 400 && !there(); n++) {
    const up = goal > at, far = Math.abs(goal - at)
    if (step && far > 12 * step) {
      if (!jumped && Math.abs((up ? max : min) - goal) < far / 2) { jumped = true; await press(up ? 'End' : 'Home'); continue }
      if (leap === undefined || (leap && leap <= far)) { leap = Math.abs(await press(up ? 'PageUp' : 'PageDown')); continue }
    }
    const went = await press(keys[+up])
    if (!went) break
    step = Math.abs(went)
    if (went > 0 === up) { if (goal > at !== up) break } else if (turned) break
    // Where text runs from right to left, so do the arrows.
    else { turned = true; keys.reverse() }
  }
  if (!there()) quit(`${went(act, control, { value: String(at) })} does not stop at ${goal}`)
}

async function choose(act, control, option) {
  await settled(act, control)
  const { tab, view: { url } } = act, called = quoted(control.name)
  let got
  const now = view => act.session.handles.now(control, view), other = field => field.value !== cut(got.value, 120)
  await act.act(view => {
    const field = now(view)
    return field ? `picked ${other(field) ? `${quoted(got.value)} in ` : ''}${act.label(control, view)}` : `picked ${went(act, control, got)}`
  }, async () => {
    tab.touched = control.frame
    got = await tab.ask(control.frame, 'choose', control.id, option)
    if (got.gone) throw new Failed(`${called} went away before it could be used`)
    if (got.off) await act.aim(control)
    if (got.off) quit(`${quoted(option)} cannot be chosen, it is disabled`)
    if (got.several) quit(`${called} has several options like ${quoted(option)}: ${got.several.map(o => quoted(o)).join(', ')}`)
    if (got.none) quit(`${called} has no option ${quoted(option)}. It has: ${cut(got.none.map(oneLine).join(', '), 600)}`)
  }, { silent: true, told: control, check: view => {
    // On the page that it leads to, a menu of places may say "Go to" again.
    const field = now(view), stayed = act.tab?.alive(control) || view.url === url
    return field && other(field) && stayed && `${quoted(option)} was chosen, but the page took something else: ${act.label(control, view)}`
  } })
}

// A thing that went away with its page, or by itself, with what was `set` in it. The view from before knows only what was in it then.
const went = (act, control, set) => act.label({ ...control, ...set }, { lines: [], controls: new Map() })

// A dropdown made by the page: open it, type to filter if it lets us, click the option.
async function chooseDrawn(act, control, option) {
  await settled(act, control)
  const { tab } = act, known = new Set(act.view.controls.keys())
  const isNew = c => c.key !== control.key && (!known.has(c.key) || c.kind === 'item' || c.item)
  const offered = view => ({ ...view, modal: false, controls: new Map([...view.controls].filter(([, c]) => isNew(c) && !/^(text|combo)$/.test(c.kind))) })
  const within = async ms => {
    for (const start = Date.now(); ;) {
      const view = await act.see(), all = offered(view), found = find(all, option, { most: 1.5 })
      if (found.control || Date.now() - start > ms) return { view, all, found }
      await act.pause(60)
    }
  }
  const before = act.view, close = () => INPUT.includes(control.kind) ? tab.ask(control.frame, 'leave', control.id) : tab.press('Escape')
  let { all, found, view } = await within(0)
  if (!found.control) {
    await act.click(control)
    await tab.settle(Date.now())
    ;({ all, found, view } = await within(300))
    // Options that nothing marks as such are still the text that came with the click.
    if (!found.control && !shows(before, option)) found.control = await act.plainText(option, view)
  }
  if (!found.control) {
    const search = control.kind === 'text' || control.kind === 'combo' ? control : null
    const into = [...view.controls.values()].find(c => !known.has(c.key) && /^(text|combo)$/.test(c.kind)) || search
    if (into && (await tab.ask(into.frame, 'grab', into.id)).ok) {
      await tab.insert(option)
      ;({ all, found, view } = await within(2000))
      if (!found.control && (await tab.ask(into.frame, 'grab', into.id)).ok) await tab.press('Backspace')
    }
  }
  // Some lists draw only the options in sight.
  const offer = new Map(), leaf = first => { const some = [...all.controls.values()]; return some.length && tab.ask(some[0].frame, 'leaf', some.map(c => c.id), first) }
  const note = () => { for (const c of all.controls.values()) if (c.name && c.name !== 'no name') offer.set(c.name, c) }
  note()
  let unseen = false
  if (!found.control && !found.several) for (let first = true, idle = 0, n = 0; ; first = false) {
    const next = await leaf(first), { size } = offer, names = () => [...all.controls.values()].map(c => c.name).join('\n'), was = names()
    if (next.wheel) {
      unseen = !next.end
      if ((next.end && !first) || idle > 1 || ++n > 100) break
      await wheel(tab, [...all.controls.values()], first ? -1e5 : next.wheel)
      // The list moves some moments later.
      for (const start = Date.now(); names() === was && Date.now() - start < (first ? 150 : 500);) {
        await act.pause(40)
        ;({ all, found, view } = await within(0))
      }
    } else if (!next && !first) break
    else ({ all, found, view } = await within(0))
    note()
    idle = first || offer.size > size ? 0 : idle + 1
    if (found.control || found.several) break
  }
  const called = quoted(control.name)
  if (!found.control) {
    const lines = found.several && act.lines(found.several, view, 12), names = [...offer.keys()].map(oneLine).join(', ')
    await tab.press('Escape')
    quit(lines ? `${called} has several options like ${quoted(option)}:` : names ? unseen ? `${quoted(option)} is not among the options in sight of ${called}, and there may be more. In sight: ${cut(names, 600)}`
      : `${called} has no option ${quoted(option)}. It has: ${cut(names, 600)}`
      : `${called} offers nothing for ${quoted(option)}. Next: click @${act.number(control, view)}`, { lines: lines || [] })
  }
  if (found.control.kind !== 'plain') act.number(found.control, view)
  act.view = before
  // It is picked when the field says so, or says something else now, or when the option stands beside it, as
  // a chip does. A menu like "Export" says nothing.
  const { name: taken, option: real } = found.control, shown = c => [c.value || '', c.name]
  const now = view => act.session.handles.now(control, view), says = c => c && shown(c).some(t => [taken, option].some(o => norm(t).includes(norm(o))))
  const same = field => shown(field).join() === shown(control).join(), words = [...new Set([taken, option].map(norm))]
  const own = view.lines[found.control.line], open = view, picker = real || INPUT.includes(control.kind)
  const beside = view => besides(view, now(view), l => l.keys.includes(found.control.key) || (own && plain(l) === plain(own) && open.lines.some(o => plain(o) === plain(l)) && !before.lines.some(o => plain(o) === plain(l))), words)
  const had = beside(before), took = view => says(now(view)) || beside(view) > had
  // Choosing it once more would take it away again in a list that allows several.
  if (picker && /\(current\)|\[x\]/.test(own && plain(own)) && (had || says(control))) {
    await close()
    return finish(act, `${quoted(taken)} was picked already in ${act.label(control, view)}`)
  }
  await act.act(view => {
    const field = now(view)
    if (says(field)) return `picked ${act.label(field, view)}`
    return `${!field || !same(field) || took(view) ? 'picked' : 'clicked'} ${quoted(taken)} in ${act.label(control, view)}`
  }, async () => {
    await act.click(found.control)
    if (!picker) return
    for (const start = Date.now(); !tab.dialog && Date.now() - start < 700; await act.pause(50)) {
      const view = await act.see()
      if (!now(view)) return
      if (!took(view) && same(now(view))) continue
      // A list for several stays open, and may lie over what comes next.
      if (view.controls.has(found.control.key) && INPUT.includes(control.kind)) await close()
      return
    }
  }, { told: control, silent: true, check: view => {
    const field = now(view)
    return picker && field && same(field) && !took(view) && compare(snapshot(before), snapshot(view)).same && `the option ${quoted(taken)} was clicked, but ${act.label(field, view)} still shows what it did before`
  } })
}

// How often one of these texts stands by itself on the line of this field or on the next ones, options left out.
function besides(view, field, isOption, words) {
  const near = field ? [-1, 0, 1].map(i => view.lines[field.line + i]).filter(l => l && !isOption(l)) : []
  return near.flatMap(l => plain(l).split(/ \| |[[\]]/)).filter(part => words.includes(norm(part.trim()))).length
}

// Turns the wheel over one of these options that lies free, from the middle on: those at the edges are cut off.
async function wheel(tab, options, deltaY) {
  const middle = options.length >> 1
  for (const option of [...options.slice(middle), ...options.slice(0, middle).reverse()].slice(0, 6)) {
    const spot = await tab.aim(option, true)
    if (spot.x === undefined) continue
    await tab.move(spot.own || spot)
    return tab.mouse('mouseWheel', spot.own || spot, { deltaX: 0, deltaY })
  }
}

async function tick(act, control, wanted) {
  control ??= await act.locate(act.words, { kinds: ['check', 'radio'] })
  const { tab } = act, { verb } = act.step
  if (!/^(check|radio)$/.test(control.kind)) quit(`${act.label(control)} is not a box to tick. Use: click`)
  if (verb !== 'pick') act.play(verb, name(act, act.words))
  if (control.on === wanted) return finish(act, `${act.label(control)} was ${wanted ? 'ticked' : 'empty'} already`)
  if (!wanted && control.kind === 'radio') quit('a radio button is emptied by choosing another one. Use: check X')
  await settled(act, control)
  const { url } = act.view, did = wanted ? 'ticked' : 'unticked'
  // An element that shows another thing now is not the box that was ticked.
  const now = view => { const box = act.session.handles.now(control, view); return box && (box.on === wanted || box.name === control.name) ? box : null }
  await act.act(view => {
    const box = now(view)
    return box ? `${box.on === wanted ? did : 'clicked'} ${act.label(control, view)}` : `${did} ${went(act, control, { on: wanted })}`
  }, async () => {
    await act.click(control)
    for (let i = 0, half = control.on === 'mixed'; i < 20 && !tab.dialog; i++) {
      const now = await tab.ask(control.frame, 'now', control.id).catch(() => ({ gone: true }))
      if (now.gone || now.on === wanted) return
      await act.pause(50)
      // A half-ticked box may go the other way first.
      if (half && i > 1 && now.on === !wanted) { half = false; i = 0; await act.click(control) }
    }
    if (!tab.dialog) throw new Failed(`${act.label(control)} was clicked, but it did not change`)
  }, { silent: true, told: control, check: view => {
    const box = now(view)
    return box && box.on !== wanted && (act.tab?.alive(control) || view.url === url) && `${act.label(control, view)} was ${did}, but the page took it back`
  } })
}

// The script of a page that hangs would keep us from ever leaving it.
async function wake(tab) {
  const hangs = await tab.send('Runtime.evaluate', { expression: '1' }, 1000).then(() => false, error => error.timeout)
  if (hangs) await tab.send('Runtime.terminateExecution', {}, 3000).catch(() => {})
}

async function travel(act, by) {
  const tab = act.need(), since = Date.now()
  if (tab.dialog) quit(act.question())
  const { currentIndex, entries } = await tab.send('Page.getNavigationHistory')
  const entry = entries[currentIndex + by]
  if (!entry || (by < 0 && entry.url === 'about:blank')) quit(by < 0 ? 'this is the first page of the tab, there is nothing to go back to' : 'there is no later page to go to')
  await tab.send('Page.navigateToHistoryEntry', { entryId: entry.id })
  await tab.settle(since, 10000)
  act.play(by < 0 ? 'back' : 'forward')
  await arrive(act, by < 0 ? 'back at ' : 'forward to ')
}

// A page has just been loaded: show it, or say in one line that it is there.
async function arrive(act, did, note) {
  const { place, tab, flags } = act, { expect, find: want } = flags, news = await act.events(place)
  if (tab.dialog) { act.say(did + shortAddress(tab.url)); few(news).forEach(act.say); return act.say(act.question()) }
  const until = Date.now() + (flags.timeout ?? 10) * 1000
  let view, found
  for (;;) {
    view = await act.seeReady()
    found = expect && shows(view, expect)
    if (!expect || found || Date.now() > until) break
    await act.pause(150)
  }
  if (news.length && view.url === 'about:blank') return act.tell(news)
  act.say((act.last && !want ? '' : did) + act.named(view) + (found ? `, found ${quoted(expect)}` : ''))
  if (note) act.say(note)
  act.tell(news)
  act.troubles(false, true).forEach(act.say)
  const wall = act.wall(view)
  if (wall) act.say(wall)
  act.pass(view, true)
  place.shown = false
  if (expect && !found) throw new Failed(`${quoted(expect)} did not come in ${flags.timeout ?? 10} s`, { code: 3 })
  if (want) return part(act, view, want)
  if (!act.last) return
  act.page(view, { max: 4000, full: flags.full })
  place.shown = true
}

async function part(act, view, want) {
  const at = HANDLE.test(want) ? (await act.locate([{ t: want }])).line : undefined
  const { text, left, short, found } = page(act.view ?? view, act.number, { max: act.flags.max ?? 4000, words: want, at, full: act.flags.full })
  if (!found) {
    const on = await act.unloaded(), alike = on || SELECTOR.test(want) ? [] : act.closest(want)
    quit(`nothing on the page has ${quoted(want)}${on || (alike.length ? '. Closest:' : SELECTOR.test(want) ? ', which looks like a selector. Use words of the page' : '. Next: look')}`, { lines: alike })
  }
  text.forEach(act.say)
  if (left) act.say(`... ${many(left, 'more line')}: use a larger --max`)
  else if (short) act.say(`whole lines: read ${quote(want)}`)
}

async function finish(act, line) {
  if (!act.tab || act.tab.dialog) { act.say(line); return act.tab && act.say(act.question()) }
  const view = await act.see(), news = await act.events(act.place)
  act.say(line)
  act.tell(news)
  if (act.last) act.show(view)
  else act.pass(view)
}

function tail(act, rows) {
  const max = act.flags.max ?? 4000
  let used = 0, from = rows.length
  while (from > 0 && used + rows[from - 1].length < max) used += rows[--from].length + 2
  if (from) act.say(`... ${many(from, 'earlier line')}: use a larger --max`)
  for (const row of rows.slice(from)) act.say(indented(cut(row, 1000)))
}

function nextShot() {
  const dir = inside(HOME, 'shots')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const old = readdirSync(dir).flatMap(f => /^(\d+)\.png$/.exec(f)?.[1] ?? []).map(Number).sort((a, b) => a - b)
  for (const n of old.slice(0, -50)) rmSync(inside(dir, n + '.png'), { force: true })
  return inside(dir, (old.at(-1) ?? 0) + 1 + '.png')
}

function unreachable(error, url) {
  const where = shortAddress(url), host = (() => { try { return new URL(url).host } catch { return where } })()
  if (/NAME_NOT_RESOLVED/.test(error)) return `there is no site ${host}. Check the address, or the network`
  if (/CONNECTION_REFUSED/.test(error)) return `nothing is listening at ${host}. Is the server running?`
  if (/INTERNET_DISCONNECTED/.test(error)) return 'this machine is offline'
  if (/CERT/.test(error)) return `the certificate of ${host} is not valid (${error}), so this may not be the real site`
  if (/SSL/.test(error)) return `${host} does not speak https (${error}). To go on without encryption: open http://${host}`
  if (/FILE_NOT_FOUND/.test(error)) return `there is no file ${where}`
  if (/BLOCKED_BY_CLIENT/.test(error)) return `${where} leads to a site that is not on the list of allowed sites (AGENT_BROWSER_ALLOW)`
  if (/^no answer/.test(error)) return `${where} did not open: ${error}. Next: open ${where} --timeout 90`
  return `${where} did not open: ${error}`
}
