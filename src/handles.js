// @12 belongs to one thing for good. But a page may draw that thing anew, or write the next row of a
// list into the same boxes. So a number also knows the words around its thing: it goes where they
// went, or it means nothing any more. It is never handed on to something else.
import { INPUT, norm } from './match.js'

const MENU = new Set(['nav', 'header', 'footer', 'aside'])

// Numbers live as long as the address stays the same. Only the menus of a site go on to its next page.
function homeOf(url, region) {
  try {
    const u = new URL(url)
    return MENU.has(region) ? u.origin : u.origin + u.pathname + u.search + (/^#[/!]/.test(u.hash) ? u.hash : '')
  } catch { return url }
}

// ------------------------------------------------------------------ words
const AGO = /(?:\d+|an?) ?(?:s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|d|days?|w|wks?|weeks?|mos?|months?|y|yrs?|years?) ago|just now/gi
const PASSING = /^(?:(?:all )?changes |last |draft )?(?:saving|saved|loading|loaded|uploading|uploaded|updating|updated|syncing|synced|sending|sent|checking|processing|refreshing|connecting|connected|online|offline)(?: at)?[\s.:…!✓]*$/i
const DAY = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)'
const DAY_BEFORE = new RegExp(`(?:^|[^\\p{L}])${DAY}[.,]? $`, 'iu'), DAY_AFTER = new RegExp(`^(?:\\.|st|nd|rd|th)? ${DAY}(?!\\p{L})`, 'iu')
const DATE = /^(?:\d{4}-\d\d?-\d\d?|\d\d?([./-])\d\d?\1(?:\d{4}|\d\d))$/, TIME = /^\d\d?:\d\d(?:-\d\d?:\d\d)?$/

// Without what comes and goes by itself. The number in "photo (1).jpg" does not.
const lasting = text => {
  const left = text.replace(/\(\d+\)(?!\.\w)/g, ' ').replace(AGO, ' ').replace(/\s+/g, ' ').trim()
  return PASSING.test(left) ? '' : left
}

// Counts and prices change. The number of an order and a date do not. In a row neither does a time,
// and in a title neither does "Room 12". Behind some words, and as "LH 123", a number is a name anywhere. In what a
// row says first even a measure is one: "USB cable 1 m".
const CALLED = /(?:^|\P{L})(?:account|acct|order|invoice|ticket|room|table|flight|gate|seat|booking|reservation|case|customer|client|patient|bus|train|platform|track|box|bay|locker|desk|unit|apartment|apt|channel|camera|port|server|line item|konto|zimmer|tisch|flug|platz|gleis|rechnung|bestellung|auftrag)(?: (?:no|nr|number|id))?[.:]? $/iu
const COUNTED = /^(?:[.,]\d| ?[\p{Sc}%]| ?(?:[xh×]|of|\/|left|more|new|items?|people|persons?|guests?|pieces?|pcs|seats?|tickets?|orders?|min(?:ute)?s?|hours?|days?|nights?|s|sec|fps|ms|[kmgt]b)(?!\p{L}))/iu
const FLIGHT = /(?:^|[^\p{L}])(?!HP|MP|XP|LV|UV|AM|PM)\p{Lu}{2} $/u, MEASURE = /^ ?(?:mm|cm|m|kg|g|ml|l|GB|TB)(?!\p{L})/u
// "101-99" may be the score of a game.
const isPair = n => /^\d+-\d+$/.test(n) && /\d{3}/.test(n) && Math.abs(n.split('-')[0] - n.split('-')[1]) > 99
const shape = (text, where) => lasting(text).replace(/\d(?:[\d.,:/-]*\d)?/g, (n, at, all) => {
  const left = all.slice(0, at), right = all.slice(at + n.length), counted = /^ ?[\p{L}\p{Sc}%]/u.test(right) || /\p{Sc} ?$/u.test(left)
  if (/(?:^|\P{L})[x×]$/iu.test(left)) return '0'
  if (/(?:#|\p{L}[-_/]?)$/u.test(left) || DATE.test(n) || DAY_BEFORE.test(left) || DAY_AFTER.test(right)) return n
  if ((CALLED.test(left) && !COUNTED.test(right)) || (!counted && (isPair(n) || (/^\d{1,4}$/.test(n) && FLIGHT.test(left)))) || (where === 'first' && /\p{L} $/u.test(left) && !/\Wof $/i.test(left) && MEASURE.test(right))) return n
  return !counted && (/^\d{4,}$/.test(n) || (where === 'title' && /\p{L} $/u.test(left))) || ((where === 'row' || where === 'first') && TIME.test(n)) ? n : '0'
})

// Most words are the same from view to view.
const known = new Map()
const kept = (id, work) => {
  if (!known.has(id)) { if (known.size > 40000) known.clear(); known.set(id, work()) }
  return known.get(id)
}
const steady = (text, where = 'text') => kept(`${where} ${text}`, () => norm(shape(text, where)))
const exact = text => kept(`= ${text}`, () => norm(lasting(text)))

// "Room 4, Late" says two things.
const parts = texts => texts.flatMap(text => text.split(/, | [·•|–—-] /))
// What a thing is at the moment, and not which one it is: "Paid", "3 left", "Delayed by 20 min".
const STATE = new Set(`open opened closed paid unpaid pending due overdue late delayed boarding boarded departed arrived landed active inactive online offline busy away idle running stopped paused
  starting stopping queued waiting scheduled failed failing done finished complete completed incomplete progress processing approved rejected accepted declined denied confirmed cancelled canceled refunded
  shipped delivered sent received returned read unread seen new draft published archived sold stock available unavailable reserved booked taken free full empty live ended expired verified unverified enabled disabled
  locked unlocked success successful error warning ok healthy unhealthy up down connected disconnected ready preparing cooking served saved saving loading updated merged blocked resolved unresolved
  assigned unassigned yes no none left remaining min mins minute minutes sec h hour hours day days item items ago now today`.split(/\s+/))
const LINKING = new Set(['in', 'out', 'on', 'of', 'by', 'time', 'not', 'just', 'partly', 'partially'])
const isState = unit => {
  const said = unit.match(/\p{L}+/gu) || []
  // A count is all noughts by now. "09:30" and "Table 4" are not.
  return !/[1-9]/.test(unit) && said.every(word => STATE.has(word) || LINKING.has(word)) && (said.some(word => STATE.has(word)) || !said.length || /\d/.test(unit))
}
const isTold = unit => /[\p{L}1-9]/u.test(unit)
const classOf = c => INPUT.has(c.kind) ? 'field' : c.kind
// The same sort of thing with the same name, as page.js sees it when it looks for rows.
const kinOf = c => `${classOf(c)} ${c.name.toLowerCase().replace(/\d+/g, '0')}`
const isBox = c => c.kind === 'button' || c.kind === 'tab'
// Has a name of its own. What a link or a clickable box says is part of the words around it.
const isDone = c => isBox(c) || c.on !== undefined || INPUT.has(c.kind)

// ------------------------------------------------------------------ what a view says
const pages = new WeakMap()

class Page {
  #texts = []; #raw = []; #words = new Map(); #places = new Map(); #heads; #units = new Map(); #around = new Map()
  // Of a whole list, by the kind of its rows.
  #pools = new Map(); #columns = new Map(); #cores = new Map(); #spoken = new Map(); #written = new Map()

  constructor(view) {
    this.view = view
    this.kin = Map.groupBy([...view.controls.values()].filter(c => c.line !== undefined), kinOf)
  }

  static of(view) {
    if (!pages.has(view)) pages.set(view, new Page(view))
    return pages.get(view)
  }

  // The words of a line, without its buttons and fields. What a link says is part of them.
  texts(i) {
    if (this.#texts[i]) return this.#texts[i]
    const { text, keys } = this.view.lines[i], [first, ...pieces] = text.replace(/\uE004\([^)]*\)/g, ' ').split(/[\uE000\uE002]\uE001/)
    let said = first.replace(/^#+ /, '')
    pieces.forEach((piece, n) => {
      const c = this.view.controls.get(keys[n])
      said += !c || !isDone(c) ? piece
        : ' | ' + piece.replace(isBox(c) ? /^\[[^\]]*\]/ : INPUT.has(c.kind) ? /^.*"( \{.*\})?/ : /^(\[.\]|\(.\))/, '')
    })
    return this.#texts[i] = said.split(' | ').map(part => part.replace(/[\uE000-\uE004]/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  }

  // The same in the form in which they are compared, each with the words it stands for.
  words(i, where = this.rank(i) ? 'title' : 'text') {
    const id = `${i} ${where}`
    if (!this.#words.has(id)) this.#words.set(id, new Map(this.texts(i).map(text => [steady(text, where), text]).filter(([unit]) => isTold(unit))))
    return this.#words.get(id)
  }

  // The same as it is written, with all numbers.
  raw(i) { return this.#raw[i] ??= this.texts(i).map(exact).filter(isTold) }

  // The lines of this region that say it.
  place(region, unit, how = 'words') {
    if (!this.#places.has(how)) {
      const all = new Map()
      this.view.lines.forEach((line, i) => { for (const unit of new Set(how === 'raw' ? this.raw(i) : this.words(i).keys())) { const id = `${line.region} ${unit}`; all.has(id) ? all.get(id).push(i) : all.set(id, [i]) } })
      this.#places.set(how, all)
    }
    return this.#places.get(how).get(`${region} ${unit}`) || []
  }

  rank(i) { return /^(#+) /.exec(this.view.lines[i].text)?.[1].length || 0 }

  // The titles that a line stands under, the nearest one first.
  * titles(i) {
    if (!this.#heads) {
      const last = new Map(), above = [], up = []
      this.view.lines.forEach(({ region }, i) => {
        let title = above[i] = last.get(region)
        if (!this.rank(i)) return
        while (title !== undefined && this.rank(title) >= this.rank(i)) title = up[title]
        up[i] = title
        last.set(region, i)
      })
      this.#heads = { above, up }
    }
    for (let title = this.#heads.above[i]; title !== undefined; title = this.#heads.up[title]) yield title
  }

  // A thing that stands alone in a row of others goes by the row of its mate.
  mate(c) { return this.view.controls.get(c.mate) || c }
  mates(c) { const mate = this.mate(c); return this.kin.get(kinOf(mate)) || [mate] }

  // All that its row says, from the top.
  says(c) { return parts([...c.near || [], ...c.row ? c.row[0] : this.texts(c.line)]) }

  // The same as it is written.
  written(of) {
    const { key } = this.mate(of)
    if (!this.#written.has(key)) this.#written.set(key, this.says(this.mate(of)).map(norm).join('\n'))
    return this.#written.get(key)
  }

  // "Room 4 | Late" is Room 4, and not the late one. So numbers count in what stands first and behind a
  // word, when most rows have another one there. In "4 left" and "4.50 €" they do not.
  numbered(c) {
    const kin = kinOf(c), all = new Map(), in_ = o => new Map(this.says(o).filter((text, i) => (!i || /\p{L} \d+$/u.test(text)) && steady(text, 'row') !== exact(text)).map(text => [exact(text), steady(text, 'row')]))
    if (!this.#columns.has(kin)) {
      for (const o of this.mates(c)) for (const [text, column] of in_(o)) all.set(column, [...all.get(column) || [], text])
      this.#columns.set(kin, all)
    }
    const columns = this.#columns.get(kin)
    return [...in_(c)].filter(([, column]) => { const all = columns.get(column) || []; return all.length > 1 && new Set(all).size * 2 > all.length }).map(([text]) => text)
  }

  // What tells a row from the others, the best first: its words (0), the names in it (1), its numbers
  // and values (2), and what stands above it (3).
  units(of) {
    const c = this.mate(of)
    if (this.#units.has(c.key)) return this.#units.get(c.key)
    const beside = () => this.view.lines[c.line].keys.map(key => this.view.controls.get(key)).filter(o => o && isDone(o)).map(o => o.name)
    const units = new Map(), all = this.says(c), [, names, values] = c.row || [[], beside(), []]
    const put = (level, mark, texts, shape) => {
      for (const text of texts) { const unit = shape(text); if (isTold(unit) && !units.has(mark + unit)) units.set(mark + unit, level) }
    }
    const inRow = text => steady(text, 'row')
    put(0, '', all.slice(0, 1), text => steady(text, 'first'))
    put(0, '', all.slice(1), inRow)
    put(0, '=', this.numbered(c), exact)
    put(1, '[', names, inRow)
    put(2, '=', all, exact)
    put(2, '[=', names, exact)
    put(2, '"', values.filter(text => !INPUT.has(c.kind) || !text.endsWith(`=${c.value}`)), norm)
    put(3, '^', c.around ? [c.around] : [], exact)
    this.#units.set(c.key, units)
    return units
  }

  whole(c) { return [...this.units(c).keys()].sort().join('\n') }

  // The rows that say just this, whatever buttons are in them.
  saying(core_, c) {
    const kin = kinOf(this.mate(c))
    if (!this.#cores.has(kin)) this.#cores.set(kin, Map.groupBy(this.mates(c), o => core(this.units(o))))
    return this.#cores.get(kin).get(core_) || []
  }

  // How many of the rows say each of these.
  pool(c) {
    const kin = kinOf(this.mate(c))
    if (!this.#pools.has(kin)) {
      const pool = new Map()
      for (const o of this.mates(c)) for (const unit of this.units(o).keys()) pool.set(unit, (pool.get(unit) || 0) + 1)
      this.#pools.set(kin, pool)
    }
    return this.#pools.get(kin)
  }

  // What stands around a thing that is the only one of its kind.
  around(c) {
    if (this.#around.has(c.key)) return this.#around.get(c.key)
    const { lines } = this.view, { region } = lines[c.line], own = new Map(this.words(c.line)), only = i => this.raw(i).filter(text => this.place(region, text, 'raw').length === 1)
    own.delete(steady(c.name))
    const told = new Map(own), known = new Set(own.keys()), mine = this.raw(c.line).filter(text => text !== exact(c.name)), section = [...mine], over = [], under = []
    let title, below, near
    for (let i = c.line - 1, n = 0; i >= 0 && n < 40 && lines[i].region === region; i--) {
      const words = this.words(i)
      if (!this.raw(i).length) continue
      n++
      near ??= this.texts(i).join(' | ')
      if (!title && n <= 12) { section.push(...this.raw(i)); for (const [unit, text] of words) told.set(unit, text) }
      if (over.length < 12) over.push(...only(i))
      if (this.rank(i)) title ??= { unit: [...words.keys()].join(' '), text: this.texts(i).join(' | '), rank: this.rank(i) }
      for (const unit of words.keys()) known.add(unit)
    }
    for (const i of this.titles(c.line)) for (const [unit, text] of this.words(i)) { told.set(unit, text); known.add(unit) }
    for (let i = c.line + 1, n = 0; i < lines.length && n < 40 && under.length < 12 && lines[i].region === region; i++) {
      if (!this.raw(i).length) continue
      n++
      below ??= this.words(i)
      under.push(...only(i))
    }
    const around = { mine, own: only(c.line).filter(text => mine.includes(text)), section, over, under, title, near, below: below || new Map(), told, known }
    this.#around.set(c.key, around)
    return around
  }

  // The nearest words above it, with those on its line.
  nearest(c, count) {
    const { lines } = this.view, said = i => parts(this.texts(i)).map(exact).filter(isTold), all = said(c.line).filter(text => text !== exact(c.name))
    for (let i = c.line - 1; all.length < count && i >= 0 && lines[i].region === lines[c.line].region; i--) all.push(...said(i))
    return all
  }

  // The titles over a list. When only numbers tell its rows apart, the lines above it count too: "January 2027".
  over(c, level) {
    const all = this.mates(c), out = new Map(), split = text => exact(text).split(/[^\p{L}\p{N}]+/u), kin = kinOf(this.mate(c))
    if (!this.#spoken.has(kin)) this.#spoken.set(kin, new Set(all.flatMap(o => this.says(o)).flatMap(split)))
    const rows = this.#spoken.get(kin)
    // What the rows themselves say is no title of theirs.
    const add = words => { for (const [unit, text] of words) if (!split(text).every(word => rows.has(word))) out.set(unit, text) }
    for (const i of this.titles(c.line)) add(this.words(i, 'row'))
    if (level < 2) return out
    const first = Math.min(...all.map(o => o.line)), { region } = this.view.lines[first]
    for (let i = first, n = 0; i >= 0 && n < 6 && this.view.lines[i].region === region && !(i < first && this.rank(i)); i--) { add(this.words(i)); if (this.words(i).size) n++ }
    return out
  }
}

// `loose`: without the buttons in the row, unless there is a number in their name.
const levels = (units, level, loose) => [...units].filter(([unit, l]) => l <= level && !(loose && /^\[\D*$/.test(unit))).map(([unit]) => unit)
const same = (a, b) => a.length === b.length && a.every(unit => b.includes(unit))
// All that a row says, whatever buttons are in it at the moment.
const core = units => levels(units, 3, true).sort().join('\n')

// ------------------------------------------------------------------ what is remembered
function factsOf(c, view) {
  const page = Page.of(view), all = page.kin.get(kinOf(c)) || [c]
  const facts = { key: c.key, born: c.key, kind: c.kind, name: c.name, href: c.href, guessed: c.guessed, line: view.lines[c.line], row: undefined }
  return c.row && (all.length > 1 || !INPUT.has(c.kind)) ? { ...facts, row: rowFacts(c, page) } : { ...facts, ...page.around(c) }
}

const isName = unit => unit[0] === '['

function rowFacts(c, page) {
  const all = page.mates(c), mate = page.mate(c), units = page.units(c), others = all.filter(o => o !== mate).map(o => page.units(o)), nth = all.indexOf(mate), pool = page.pool(c)
  // One that has all the buttons of another row and more only has its tools out. They do not say which row it is.
  const names = units => [...units.keys()].filter(isName), its = names(units), loose = !others.length || others.some(o => { const all = names(o); return all.length < its.length && all.every(unit => units.has(unit)) })
  const upTo = (units, level) => levels(units, level, loose)
  const row = { units, whole: page.whole(c), mate: mate.key, nth, count: all.length, pool, loose, near: nearOf(mate) }
  const done = (level, more) => {
    const mine = upTo(units, level)
    return { ...row, level, mine, sole: mine.filter(unit => pool.get(unit) === 1), titles: page.over(mate, level), ...more }
  }
  // Each has something that the other does not have. Alone, nobody knows what the next one will look like.
  for (let level = others.length ? 0 : 3; level < 4; level++) {
    const mine = upTo(units, level)
    if (mine.length && others.every(o => mine.some(unit => !o.has(unit)) && upTo(o, level).some(unit => !units.has(unit)))) return done(level)
  }
  for (let level = 0; level < 4; level++) if (!others.some(o => same(upTo(units, level), upTo(o, level)))) return done(level, { exact: true })
  const same_ = all.filter(o => page.whole(o) === row.whole), twins = same_.map(o => o.key)
  return done(3, { twins, texts: same_.map(o => page.written(o)), nth: twins.indexOf(mate.key) })
}

const nearOf = mate => [...mate.near || [], mate.around].filter(Boolean).join(' | ')

// ------------------------------------------------------------------ is it still the same?
const named = c => steady(c.name)

// "Follow" may become "Following", but "Delete" is not "Delete all", and "14" is not "15".
function sameName(held, c) {
  if (classOf(c) !== classOf(held)) return false
  const was = named(held), is = named(c)
  return /\p{L}/u.test(held.name) || !held.name ? was === is || (!!was && is.startsWith(was) && /^\p{L}/u.test(is.slice(was.length))) : c.name === held.name
}

// Of two sets of words: one that went and one that came. Only both together make another thing.
function change(was, is, stays, known) {
  const gone = [...was].find(([unit]) => !stays(unit)), come = [...is].find(([unit]) => !known.has(unit))
  return gone && come && [gone[1], come[1]]
}

function rowFits({ row, born }, c, page) {
  const { level, mine, sole, units: known, twins, texts, exact, nth, loose } = row, units = page.units(c), mate = page.mate(c), all = page.mates(c)
  // The last one of a list may stand there with no row around it.
  if (!mate.row) { const words = [...known.keys()].filter(unit => unit[0] === '=').map(unit => unit.slice(1)); if (words.length && same(words, page.nearest(c, words.length))) return true }
  if (twins) {
    if (page.whole(c) !== row.whole) return false
    let alike = all.filter(o => page.whole(o) === row.whole), its = twins, at = nth
    // "Backup, 2 hours ago" and "Backup, 8 hours ago" are two, as long as nobody knows which one is "9 hours ago" now.
    if (texts.some(text => text !== texts[0])) {
      if (page.written(c) !== texts[nth] || (c.key !== born && alike.some(o => !texts.includes(page.written(o))))) return false
      alike = alike.filter(o => page.written(o) === texts[nth])
      its = twins.filter((_, i) => texts[i] === texts[nth])
      at = its.indexOf(row.mate)
      if (alike.length === 1 && its.length === 1) return true
    }
    // Of things that say the same, some went: only one that surely stayed is still meant.
    if (c.key === born) return mate.key === row.mate && (alike.length >= its.length || alike.some(o => o.key === its.at(-1)))
    return alike.length === its.length && alike[at] === mate && !its.some(key => page.view.controls.has(key))
  }
  const has = unit => units.has(unit), now = levels(units, level, loose)
  // All that it said stands in another row now.
  if (core(known) !== core(units) && page.saying(core(known), c).length) return false
  // Drawn anew, it has to say all of it again, with the same numbers.
  if (c.key !== born && !levels(known, 2, true).every(has)) return false
  if (exact) return same(mine, now)
  if (mine.every(has)) return true
  // "Room 4" is "Room 6" now.
  const number = unit => unit[0] === '=' && steady(unit.slice(1), 'row'), numbers = [...units.keys()].filter(unit => !known.has(unit)).map(number).filter(Boolean)
  if (mine.some(unit => !has(unit) && numbers.includes(number(unit)))) return false
  // What went and what came may only be a state, like "Paid" for "Open", or a button. Another name is another row.
  const passes = unit => /^\p{L}|^\d/u.test(unit) ? isState(unit) : /^\[[^=1-9][^1-9]*$/.test(unit)
  return sole.some(has) && firstOf(known).every(has) && [...mine.filter(unit => !has(unit)), ...now.filter(unit => !known.has(unit))].every(passes)
}

// What a row says first, if that is no state.
const firstOf = units => [...units.keys()].filter(unit => /^[^=["^]/.test(unit) && !isState(unit)).slice(0, 1)

const under = (held, c, page) => { const now = page.over(page.mate(c), held.row.level); return change(held.row.titles, now, unit => now.has(unit), held.row.titles) }

// Its own line, or all from its title down to it, still says the same.
const stays = (held, now) => same(held.section, now.section) || (held.own.length > 0 && now.own.length > 0 && same(held.mine, now.mine))

function moved(held, c, page) {
  const now = page.around(c), { region } = page.view.lines[c.line], at = text => { const all = page.place(region, text, 'raw'); return all.length === 1 ? all[0] : undefined }
  return !stays(held, now) && (held.own.some(text => at(text) !== undefined && at(text) !== c.line) || held.over.some(text => at(text) >= c.line) || held.under.some(text => at(text) <= c.line))
}

function above(held, c, page) {
  const { region } = page.view.lines[c.line], now = page.around(c), { title } = held
  if (stays(held, now)) return
  if (!held.section.length && !now.section.length) return change(held.below, now.below, unit => page.place(region, unit).length, held.below)
  return change(held.told, now.told, unit => now.told.has(unit) || page.place(region, unit).some(i => i <= c.line), held.known) ||
    // Its title went, and it stands under the one before now.
    (title && now.title && now.title.unit !== title.unit && now.title.rank >= title.rank && !page.view.lines.some((line, i) => i < c.line && line.region === region && [...page.words(i).keys()].join(' ') === title.unit) && held.known.has(now.title.unit) ? [title.text, now.title.text] : undefined)
}

function fits(held, c, view) {
  if (!sameName(held, c) && !(held.guessed && c.guessed && c.key === held.born)) return false
  if (held.href && held.href === c.href) return true
  const page = Page.of(view)
  if (held.row) return rowFits(held, c, page) && !under(held, c, page)
  if (INPUT.has(held.kind) && !held.guessed) return true
  // Drawn anew, it is the same when the same words stand around it.
  if (c.key !== held.born) return stays(held, page.around(c))
  return !moved(held, c, page) && !above(held, c, page)
}

// ------------------------------------------------------------------ the numbers
export class Handles {
  #next = 1
  #byKey = new Map()
  #all = new Map()

  #set(n, c, view) {
    Object.assign(this.#all.get(n), factsOf(c, view), { home: homeOf(view.url, c.region) })
    this.#byKey.set(c.key, n)
  }

  // Called for everything that is printed: from then on the number stands for what the agent has seen.
  number(c, view, tab) {
    let n = this.#byKey.get(c.key)
    if (!n || !fits(this.#all.get(n), c, view)) this.#all.set(n = this.#next++, { tab })
    this.#set(n, c, view)
    return c.n = n
  }

  get(n) { return this.#all.get(n) }

  // The thing with this number, if it is still the one that was printed.
  at(n, view) {
    const held = this.#all.get(n), c = held && view.controls.get(held.key)
    return c && fits(held, c, view) ? c : undefined
  }

  // The same element in a later view, whatever it says now, or its copy when the page has drawn it anew.
  now(c, view) { return this.at(c.n, view) || view.controls.get(c.key) }

  // What stood near it and what does now, when its own line does not say why it is another one.
  why(n, view) {
    const held = this.#all.get(n), c = view.controls.get(held.key), page = Page.of(view)
    if (held.row) return under(held, c, page) || [held.row.near, nearOf(page.mate(c))]
    return above(held, c, page) || [held.near, page.around(c).near]
  }

  // Finds the things again in a new view of the page.
  adopt(view, tab) {
    const homes = new Set([homeOf(view.url), homeOf(view.url, 'nav')])
    for (const [n, held] of this.#all) {
      if (held.tab !== tab) continue
      let c = view.controls.get(held.key)
      if (!c && !homes.has(held.home)) continue
      if (!c || !fits(held, c, view)) c = this.#heir(held, view)
      if (!c) continue
      held.key = c.key
      this.#byKey.set(c.key, n)
    }
  }

  #heir(held, view) {
    const page = Page.of(view), all = (page.kin.get(kinOf(held)) || []).filter(c => sameName(held, c)), links = held.href ? all.filter(c => c.href === held.href) : []
    // Links to one address all do the same, but the one at its old place is best.
    if (links.length) return (links.length > 1 && links.find(c => held.row ? rowFits(held, c, page) && !under(held, c, page) : stays(held, page.around(c)))) || links[0]
    const left = all.filter(c => fits(held, c, view))
    return left.length === 1 ? left[0] : undefined
  }

  // Its element, or else the only one of its name.
  #left(held, view) {
    const c = view.controls.get(held.key), all = Page.of(view).kin.get(kinOf(held))
    return c || (all?.length === 1 ? all[0] : undefined)
  }

  // The agent has been told all that is new, so what stands around a thing now is what it knows.
  told(view, tab) {
    for (const [n, held] of this.#all) {
      if (held.tab !== tab) continue
      const c = this.#left(held, view)
      if (!c || (this.#byKey.get(c.key) ?? n) !== n || !sameName(held, c)) continue
      const page = Page.of(view)
      if (held.row ? c.key === held.key && rowFits(held, c, page) : !moved(held, c, page)) this.#set(n, c, view)
    }
  }

  // What our own step did to a thing, to its row and around the others is no surprise.
  touched(used, before, view, tab) {
    const page = Page.of(view), then = Page.of(before), was = used && before.controls.get(used.key)
    for (const [n, held] of this.#all) {
      if (held.tab !== tab || this.at(n, view)) continue
      const old = before.controls.get(held.key) || before.controls.get(held.born)
      if (!old || !fits(held, old, before)) continue
      const mine = old === was
      if (!held.row) {
        const c = this.#left(held, view)
        if (c && (mine || (sameName(held, c) && !moved(held, c, page)))) this.#set(n, c, view)
        continue
      }
      const c = view.controls.get(old.key), { twins, units, whole, count, nth } = held.row
      if (twins && !mine && c && was && !view.controls.has(was.key) && page.whole(c) === whole) this.#set(n, c, view)
      if (!was || (old.line !== was.line && old.row !== was.row)) continue
      const all = page.kin.get(kinOf(old)) || [], now = c || (all.length === count ? all[nth] : undefined)
      if (!now || (!mine && !sameName(held, now))) continue
      // Words that stood in another row before are that row, not a new state of this one.
      const has = page.units(now), words = levels(units, 0), kept = words.filter(unit => has.has(unit))
      const shifted = then.mates(old).some(o => o !== then.mate(old) && same(levels(then.units(o), 2, true), levels(has, 2, true)))
      if (!shifted && kept.length * 2 >= words.length && firstOf(units).every(unit => has.has(unit))) this.#set(n, now, view)
    }
  }
}
