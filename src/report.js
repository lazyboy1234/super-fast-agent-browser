// What the agent reads. Page text is always indented or marked with + or -, so
// nothing a page says can pass for a line of ours.
import { norm } from './match.js'

const FOLDS = new Set(['nav', 'header', 'footer', 'aside'])
const REGIONS = new Set([...FOLDS, 'main', 'dialog', 'banner'])
const SMALL = 1500, LONG = 300

// Control characters, invisible ones, and those that turn text around.
export const clean = text => text.replace(/[\ue004\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\u{e0000}-\u{e007f}]/gu, '')
export const oneLine = text => clean(text).replace(/[\s\uE000-\uE011]+/g, ' ').trim()
export const plain = line => clean(line.text.replace(/[\uE000\uE001]/g, '')).trim()
// Without the words that are ours, like (open): they prove nothing about the page.
export const bare = line => plain({ text: line.text.replace(/\uE004\([^)]*\)/g, '') })
export const snapshot = view => view.lines.map(line => ({ text: plain(line), bare: bare(line), keys: line.keys }))
export const quoted = (text, max = 200) => `"${cut(oneLine(text), max).replace(/"/g, "'")}"`
export const cut = (text, max) => text.length > max ? text.slice(0, max).trimEnd() + '…' : text
export const many = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`

export function size(bytes) {
  if (bytes < 1000) return bytes + ' bytes'
  return bytes < 1e6 ? Math.round(bytes / 1000) + ' KB' : (bytes / 1e6).toFixed(1) + ' MB'
}

// ------------------------------------------------------------------ addresses
export const isLocal = host => /^(localhost|127\.[\d.]+|0\.0\.0\.0|\[::1\]|[\w-]+\.(localhost|local|test))(:\d+)?$/.test(host)

export function fullAddress(text) {
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(text) || /^(about|data|blob|chrome|view-source):/i.test(text)) return text
  const host = text.split(/[/?#]/)[0].toLowerCase()
  if (/\s/.test(host) || !/^(\[[\da-f:]+\]|[^\s:]+)(:\d+)?$/.test(host)) return null
  const local = isLocal(host) || /^\d+\.\d+\.\d+\.\d+/.test(host) || (/:\d+$/.test(host) && !host.endsWith(':443'))
  if (!local && !host.includes('.')) return null
  return (local ? 'http://' : 'https://') + text
}

export function shortAddress(url) {
  const bare = oneLine(url).replace(/^https?:\/\//, '')
  const short = fullAddress(bare) === oneLine(url) ? bare.replace(/^([^/?#]+)\/$/, '$1') : oneLine(url)
  return cut(short, 160)
}

export function title(view) {
  return shortAddress(view.url) + (oneLine(view.title || '') ? ' ' + quoted(view.title, 80) : '') + (view.status >= 400 ? ` (HTTP ${view.status})` : '')
}

// ------------------------------------------------------------------ lines
// `number` gives a control its handle, so only what is printed gets one. A line that is
// longer than `max` is cut, but never where it says the `words` that were asked for.
export function render(line, view, number, max = Infinity, words = '') {
  let text = clean(line.text).trim(), i = 0, before = '', more = ''
  if (text.length > max) {
    const marks = part => part.split('\uE000').length - 1, space = (from, least) => { const at = text.lastIndexOf(' ', from); return at < least ? from : at }
    const low = text.toLowerCase(), want = words.toLowerCase(), hit = [want, ...want.split(/\s+/)].map(w => low.indexOf(w)).find(at => at >= 0)
    const start = hit > max * 0.8 ? space(hit - max / 2, hit - max) + 1 : 0, end = start + max < text.length ? space(start + max, start + max / 2) : text.length
    const rest = text.slice(end), left = marks(rest)
    if (start) before = '… '
    if (rest) more = `… (+${many(rest.length, 'character')}${left ? `, ${left} to click` : ''})`
    i = marks(text.slice(0, start))
    text = text.slice(start, end).replace(/^\uE001|\uE000$/g, '')
  }
  // Twenty days of a calendar that nobody can click need no handles.
  text = text.replace(/@(?=\d)/g, '\\@').replace(OFF, (all, first, last) => `\uE001${all.split('\uE000').length - 1}\uE000[${first} ... ${last}](disabled)`)
  return before + text.replace(/\uE000\uE001|\uE001(\d+)\uE000/g, (_, skip) => { i += +skip || 0; return skip ? '' : '@' + number(view.controls.get(line.keys[i++]), view) }) + more
}
const OFF = /\uE000\uE001\[(\d[^\][]*)\]\(disabled\)(?:(?: \|)? \uE000\uE001\[\d[^\][]*\]\(disabled\))+(?: \|)? \uE000\uE001\[(\d[^\][]*)\]\(disabled\)/g

// One thing in a few words, written as in the page view.
export function brief({ kind, name, value, on }, n, q = '') {
  const said = cut(oneLine(name), 60).replace(/"/g, "'").replace(/\[/g, '(').replace(/\]/g, ')').replace(/@(?=\d)/g, '\\@')
  if (LISTS.fields.test(kind) && !/^(check|radio)$/.test(kind)) return `@${n} ${said}=${quoted(value || '', 100)}`
  if (/^(button|tab)$/.test(kind)) return `@${n}[${said}]`
  return `@${n}${kind === 'check' ? (on === 'mixed' ? '[-]' : on ? '[x]' : '[ ]') : kind === 'radio' ? (on ? '(o)' : '( )') : ''} ${q}${said}${q}`
}

const LISTS = { links: /^link$/, buttons: /^(button|click|tab|item)$/, fields: /^(text|combo|select|slider|file|check|radio)$/, controls: /./ }

// Only the headings, or only what can be used. A page that is mostly text gets short that way.
export function list(view, number, what, max = 4000) {
  const rows = view.lines.map(line => what === 'headings' ? /^#+ /.test(line.text) && line : line.keys.map(k => view.controls.get(k)).filter(c => c && LISTS[what].test(c.kind))).filter(row => row && row.length !== 0)
  const out = []
  for (let used = 0; out.length < rows.length && used < max; used += out.at(-1).length + 1) {
    const row = rows[out.length]
    out.push(' ' + (what === 'headings' ? render(row, view, number, LONG) : row.map(c => brief(c, number(c, view)) + (c.off ? '(disabled)' : '')).join(' | ')))
  }
  return { text: out, left: rows.length - out.length }
}

const length = lines => lines.reduce((sum, l) => sum + l.text.length, 0)
const indent = text => text.split('\n').map(l => ' ' + l).join('\n')

function folded(region, lines, view) {
  const names = lines.flatMap(l => l.keys.map(k => view.controls.get(k)?.name)).filter(n => n && n !== 'no name')
  if (!names.length) names.push(plain(lines[0]))
  let text = '', n = 0
  for (; n < names.length && text.length < 100; n++) text += (n ? ', ' : '') + cut(oneLine(names[n]), 40)
  return `${region}: ${text}${n < names.length ? `, +${names.length - n}` : ''}`
}

// The order a person needs: what blocks the page, then the page, menus folded.
function arrange(view, full) {
  const { lines } = view, front = [], rest = []
  for (const [region, name] of [['dialog', 'dialog:'], ['banner', 'cookie banner:']]) {
    const part = lines.filter(l => l.region === region)
    if (part.length) front.push({ note: name }, ...part.map(line => ({ line })))
  }
  const others = lines.filter(l => l.region !== 'dialog' && l.region !== 'banner')
  if (view.modal && front.length && !full) return [...front, ...others.length ? [{ note: `behind it, blocked: ${many(others.length, 'line')} (look --full)` }] : []]
  const total = length(others)
  for (let i = 0; i < others.length;) {
    let end = i
    while (end < others.length && others[end].region === others[i].region) end++
    const part = others.slice(i, end), { region } = others[i]
    i = end
    if (!FOLDS.has(region)) { rest.push(...part.map(line => ({ line }))); continue }
    const fold = !full && total > SMALL && length(part) > 160 ? folded(region, part, view) : null
    const menu = { region, part, fold, key: part.map(plain).join('\n').replaceAll('(current)', '') }
    rest.push(...fold ? [{ fold, line: part.at(-1), menu }] : part.map(line => ({ line, menu })))
  }
  return front.length && rest.length ? [...front, { note: 'page:' }, ...rest] : [...front, ...rest]
}

// `menus` holds the menus this agent has read. Most pages of a site repeat them, and
// with `again` one that still has the same handles is only named.
export function page(view, number, { max = 4000, full = false, long = false, words, at, after, menus = new Map(), again = false } = {}) {
  let rows, whole = full || long || at !== undefined
  const region = words && REGIONS.has(words.toLowerCase()) && view.lines.filter(l => l.region === words.toLowerCase())
  if (region?.length) { rows = region.map(line => ({ line })); whole = true }
  else if (words) rows = matching(view.lines, words, at).map(line => line ? { line } : { note: '' })
  else {
    rows = arrange(view, full)
    whole ||= length(view.lines) <= SMALL
  }
  const written = ({ part }) => part.map(line => render(line, view, number)).join('\n').replaceAll('(current)', '')
  const parts = some => new Set(some.flatMap(r => r.menu ?? []))
  if (again && !full && !words) {
    const old = [...parts(rows)].filter(m => menus.has(m.key) && (menus.get(m.key) === m.fold || menus.get(m.key) === written(m)))
    if (length(old.flatMap(m => m.part)) > 60) rows = [{ note: `${[...new Set(old.map(m => m.region))].join(', ')}: as before (look --full)` }, ...rows.filter(r => !old.includes(r.menu))]
  }
  let from = 0
  if (after) {
    const at = view.lines.flatMap((l, i) => plain(l) === after.text ? [i] : []).sort((a, b) => Math.abs(a - after.at) - Math.abs(b - after.at))[0] ?? after.at
    from = rows.findIndex(r => r.line === view.lines[at]) + 1 || Math.min(after.at + 1, rows.length)
  }
  const out = [], most = whole ? Infinity : words ? LONG * 2 : LONG
  let used = 0, i = from, short = false
  for (; i < rows.length; i++) {
    const { note, fold, line } = rows[i]
    if (note === '') { out.push(' …'); continue }
    if (out.length && used + (note ?? fold ?? line.text.slice(0, most)).length > max) break
    const text = note ?? indent(fold ? clean(fold) : render(line, view, number, most, words))
    short ||= !fold && line?.text.length > most
    out.push(text)
    used += text.length + 1
  }
  const rest = rows.slice(i), last = rows.slice(from, i).findLast(r => r.line)?.line, unread = parts(rest)
  if (!words) for (const m of parts(rows.slice(from, i))) if (!unread.has(m)) menus.set(m.key, m.fold ?? written(m))
  const left = rest.filter(r => r.line).length
  return { text: out, left, short, found: rows.length, end: left && last ? { at: view.lines.indexOf(last), text: plain(last) } : null }
}

const cells = text => text.split(' | ').length
const isRow = text => text.includes(' | ')

// The names of the columns above a row, if there are any: words over numbers.
function headOf(texts, i) {
  let top = i
  while (top > 0 && isRow(texts[top - 1])) top--
  return top < i && !/\d/.test(texts[top]) && /\d/.test(texts[i]) && Math.abs(cells(texts[top]) - cells(texts[i])) < 2 ? top : -1
}

// Lines about something: with the phrase, or else with all the words. Or the line `at` that
// was named. A row brings the names of its columns, and those names bring the first rows.
function about(lines, words, at) {
  const want = norm(words), all = want.split(' ')
  const texts = lines.map(l => norm(plain(l))), having = texts => texts.flatMap((t, i) => t.includes(want) ? [i] : [])
  let hits = at === undefined ? having(lines.map(l => norm(bare(l)))) : [at]
  if (!hits.length) hits = having(texts)
  if (!hits.length) hits = texts.flatMap((t, i) => all.every(w => t.includes(w)) ? [i] : [])
  const found = new Set(hits)
  for (const i of hits.filter(i => isRow(texts[i]))) {
    const head = headOf(texts, i)
    if (head >= 0) found.add(head)
    else if (hits.length < 4) for (let j = i + 1; j < i + 13 && headOf(texts, j) === i; j++) found.add(j)
  }
  return { hits, texts, found: [...found].sort((a, b) => a - b) }
}

// Every hit brings its heading, and a few hits also their neighbours from the same part of the
// page, unless they are rows, which speak for themselves. Names of columns do not come without their rows.
export function matching(lines, words, at) {
  const { hits, texts, found } = about(lines, words, at), few = hits.length < 4, isHead = i => /^#+ /.test(texts[i])
  const near = hits.flatMap(i => {
    const here = j => lines[j]?.region === lines[i].region, size = j => cells(texts[j])
    // Some lists have two lines for each thing.
    if (isRow(texts[i])) return few && here(i + 1) && here(i + 2) && !isHead(i + 1) && size(i + 1) !== size(i) && size(i + 2) === size(i) ? [i + 1] : []
    let head = i
    while (here(head - 1) && !isHead(head)) head--
    const beside = few && texts[i].length <= 200 ? [i - !isHead(i), i + 1, i + 2].filter(j => here(j) && !(j + 1 < lines.length && headOf(texts, j + 1) === j)) : []
    return isHead(head) ? [head, ...beside] : beside
  })
  const out = []
  let last
  for (const i of [...new Set([...found, ...near])].sort((a, b) => a - b)) {
    if (i > last + 1 && !(isRow(texts[last]) && isRow(texts[i])) && !isHead(last) && !isHead(i)) out.push(null)
    out.push(lines[i])
    last = i
  }
  return out
}

// ------------------------------------------------------------------ reading
// "Payment failed" often stands between the menu and the main part. A menu made of plain boxes is longer than that.
function notices(lines) {
  const main = lines.findIndex(l => l.region === 'main'), menu = lines.slice(0, main).findLastIndex(l => FOLDS.has(l.region))
  const between = lines.slice(menu + 1, main).filter(l => l.region === 'page')
  return between.length < 6 && between.every(l => l.text.length <= LONG) ? between : []
}

export function article(view, { max = 8000, words, after } = {}) {
  const real = view.lines.map(l => ({ ...l, text: clean(l.text) })).filter(l => l.text.trim())
  const main = real.filter(l => l.region === 'main'), front = real.filter(l => l.region === 'dialog')
  let body = length(main) > 200 ? [...notices(real), ...main] : real.filter(l => l.region === 'page' || l.region === 'main')
  if (!body.length) body = real.filter(l => l.region !== 'dialog')
  let lines = [...front, ...body], where
  const skipped = real.length - lines.length
  if (words) {
    const elsewhere = skipped && !about(lines, words).hits.length
    if (elsewhere) lines = real
    // Who asks for a heading wants what stands under it, down to the next one of its kind.
    const level = l => /^#+(?= )/.exec(l.text)?.[0].length ?? 0, hits = new Set(about(lines, words).found.map(i => lines[i]))
    const named = lines.filter(l => level(l) && norm(l.text.slice(level(l))) === norm(words)), heads = [...hits].filter(l => level(l) > 1)
    const whole = named.length ? named : heads.length < 4 ? heads : [], out = []
    let head, deep = 0, last
    for (const l of lines) {
      if (elsewhere && l.region !== last) { head = null; deep = 0; last = l.region }
      const n = level(l), title = n || l.titled || 9 // the title of a card, which stands in its line
      if (n) head = l
      else if (head && title <= level(head)) head = null
      if (title <= deep) deep = 0
      if (!deep && whole.includes(l)) deep = n
      if (!deep && (named.length || !hits.has(l))) continue
      if (head && head !== l) out.push(head)
      head = null
      out.push(l)
    }
    lines = out
    if (elsewhere) where = [...new Set(lines.map(l => l.region).filter(r => r !== 'page'))].join(', ')
  }
  const texts = lines.map(l => l.text)
  let from = 0, skip = 0
  if (after) { from = texts.indexOf(after.text, Math.max(0, after.at - 20)); if (from < 0) from = after.at; skip = after.skip }
  const out = []
  let used = 0, i = from
  for (; i < texts.length; i++) {
    const text = texts[i].slice(i === from ? skip : 0)
    if (used + text.length > max) {
      if (used > max / 2 || i === texts.length) break
      let end = text.lastIndexOf(' ', max - used)
      if (end <= 0) end = max - used
      out.push(indent(text.slice(0, end)) + '…')
      const at = (i === from ? skip : 0) + end + 1
      return { text: out, left: length(lines.slice(i)) - at, end: { at: i, text: texts[i], skip: at }, found: lines.length, where, skipped }
    }
    out.push(indent(text))
    used += text.length + 1
  }
  return { text: out, left: length(lines.slice(i)), end: i < texts.length ? { at: i, text: texts[i], skip: 0 } : null, found: lines.length, where, skipped }
}

// ------------------------------------------------------------------ what changed
export function compare(before, after) {
  const left = new Map()
  for (const { text } of before) left.set(text, (left.get(text) || 0) + 1)
  const added = after.flatMap(({ text }, i) => { const n = left.get(text); if (!n) return [i]; left.set(text, n - 1); return [] })
  const removed = []
  for (let i = before.length - 1; i >= 0; i--) {
    const n = left.get(before[i].text)
    if (n) { removed.unshift(i); left.set(before[i].text, n - 1) }
  }
  rejoined(added, after, removed, before)
  rejoined(removed, before, added, after)
  const moved = reordered(before, after)
  const most = Math.min(added.length / (after.length || 1), removed.length / (before.length || 1))
  return { added, removed, moved, most, same: !added.length && !removed.length && !moved }
}

// The same words, only broken into lines in another way, are no news.
function rejoined(whole, a, parts, b) {
  const flat = ({ text }) => text.replace(/[\s|]+/g, '')
  for (const i of [...whole]) for (let from = 0; from < parts.length; from++) {
    const text = flat(a[i])
    let end = from, said = ''
    while (end < parts.length && said.length < text.length && text.startsWith(said)) said += flat(b[parts[end++]])
    if (said !== text) continue
    whole.splice(whole.indexOf(i), 1)
    parts.splice(from, end - from)
    break
  }
}

// Where the lines begin and end that are the same as before, but in another order.
function reordered(before, after) {
  const once = lines => { const seen = new Map(); lines.forEach(({ text }, i) => seen.set(text, seen.has(text) ? -1 : i)); return seen }
  const old = once(before), now = once(after), both = (a, b) => [...a].flatMap(([text, i]) => i >= 0 && b.get(text) >= 0 ? [text] : [])
  const was = both(old, now), is = both(now, old), wrong = (text, i) => text !== was[i]
  const first = is.findIndex(wrong)
  return first < 0 ? null : [now.get(is[first]), now.get(is[is.findLastIndex(wrong)])]
}

export function changes(diff, before, after, view, number, max = 2000) {
  const out = []
  let used = 0
  const put = text => { out.push(text); used += text.length + 1 }
  // What is gone has been printed before: of several lines in a row the first and the last say enough.
  const runs = [], replaced = replaces(diff, before, after)
  for (const i of diff.removed.filter(i => !replaced(i))) {
    if (runs.at(-1)?.at(-1) === i - 1) runs.at(-1).push(i)
    else runs.push([i])
  }
  for (const run of runs.slice(0, 4)) {
    const [first, last] = [run[0], run.at(-1)].map(i => cut(before[i].text, 80))
    if (run.length > 2) put(`- ${first} ... ${last} (${run.length} lines)`)
    else for (const i of run) put('- ' + cut(before[i].text, 160))
  }
  if (runs.length > 4) put(`- ... and ${many(runs.slice(4).flat().length, 'more line')}`)
  for (const [n, i] of diff.added.entries()) {
    if (used > max) { put(`... ${many(diff.added.length - n, 'more new line')}: look`); break }
    put('+ ' + render(view.lines[i], view, number, LONG).replace(/\n/g, '\n+ '))
  }
  if (diff.moved) {
    const [first, end] = diff.moved
    put('new order:')
    for (let i = first, most = used + max / 2; i <= end; i++) {
      if (used > most) { put(`... ${many(end - i + 1, 'more line')}: look`); break }
      put(' ' + render(view.lines[i], view, number, LONG))
    }
  }
  return out
}

// The cells of a row with words of their own, without ticks, buttons and what a field holds. The first one names it.
const BUTTON = /\[[^\][]*\]/g, PLACE = /^\W{0,2}\d{1,3}\W?$/
const cellsOf = ({ bare }) => bare.replace(/="[^"]*"(?: \{[^}]*\})?|\([o ]\)/g, '').replace(BUTTON, '').split(' | ').map(cell => cell.trim()).filter(Boolean)
const wordsOf = ({ bare }) => bare.replace(BUTTON, '').split(/[\s|]+/).filter(Boolean)
// The buttons that stand in front of the name of a row, like [INV-7] | open.
const ahead = ({ bare }) => /^(?:\[[^\][]{2,}\][ |]*)*/.exec(bare)[0]

// The same thing with new content needs no line of its own for the old content. But a thing that went
// away is told, also when one that only looks like it has come. Returns which old lines are told by a new one.
function replaces({ added, removed }, before, after) {
  if (!added.length || !removed.length) return () => false
  const keys = new Set(added.flatMap(j => after[j].keys)), shared = i => before[i].keys.some(k => keys.has(k))
  const rows = lines => {
    const all = lines.map(line => isRow(line.bare) ? cellsOf(line) : []), named = Map.groupBy(all.keys(), i => all[i][0])
    return { all, named, only: name => named.get(name)?.length === 1 ? named.get(name)[0] : -1 }
  }
  const old = rows(before), now = rows(after), fresh = new Set(added), rest = cells => cells.slice(1).join(' | ')

  // Rows that are only counted, 1 2 3, get other numbers when one of them goes.
  const counted = Map.groupBy(added.filter(j => now.all[j].length > 1 && PLACE.test(now.all[j][0])), j => rest(now.all[j]))
  const moved = i => PLACE.test(old.all[i][0]) && !!counted.get(rest(old.all[i]))?.some(j => old.all[i][0] !== now.all[j][0] && (now.named.has(old.all[i][0]) || old.named.has(now.all[j][0])))
  const recounted = removed.some(moved)
  const sameRow = i => {
    const cells = old.all[i], j = now.only(cells[0])
    if (!cells.length) return shared(i)
    if (PLACE.test(cells[0]) && (recounted || cells[1] !== now.all[j]?.[1])) return moved(i)
    return fresh.has(j) && old.only(cells[0]) === i && (ahead(before[i]) === ahead(after[j]) || before[i].keys.some(k => after[j].keys.includes(k)))
  }

  // Any other line is the same one when it says nearly the same in the same place, so beside a line that stayed.
  const beside = (lines, gone) => {
    const from = step => { const out = []; let last; for (let i = step > 0 ? 0 : lines.length - 1; lines[i]; i += step) { out[i] = last; if (!gone.has(i)) last = lines[i].text } return out }
    return [from(1), from(-1)]
  }
  const [above, below] = beside(before, new Set(removed)), [over, under] = beside(after, fresh), said = new Map(added.map(j => [j, new Set(wordsOf(after[j]))]))
  const sameLine = i => {
    const words = wordsOf(before[i])
    return shared(i) || added.some(j => (above[i] === over[j] || below[i] === under[j]) && words.filter(w => said.get(j).has(w)).length > words.length / 2)
  }
  return i => isRow(before[i].bare) ? sameRow(i) : sameLine(i)
}

// ------------------------------------------------------------------ secrets
const NAMED = { '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot', "'": 'apos' }
const HARD = String.raw`&nbsp;|&#160;|\\{1,2}u00[aA]0|%(?:25)?[cC]2%(?:25)?[aA]0`
const BLANK = String.raw`\s|\+|%(?:25)?20|%(?:25)?0[9AaDd]|\\{1,2}[nrt]|${HARD}`
const DASH = String.raw`[\u2010-\u2015\-.]|\\?/|%(?:25)?2[DEFdef]`
// What pages put between the groups of a long number or key. One at a time, and never a new line.
const GAP = String.raw`(?:[^\S\n\r\t]|\+|%(?:25)?20|${HARD}|${DASH})`
const gap = new RegExp(GAP, 'uy'), cutOff = new RegExp(`(?:${GAP}|\\s)?…`, 'uy')
const isGap = part => /^[\s\u2010-\u2015\-./]/.test(part)
// Beginnings that many values share, so that they tell nothing.
const PUBLIC = /^(?:https?:\/\/[^/?#@]*\/?|eyJ[\w-]*\.?|sk-ant-\w+-|github_pat_)/i
const FOLDER = /^(?:\/[\w.-]+\/|~\/|[a-z]:[\\/])/i

const hex = (n, size) => [...n.toString(16).padStart(size, '0')].map(c => /[a-f]/.test(c) ? `[${c}${c.toUpperCase()}]` : c).join('')

// All the ways in which one character of a secret can stand in a page, in an address,
// in JSON, in HTML, or in a line of ours. The longest come first.
function looks(char) {
  if (/\s/.test(char)) return `(?:${BLANK})*`
  if (/\w/.test(char)) return char
  const ours = { '"': `["']`, '[': '[[(]', ']': '[\\])]' }[char] ?? char.replace(/[\\^$.*+?()[\]{}|/]/, '\\$&'), point = char.codePointAt(0)
  const address = [...Buffer.from(char)].map(byte => '%(?:25)?' + hex(byte, 2)).join('')
  const script = char.split('').map(unit => `\\\\{1,2}(?:u${hex(unit.charCodeAt(0), 4)}${point < 256 ? `|x${hex(point, 2)}` : ''})`).join('')
  return `(?:${address}|${script}|&(?:amp;)?(?:#0*${point}|#[xX]0*${hex(point, 1)}${NAMED[char] ? '|' + NAMED[char] : ''});|\\\\?${ours})`
}

export function redactor(secrets) {
  const all = [], names = new Set()
  for (const [name, value] of secrets) {
    names.add(name)
    const whole = value.trim(), lines = whole.split(/\s*\n\s*/).filter(line => line.length > 7)
    for (const text of new Set([whole, ...lines])) if (text.length > 2) all.push(known('$' + name, text))
    if (whole.length > 7) all.push(...encoded('$' + name, whole))
  }
  all.sort((a, b) => b.size - a.size)
  return text => all.reduce((text, secret) => hide(text, secret, names), text)
}

function known(name, text) {
  const chars = text.match(/\s+|\S/gu)
  // Pages write a card number in groups and a key in capitals. The first line of a key file is just words.
  const tokens = text.match(/[\s\u2010-\u2015\-./]+|[^\s\u2010-\u2015\-./]/gu), real = tokens.filter(t => !isGap(t))
  const loose = real.length > 5 && !text.startsWith('-----')
  let whole, head
  const own = !loose ? chars : tokens.slice(isGap(tokens[0]) ? 1 : 0, isGap(tokens.at(-1)) ? -1 : undefined)
  const look = t => !loose || !isGap(t) ? looks(t) : `(?:${BLANK}|${DASH})${/\s/.test(t) ? '*' : `{0,${t.length + 2}}`}`
  const open = (PUBLIC.exec(text)?.[0].match(loose ? /[^\s\u2010-\u2015\-./]/gu : /\S/gu) ?? []).length
  // A code is often drawn with one box per character.
  const apart = /^[a-z\d]{4,12}$/i.test(text) && new RegExp(`(?<!\\w)${[...text].join('(?:\\s|\\s?[|\u00b7\u2022\u2013-]\\s?)')}(?!\\w)`, 'g')
  return {
    name, text, loose, apart, flags: loose ? 'yiu' : 'yu', size: loose ? real.length : chars.length, short: /^\w{1,4}$/.test(text),
    probe: probe(own, loose), open, least: FOLDER.test(text) ? Infinity : open + 12,
    kind: real.every(t => /\d/.test(t)) ? /\d/ : real.every(t => /\p{L}/u.test(t)) ? /\p{L}/u : null,
    tokens: own.map(t => ({ source: look(t), run: loose && isGap(t) })),
    // These take long to build, and most texts hold no secret.
    get whole() { return whole ??= new RegExp(chars.map(looks).join(''), 'gu') },
    get head() { return head ??= beginning(own, look, loose) },
  }
}

// Quick to build and to run: what does not fit here does not begin the secret in any spelling.
function probe(own, loose) {
  const end = own.findIndex(isGap), first = own.slice(0, end < 0 ? 4 : Math.min(end, 4))
  return new RegExp(first.map(t => /\w/.test(t) ? t : '\\W.{0,9}?').join(loose ? '(?:\\W.{0,9}?)?' : ''), 'i')
}

function beginning(own, look, loose) {
  let head = '', n = 0
  for (const [i, t] of own.entries()) {
    const run = loose && isGap(t)
    head += (loose && n && !run && !isGap(own[i - 1]) ? GAP + '?' : '') + look(t)
    if (!run && ++n > 3) break
  }
  return new RegExp(head, loose ? 'giu' : 'gu')
}

// Base64 comes out in one of three ways, by what stands before the secret. The letters at
// both ends that also depend on the neighbours are left out.
function encoded(name, text) {
  const bytes = Buffer.from(text), open = Math.ceil(Buffer.byteLength(PUBLIC.exec(text)?.[0] ?? '') * 4 / 3)
  return [0, 1, 2].map(before => {
    const all = Buffer.concat([Buffer.alloc(before), bytes])
    const own = [...all.toString('base64').slice(before && before + 1, Math.floor(all.length * 8 / 6))]
    const look = c => c === '+' ? '(?:[+\\-]|%2[Bb])' : c === '/' ? '(?:\\\\?/|_|%2[Ff])' : c
    const head = beginning(own, look)
    return { name, text: '', flags: 'yu', size: own.length, probe: head, head, open, least: open + 12, tokens: own.map(c => ({ source: look(c) })) }
  })
}

function hide(text, secret, names) {
  if (secret.apart) text = text.replace(secret.apart, secret.name)
  secret.probe.lastIndex = 0
  if (!secret.probe.test(text)) return text
  const { name, short, whole, head, loose, open, least } = secret
  if (whole) text = text.replace(whole, (hit, at) => short && /\w/.test((text[at - 1] ?? '') + (text[at + hit.length] ?? '')) ? hit : name)
  // The beginning of a secret is as secret as the whole, so one that was cut short is hidden too.
  let out = '', from = 0
  head.lastIndex = 0
  for (let hit; (hit = head.exec(text));) {
    const at = hit.index, { end, n, full, gaps } = follow(text, at, secret)
    cutOff.lastIndex = end
    const secretly = full ? (loose ? !within(text, at, end, gaps, secret) : !whole)
      : n >= least || (n > open && (n > 5 || secret.text.startsWith(text.slice(at, end))) && cutOff.test(text))
    if (!secretly || ours(text, at, names)) { head.lastIndex = at + 1; continue }
    out += text.slice(from, at) + name
    head.lastIndex = from = end
  }
  return out + text.slice(from)
}

// How far the text goes on like the secret. Step by step, so that no text can keep it busy.
function follow(text, at, secret) {
  const { tokens, flags, loose } = secret, gaps = new Set()
  const go = (look, from) => { look.lastIndex = from; return look.test(text) ? look.lastIndex : -1 }
  let end = at, next = at, n = 0
  for (const token of tokens) {
    const look = token.look ??= new RegExp(token.source, flags), start = next
    next = go(look, start)
    if (token.run) { gaps.add(text.slice(start, next)); continue }
    if (next < 0 && loose) {
      const over = go(gap, start)
      if (over > 0) next = go(look, over)
      if (next > 0) gaps.add(text.slice(start, over))
    }
    if (next < 0) return { end, n, gaps }
    end = next
    n++
  }
  return { end, n, gaps, full: true }
}

// 123456 is not in the phone number 555-123-4567, "theman" not in "them and", and page12 not in
// "page 120": what only comes together over a gap must stand alone, and so must a word in
// capitals. "Password" is just a word. A card number is too long to be there by chance.
function within(text, at, end, gaps, { kind, size }) {
  const digits = kind?.test('1'), is = i => (kind ?? /[\p{L}\d]/u).test(text[i] ?? ''), apart = [...gaps].some(Boolean)
  if (size > 11 && (!kind || digits || !apart)) return false
  if (!kind) return apart && (is(at - 1) || is(end))
  const hit = text.slice(at, end)
  if (!apart && hit !== hit.toUpperCase() && hit !== hit.toLowerCase()) return true
  return is(at - 1) || is(end) || (digits && ((gaps.has(text[at - 1]) && is(at - 2)) || (gaps.has(text[end]) && is(end + 1))))
}

// The name we have put there ourselves, $PASSWORD, is no other spelling of the password "password".
function ours(text, at, names) {
  const before = /\$(\w*)$/.exec(text.slice(Math.max(0, at - 80), at))
  return !!before && names.has(before[1] + /^\w*/.exec(text.slice(at, at + 80))[0])
}
