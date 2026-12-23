// Which thing on the page does a name mean? One answer, or the candidates. Never a guess.
import { join } from './script.js'

const ROLES = {
  button: ['button', 'click'], link: ['link'], tab: ['tab'],
  checkbox: ['check'], switch: ['check'], toggle: ['check', 'button'], radio: ['radio'],
  option: ['item', 'radio'], item: ['item'], menuitem: ['item'],
  field: ['text', 'combo', 'select', 'slider', 'file'], input: ['text', 'combo', 'slider', 'file'],
  textbox: ['text', 'combo'], textarea: ['text'], searchbox: ['text', 'combo'], slider: ['slider'],
  dropdown: ['select', 'combo', 'button', 'click'], combobox: ['combo', 'select'], select: ['select', 'combo'],
}
const roleOf = word => word && !word.q ? ROLES[word.t.toLowerCase()] : undefined

export const norm = text => text.normalize('NFKC').toLowerCase()
  .replace(/[\u2018\u2019`]/g, "'").replace(/[\u201c\u201d]/g, '"')
  .replace(/\s+/g, ' ').replace(/[\s:*\u2026]+$/, '').trim()

const isWord = char => char !== undefined && /[\p{L}\p{N}]/u.test(char)
// Han, kana and Thai run on without spaces, so there a text may stand between other signs.
const isSpaced = char => isWord(char) && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(char)

// Where the phrase stands as whole words, counted from 1. "$12" is not in "$12.50".
function placeOf(text, want, from = 0, inWord = isWord) {
  for (let at = text.indexOf(want, from); at >= 0; at = text.indexOf(want, at + 1)) {
    const end = at + want.length, left = text.slice(Math.max(0, at - 2), at), right = text.slice(end, end + 2)
    const joined = (inWord(want[0]) && inWord(left.at(-1))) || (inWord(want.at(-1)) && inWord(right[0]))
    if (!joined && !(/^\d/.test(want) && /\d[.,]$/.test(left)) && !(/\d$/.test(want) && /^[.,]\d/.test(right))) return at + 1
  }
  return 0
}

export function times(text, want) {
  let n = 0
  if (want) for (let at = 0; at = placeOf(text, want, at, isSpaced); at += want.length - 1) n++
  return n
}

// 0 the same, 1 starts with it, 2 contains it, 3 has all its words, 5 stands beside it. Part of a
// word is no match: "Follow" must never press "Unfollow".
function level(name, want) {
  if (!want || !name) return Infinity
  if (name === want) return 0
  const at = placeOf(name, want)
  if (at) return at === 1 ? 1 : 2
  const words = name.split(/[^\p{L}\p{N}]+/u)
  return want.includes(' ') && want.split(' ').every(w => words.includes(w)) ? 3 : Infinity
}

// "Save" must not press "Don't save" either. In the title of an article such a word turns nothing around.
// Some of these words are harmless in another language, so they count only as they stand in a real "not":
// "Omaha, NE", "Open Sans", "Pas aan" (Dutch: change), "Bez. 5", "non-stop", "rock n'roll".
const TURNS = new RegExp(`(?<![\\p{L}\\p{N}])(?:n'(?=[aeiouyhàâéèêîôœ])|(?:${[
  'not|no(?![.:]? ?\\d|\\.)|never|without|cancel|(?<!non[-‐ ]?)stop|undo|remove|delete|disable|\\p{L}+n\'t',
  'nicht|kein(?:e[nmrs]?)?|ohne|nie|niemals|abbrechen|stornieren|kündigen|entfernen|löschen|stoppen|deaktivieren|ausschalten|rückgängig',
  'ne(?= \\p{L})|pas(?! (?:.* )?(?:aan|toe)$)|sans(?= \\p{L})(?! (?:serif|mono|ms|pro|regular|bold|light|medium|condensed|display|text)(?!\\p{L}))|jamais|annuler|supprimer|retirer|enlever|effacer|arr[êe]ter|d[ée]sactiver|résilier',
  'sin(?= \\p{L})|nunca|dejar de|cancelar|eliminar|quitar|borrar|suprimir|anular|detener|parar|desactivar|deshabilitar|deshacer',
  'non(?![-‐]| stop)|senza|smetti|annulla(?:re)?|rimuov(?:i|ere)|elimina(?:re)?|cancella(?:re)?|ferma(?:re)?|disattiva(?:re)?|disabilita(?:re)?',
  'n[ãa]o|sem(?= \\p{L})|deixar de|remover(?= \\p{L})|excluir|apagar|desativar|desabilitar|desfazer',
  'niet|geen|zonder|nooit|annule(?:er|ren)|verwijder(?:en)?|uitschakelen|opzeggen|ongedaan',
  'bez(?!\\.)|inte|ikke|utan|uden|uten|sluta|не|без',
].join('|')})(?![\\p{L}\\p{N}]))`, 'gu')
const turned = (kind, name, want) => !INPUT.has(kind) && !(kind === 'link' && name.length > 40) &&
  [...name.matchAll(TURNS)].some(([word]) => !placeOf(want, word))

function rank(control, want) {
  const fits = text => { const name = norm(text), n = level(name, want); return n && turned(control.kind, name, want) ? Infinity : n }
  let best = control.name === 'no name' ? Infinity : fits(control.name)
  for (const other of control.also || []) best = Math.min(best, fits(other) + 0.5)
  return control.beside && norm(control.beside) === want ? Math.min(best, 5) : best
}

// The ways to read "button Save": a button called Save, or something called "button Save".
export function readings(words) {
  const all = { text: join(words) }, out = []
  const first = roleOf(words[0]), last = roleOf(words.at(-1))
  if (first && words.length > 1) out.push({ kinds: first, text: join(words.slice(1)) })
  out.push(all)
  if (last && words.length > 1) out.push({ kinds: last, text: join(words.slice(0, -1)) })
  else if (words.length === 1 && first) out.push({ kinds: first })
  else if (words.length === 1) {
    const [, text, role] = /^(.+) (\w+)$/s.exec(all.text) || []
    if (ROLES[role?.toLowerCase()]) out.push({ kinds: ROLES[role.toLowerCase()], text })
  }
  return out
}

// "fill First name Ada": where does the field end and the text begin? At the longest run of words
// that is a whole name, or else the beginning of one.
export function splitTarget(words, view, kinds) {
  if (roleOf(words[0]) && words.length > 2) return [words.slice(0, 2), words.slice(2)]
  const names = [...view.controls.values()].filter(c => kinds.includes(c.kind)).flatMap(c => [c.name, c.beside || '']).map(norm)
  let n = 1
  if (!words[0].q && !names.includes(norm(words[0].t))) {
    let whole = 0, part = 0
    for (let i = 1; i <= words.length && !(i > 1 && words[i - 1].q); i++) {
      const text = norm(join(words.slice(0, i)))
      if (names.includes(text)) whole = i
      else if (names.some(name => level(name, text) === 1)) part = i
    }
    n = whole || part || 1
  }
  return [words.slice(0, n), words.slice(n)]
}

const MAIN = new Set(['main', 'page', 'dialog'])

// `most`: how loosely a name may fit. With `near`, `around` says how well the row of each says this text, and
// which are meant by the look of the lines: those whose row says it best, else the closest to it.
export function find(view, want, { kinds, near, most = 5 } = {}) {
  const text = want === undefined ? undefined : norm(want)
  let all = [...view.controls.values()].filter(c => !kinds || kinds.includes(c.kind) || (c.item && kinds.includes('item')))
    .map(c => ({ c, rank: text === undefined ? 0 : rank(c, text) })).filter(f => f.rank <= most)
  if (view.modal && all.some(f => f.c.region === 'dialog')) all = all.filter(f => f.c.region === 'dialog')
  let around
  if (near !== undefined) {
    const spots = places(view, near)
    if (!spots.length) return { noNear: true }
    if (all.some(f => f.rank < 3)) all = all.filter(f => f.rank < 3)
    const loose = !(spots[0].fits < 3), told = new Map(all.map(f => [f, near.key ? (f.c.row && f.c.row === near.row ? 0 : Infinity) : said(f.c, norm(near), loose)]))
    const best = Math.min(...told.values()), rows = best < Infinity ? all.filter(f => told.get(f) === best) : all, least = Math.min(...rows.map(f => f.rank))
    const beside = f => best < Infinity && told.get(f) === best && !inRow(f.c, near, loose)
    let picks = new Set(best < Infinity && !rows.every(beside) ? rows.filter(f => f.rank === least) : spots.flatMap(spot => {
      const by = rows.map(f => ({ f, far: distance(view, f.c, spot) })).sort((a, b) => Math.floor(a.far) - Math.floor(b.far) || a.f.rank - b.f.rank || a.far - b.far)
      return by.filter(b => Math.floor(b.far) === Math.floor(by[0].far) && b.f.rank === by[0].f.rank && b.far === by[0].far).map(b => b.f)
    }))
    if (best === Infinity && [...picks].some(f => hasWords(f.c))) { const titled = under(view, near, all.map(f => f.c)); picks = new Set(all.filter(f => titled.includes(f.c))) }
    around = { spot: spots[0].line, texts: [...new Set(spots.map(s => s.text))], all, picks, told, beside, thing: near.key && near }
    all = [...picks]
  }
  const best = Math.min(...all.map(f => f.rank)), found = all.filter(f => f.rank === best || around).map(f => f.c)
  const central = usable(found.filter(c => MAIN.has(c.region)))
  return { ...single(central.length === 1 && !central[0].off && !around ? central : found), around }
}

// One that can be used comes before its disabled twin. But what is sold out in one card of a list is no twin
// of the same button in the next card: that would buy another thing.
function usable(found) {
  const on = found.filter(c => !c.off)
  return on.length ? found.filter(c => !c.off || (c.item && on.some(o => o.item && o.row !== c.row))) : found
}

// And links to the same place are one.
export function single(found) {
  found = usable(found)
  if (found.every(c => c.href && c.href === found[0].href)) found = found.slice(0, 1)
  return found.length > 1 ? { several: found } : { control: found[0] }
}

// Many forms have labels that only look like labels. So a box may also be called what stands
// behind it, and a field what stands before it or on the line above. But never a hint or an error: `hints` are
// those the page marks as such, and words that came between a field and its name (as `old` shows) are one, too.
export function christen(view, old) {
  const said = page => page.said ??= new Set(page.lines.flatMap(line => line.text.replace(/[\uE000-\uE004]/g, '').split(' | ').map(norm)))
  view.lines.forEach((line, at) => {
    const pieces = line.text.replace(/\uE004\([^)]*\)/g, '').split(/[\uE000\uE002]\uE001/), controls = line.keys.map(key => view.controls.get(key))
    const ticks = controls.filter(c => TICK.has(c?.kind))
    controls.forEach((c, i) => {
      if (!c || !(TICK.has(c.kind) || INPUT.has(c.kind))) return
      const was = old?.controls.get(c.key), called = was && (was.beside || (was.guessed && was.name))
      const hints = new Set([...c.hints || [], ...was?.hints || []].map(norm)), names = text => isLabel(text) && !hints.has(norm(text))
      let text
      if (TICK.has(c.kind)) {
        const own = pieces[i + 1].replace(/^(\[.\]|\(.\))/, ''), said = own.trimStart()
        text = (c.name && said.startsWith(c.name) ? said.slice(c.name.length) : own).split(' | ')[0]
        if (hints.has(norm(text))) text = ''
        if (!isLabel(text) && ticks.length === 1) text = pieces.flatMap(p => p.split(' | ')).find(p => names(p) && !/[[\]"]|^\s*\(.\)/.test(p))
      } else {
        // What follows another control up to the next part belongs to that one.
        const before = pieces[i].replace(/^.*"( \{.*\})?/, '').split(' | ')
        text = before.slice(i && !INPUT.has(controls[i - 1]?.kind) ? 1 : 0).filter(names).at(-1)
        let up = at - 1
        while (view.lines[up] && !view.lines[up].keys.length && hints.has(norm(view.lines[up].text))) up--
        const above = view.lines[up]
        if (!text && !i && above && !above.keys.length && above.region === line.region && above.text.length < 60 && !above.text.startsWith('#')) text = above.text
      }
      text = text?.replace(/\((required|optional)\)/gi, '').replace(/[\s:*]+$/, '').trim()
      if (called && norm(text || '') !== norm(called) && said(view).has(norm(called)) && !said(old).has(norm(text || ''))) {
        if (text) hints.add(norm(text))
        text = called
      }
      // The same new words beside two fields, or beside one that is now marked as wrong.
      if (was && !called && names(text) && !said(old).has(norm(text)) && (/\(invalid\)/.test(line.text) || view.lines.filter(l => norm(l.text).includes(norm(text))).length > 1)) hints.add(norm(text))
      c.hints = [...hints]
      if (!names(text)) return
      if (c.name) c.beside = text
      else Object.assign(c, { name: text, guessed: true })
    })
  })
}

export const INPUT = new Set(['text', 'combo', 'select', 'slider', 'file'])
const TICK = new Set(['check', 'radio'])
const isLabel = text => /[\p{L}\p{N}]/u.test(text || '')

// The things that a label stands in front of: on its line, or directly under it.
export function beside(view, label, kinds) {
  const answers = [...view.controls.values()].filter(c => c.group && kinds.includes(c.kind) && level(norm(c.group), norm(label)) < 2)
  if (answers.length) return answers
  const at = (line, kinds) => [...view.controls.values()].filter(c => c.line === line && kinds.includes(c.kind))
  const under = kinds.filter(k => k !== 'button' && k !== 'click')
  for (const { line } of places(view, label)) {
    const found = at(line, kinds)
    for (let next = line + 1; at(next, under).length && (!found.length || found[0].kind === 'radio'); next++) found.push(...at(next, under))
    if (found.length) return found
  }
  return []
}

// ------------------------------------------------------------------ near
const bare = line => line ? line.text.replace(/[\uE000-\uE004]/g, '') : ''

// Where a text stands: the parts of lines that fit it best, and only those.
function places(view, near) {
  if (typeof near === 'object') return [{ line: near.line, at: column(view, near) }]
  const want = norm(near), found = []
  view.lines.forEach((line, i) => {
    let at = 1
    for (const part of line.text.split(' | ')) {
      const text = bare({ text: part }).replace(/^#+ /, '').trim(), fits = level(norm(text), want)
      if (fits < 3) found.push({ line: i, at: at + Math.max(0, part.toLowerCase().indexOf(near.toLowerCase())), text, fits })
      at += part.length + 3
    }
  })
  const least = Math.min(...found.map(f => f.fits))
  if (found.length) return found.filter(f => f.fits === least)
  for (const test of [text => placeOf(text, want), text => text.includes(want), text => want.split(' ').every(w => text.includes(w))]) {
    const lines = view.lines.flatMap((line, i) => test(norm(bare(line))) ? [{ line: i, at: 1, text: near }] : [])
    if (lines.length) return lines
  }
  return []
}

// How well the row of a thing says it. `loose`: no text on the page says it as it is.
function fitting(texts, want, loose) {
  const all = texts.map(norm), best = Math.min(...all.map(text => level(text, want)))
  if (best < 3 || !loose) return best < 3 ? best : Infinity
  const joined = all.join(' ')
  return placeOf(joined, want) ? 3 : want.split(' ').every(w => joined.includes(w)) ? 4 : Infinity
}
const ownWords = c => c.row ? [...c.row[0], ...c.row[1].filter(name => name !== c.name)] : []
const said = (c, want, loose) => fitting([...ownWords(c), ...c.near || []], want, loose)
const inRow = (c, near, loose) => near.key ? true : fitting(ownWords(c), norm(near), loose) < Infinity
const hasWords = c => !!c.row?.[0].some(text => ![c.name, c.beside || ''].map(norm).includes(norm(text)))

// What stands under this title: a heading that begins with it, or a line that says just this.
export function under(view, near, controls) {
  const want = norm(near.name ?? near), found = new Set(), rankOf = line => /^(#+) /.exec(line.text)?.[1].length || 0
  view.lines.forEach((line, i) => {
    const rank = rankOf(line)
    if (level(norm(bare(line).replace(/^#+ /, '')), want) > (rank ? 1 : 0)) return
    for (let j = i + 1; j < view.lines.length; j++) {
      const below = rankOf(view.lines[j])
      if (below && below <= (rank || 7)) break
      if (view.lines[j].region === line.region) for (const c of controls) if (c.line === j) found.add(c)
    }
  })
  return [...found]
}

function column(view, control) {
  const { text, keys } = view.lines[control.line]
  let at = -1
  for (let n = keys.indexOf(control.key); n >= 0; n--) at = text.indexOf('\uE000', at + 1)
  return at + 1
}

// In lines. A control belongs to the text before it more than to the text after it,
// and a heading between the two starts something else.
function distance(view, control, spot) {
  const lines = control.line - spot.line
  if (!lines) {
    const gap = column(view, control) - spot.at
    return Math.min(0.99, (gap < 0 ? 0.5 : 0) + Math.abs(gap) / 1000)
  }
  const [from, to] = lines > 0 ? [spot.line + 1, control.line] : [control.line + 1, spot.line]
  let headings = 0
  for (let i = from; i <= to; i++) if (/^#+ /.test(view.lines[i].text)) headings++
  return Math.abs(lines) * (lines > 0 ? 1 : 2) + (lines > 0 ? 0 : 2) + headings * 10
}

// ------------------------------------------------------------------ when nothing fits
const pairs = text => new Set(Array.from({ length: Math.max(1, text.length - 1) }, (_, i) => text.slice(i, i + 2)))

function alike(a, b) {
  const x = pairs(a), y = pairs(b)
  let both = 0
  for (const p of x) if (y.has(p)) both++
  return 2 * both / (x.size + y.size)
}

export function closest(view, want, kinds, most = 5) {
  const text = norm(want), words = text.split(' ').filter(w => w.length > 1)
  const all = [...view.controls.values()].filter(c => !kinds || kinds.includes(c.kind)).map(c => {
    const name = Math.max(...[c.name, c.beside || '', ...(c.also || [])].map(n => alike(norm(n), text)))
    const around = norm(bare(view.lines[c.line]))
    const share = words.filter(w => around.includes(w)).length / (words.length || 1)
    return { c, score: Math.max(name, words.length > 1 && share === 1 ? 0.9 : share * 0.5) }
  }).sort((a, b) => b.score - a.score)
  return all.filter(f => f.score >= Math.max(0.5, all[0].score * 0.85)).slice(0, most).map(f => f.c)
}

// A name that would find this same thing again, for a script that is played later.
export function nameOf(view, control, kinds) {
  const same = near => find(view, control.name, { kinds, near }).control === control
  if (!control.name || control.name === 'no name') return null
  if (same()) return { name: control.name }
  const { line } = control
  const parts = bare(view.lines[line]).split(' | ').map(p => p.trim())
  for (let i = line - 1; i >= 0 && i > line - 12; i--) parts.push(bare(view.lines[i]).replace(/^#+ /, ''))
  for (const near of parts) if (near && near.length < 80 && !near.includes(control.name) && !/="/.test(near) && same(near)) return { name: control.name, near }
  return null
}

// ------------------------------------------------------------------ what a field holds
// "4242 4242" for 42424242 and "1,000" for 1000 are the page's way to write it. "1250" for 12.50 is not.
export function sameText(got = '', want) {
  const squeeze = text => text.normalize('NFKC').toLowerCase().replace(/[\s()[\]]/g, ''), a = squeeze(got), b = squeeze(want)
  if (a === b) return true
  const digits = text => text.replace(/\D/g, '')
  if (/^\d+$/.test(b) && /^\d[\d/:.-]*$/.test(a) && digits(a) === b && (!a.includes('.') || a.split('.').length > 2 || /^\d{1,3}\.\d{3}$/.test(a))) return true
  if (/^\+?[\d/.-]+$/.test(a + b.replace('+', '')) && digits(b).length > 8 && digits(a) === digits(b)) return a[0] === '+' === (b[0] === '+')
  return !/^0\d/.test(b) && amounts(a).some(n => amounts(b).includes(n))
}

// What number is written here? "1.250" may be two.
function amounts(text) {
  const bare = text.replace(/^(-?)[\p{Sc}'%]+|[\p{Sc}'%]|^(eur|usd|gbp|chf)|(eur|usd|gbp|chf)$/gu, '$1')
  if (!/^[+-]?\d+([.,]\d+)*$/.test(bare)) return []
  const last = Math.max(bare.lastIndexOf('.'), bare.lastIndexOf(',')), whole = +bare.replace(/[.,]/g, '')
  if (last < 0) return [whole]
  const same = bare.split(bare[last]).length > 2, mixed = /\..*,|,.*\./.test(bare), three = bare.length - last === 4
  const broken = +(bare.slice(0, last).replace(/[.,]/g, '') + '.' + bare.slice(last + 1))
  return same ? (three ? [whole] : []) : mixed || !three ? [broken] : [whole, broken]
}

// ------------------------------------------------------------------ rows
// The words that tell a row from the others: those on its line, or else the text above.
export function rowOf(view, control) {
  const words = line => line.text.replace(/\uE004\([^)]*\)/g, '').replace(/(\uE000\uE001)(\[.\]|\(.\)|\[[^\]]*\]|[^\uE000|]*)/g, ' ').replace(/[\uE000-\uE004]/g, '')
    .split(' | ').map(part => part.replace(/\s+/g, ' ').trim()).filter(part => /[\p{L}\p{N}]/u.test(part))
  const { region } = view.lines[control.line]
  for (let i = control.line; i >= 0 && i > control.line - 12 && view.lines[i].region === region; i--) {
    const found = words(view.lines[i])
    if (found.length) return found
  }
  return []
}
