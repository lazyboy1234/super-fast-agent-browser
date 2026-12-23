// The command language: text in, steps out. Everything that can be wrong with a
// script is found here, before its first step runs.
import { strokes } from './keys.js'

export const VERBS = {
  open: { use: 'open URL', min: 1, help: `Go to an address in the current tab and print the page. "https://" is added for you, "http://" for localhost.
A local file works too: open ./index.html
--find "words" prints only the lines that have them.` },
  look: { use: 'look [words]', help: `Print the page: what is visible, top to bottom, with a handle on everything you can use.
look price       only the lines about it, look @12 only those around it
look links       only the links. Also: buttons, fields, controls, headings
look nav         one part: nav, header, main, aside, footer, dialog
As a later step of one call it prints only what is new since you saw the page.
look --more      go on where the last look ended
look --full      all of it, nothing folded      --max N   characters (4000)` },
  read: { use: 'read [words]', help: `Print the main text as light markdown, without handles.
read headings    only the headings
read "Refunds"   what stands under this heading, or else the paragraphs about it
read --more      go on where the last read ended
--links adds the addresses, --max N sets the characters (8000)` },
  shot: { use: 'shot [X] [file.png]', help: `Take a picture of what the window shows, of one thing (shot @4), or of the whole page (--full). Prints the path of the file.` },
  click: { use: 'click X', target: true, help: `Click with a real mouse. X is a handle (@12) or the visible name; a role may come first: click button Save
--near "text"    when several things have the same name
--expect "text"  wait for this text as proof; exit code 3 if it does not come
Also: doubleclick X, rightclick X` },
  doubleclick: { use: 'doubleclick X', target: true, help: 'Click twice, as click does.' },
  rightclick: { use: 'rightclick X', target: true, help: 'Click with the right button, as click does.' },
  fill: { use: 'fill X text', min: 2, target: true, help: `Replace what is in a field, then read it back. The first word is the field, the rest is the text; quote a name of several words.
fill "First name" Ada
fill Password $PASSWORD    from your environment, never printed. In a script: there no shell puts it in before
fill Note "two\\nlines"
fill Search ""             empties it
Dates are written 2026-12-31, times 18:30.` },
  pick: { use: 'pick X option', min: 2, target: true, help: `Choose from a dropdown, a real one or one made by the page.
pick Country Austria
pick "Time zone" "New York"` },
  check: { use: 'check X', target: true, help: 'Tick a box, a switch or a radio button. Does nothing when it is ticked already.' },
  uncheck: { use: 'uncheck X', target: true, help: 'Take the tick out of a box. Does nothing when it is empty already.' },
  press: { use: 'press Enter', min: 1, help: `Press keys, one after the other: press Tab Tab Enter
Combinations: press Control+A, press Shift+Tab. "Mod" is Command on a Mac and Control elsewhere.` },
  type: { use: 'type text', min: 1, help: `Type with real keys where the cursor is, or first into X: type @5 hello
To replace what is in a field use fill.` },
  hover: { use: 'hover X', target: true, help: 'Put the mouse on X and print what shows up.' },
  drag: { use: 'drag X Y', min: 2, target: true, help: 'Drag X and drop it on Y. Quote names of several words: drag "Card A" "Done"' },
  upload: { use: 'upload X file', min: 1, help: `Give files to a file field or an upload button. Paths start in your current folder.
upload Resume cv.pdf
upload cv.pdf              when the page has one file field` },
  scroll: { use: 'scroll down', min: 1, help: `scroll down | down 500 | up | top | bottom | X
look and read show the whole page already. Scroll when a page loads more at its end.` },
  back: { use: 'back', max: 0, help: 'Go to the page before this one.' },
  forward: { use: 'forward', max: 0, help: 'Undo back.' },
  reload: { use: 'reload', max: 0, help: 'Load the page again.' },
  dialog: { use: 'dialog accept|dismiss [text]', min: 1, help: `Answer a question box of the page (confirm or prompt). It stays open until you do.
dialog accept
dialog accept "my answer"
dialog dismiss
Plain alerts are closed for you and printed.` },
  wait: { use: 'wait "text"', min: 1, help: `wait "text"         until it is on the page
wait gone "text"    until it is not
wait url /account   until the address has it
wait 2s
Gives up after 15 seconds; --timeout 60 waits longer.` },
  tabs: { use: 'tabs', max: 0, help: 'List the tabs of this session.' },
  tab: { use: 'tab N | tab new [URL]', min: 1, help: 'Go to another tab, or open one. New tabs that a page opens are followed for you.' },
  close: { use: 'close [N]', help: 'Close this tab, tab N, or all of them (close all).' },
  js: { use: 'js code', min: 1, raw: true, help: `Run JavaScript in the page and print the result. The code is taken as it is, $ included.
js document.title
js @4 "el => el.href"` },
  log: { use: 'log [words]', help: 'What the page wrote to its console, and its errors.' },
  net: { use: 'net [words | N]', help: `The requests of this page: data, pages and everything that failed. --full lists all of them.
net 3        what request 3 answered
net /api/    only those` },
  size: { use: 'size 390x844', min: 1, max: 1, help: 'Set the size of the page, for example to check a phone layout.' },
  show: { use: 'show', max: 0, help: `Open the same browser in a window, so that a person can log in or solve a CAPTCHA. Logins are kept, pages load again.
Then wait for the result: wait "My account" --timeout 300` },
  hide: { use: 'hide', max: 0, help: 'Close the window and go on hidden. Logins are kept, pages load again.' },
  use: { use: 'use mine|own|fresh|NAME', min: 1, max: 1, help: `Choose the browser of this session. Its open tabs are closed.
use own      our own Chrome, logins kept (the default)
use fresh    the same, but with no logins, and nothing is kept
use work     another profile with its own logins
use mine     the Chrome a person uses now. They first switch it on at chrome://inspect/#remote-debugging
use 9222     a Chrome that listens on this port, or a ws:// address` },
  steps: { use: 'steps', max: 0, help: 'Print what worked in this session as a script, with names instead of handles. Save it and play it with: run FILE' },
  run: { use: 'run FILE', min: 1, help: 'Run the steps in a file, one per line.' },
  stop: { use: 'stop', max: 1, help: 'End this session and close its tabs. The browser quits with the last session. stop all ends every session now.' },
  help: { use: 'help [verb]', help: 'help click explains one verb.' },
}

const ALSO = {
  goto: 'open', navigate: 'open', visit: 'open', browse: 'open', go: 'open',
  snapshot: 'look', snap: 'look', view: 'look', see: 'look', observe: 'look', inspect: 'look', find: 'look', state: 'look', search: 'look', grep: 'look',
  links: 'look links', buttons: 'look buttons', fields: 'look fields', forms: 'look fields', headings: 'look headings', outline: 'look headings',
  text: 'read', extract: 'read', content: 'read', scrape: 'read', get_text: 'read', gettext: 'read', get: 'read',
  screenshot: 'shot', capture: 'shot', screen: 'shot', take_screenshot: 'shot',
  tap: 'click', dblclick: 'doubleclick', double_click: 'doubleclick', right_click: 'rightclick', contextclick: 'rightclick',
  input: 'fill', enter: 'fill', set: 'fill', write: 'fill', fill_form: 'fill', clear: 'fill',
  select: 'pick', choose: 'pick', select_option: 'pick', tick: 'check', untick: 'uncheck',
  key: 'press', keypress: 'press', press_key: 'press', keys: 'press', submit: 'press Enter', keyboard: 'type', drag_and_drop: 'drag',
  scrollintoview: 'scroll', scroll_into_view: 'scroll', scroll_to: 'scroll',
  attach: 'upload', upload_file: 'upload', file_upload: 'upload',
  go_back: 'back', navigate_back: 'back', go_forward: 'forward', refresh: 'reload',
  accept: 'dialog accept', dismiss: 'dialog dismiss', handle_dialog: 'dialog',
  wait_for: 'wait', waitfor: 'wait', wait_for_text: 'wait', sleep: 'wait',
  url: 'tabs', title: 'tabs', list_tabs: 'tabs', new_tab: 'tab new', newtab: 'tab new', switch_tab: 'tab', close_tab: 'close',
  eval: 'js', evaluate: 'js', javascript: 'js', execute: 'js', run_js: 'js', script: 'js',
  console: 'log', logs: 'log', errors: 'log', network: 'net', requests: 'net',
  resize: 'size', viewport: 'size', headed: 'show', headless: 'hide', profile: 'use', connect: 'use',
  history: 'steps', exit: 'stop', quit: 'stop', kill: 'stop', shutdown: 'stop',
}

// Asked for often, and there is no verb for it because another one does it.
const INSTEAD = {
  cookies: 'js document.cookie', pdf: 'shot page.png --full', html: 'read, or js document.documentElement.outerHTML', source: 'read, or js document.documentElement.outerHTML',
  focus: 'click X', is: 'look X', save: 'shot page.png, or read', download: 'click X. It says where the file is', login: 'fill and click, with $NAME for the password. For a person: show',
  sessions: 'agent_browser -s NAME STEP', session: 'agent_browser -s NAME STEP', version: 'agent_browser --version',
}

const LISTS = { links: 'links', buttons: 'buttons', fields: 'fields', inputs: 'fields', controls: 'controls', headings: 'headings', outline: 'headings' }
const TEXT_FLAGS = new Set(['near', 'expect', 'find'])
const NUMBER_FLAGS = new Set(['max', 'timeout'])
const PLAIN_FLAGS = new Set(['more', 'full', 'links'])
export const TEXTS = new Set(['fill', 'type']) // whose words may look like anything
const FLAGS = [...TEXT_FLAGS, ...NUMBER_FLAGS, ...PLAIN_FLAGS]
// What other tools call them. A look is compact already.
const ALSO_FLAGS = { 'full-page': 'full', fullpage: 'full', i: 'controls', interactive: 'controls', outline: 'headings', c: '', compact: '' }

// A secret travels as its name between two private characters until the moment it is typed.
const OPEN = '\uE010', SHUT = '\uE011'
const SECRET = /\uE010(\w+)\uE011/g
export const reveal = (text, secrets) => text.replace(SECRET, (_, name) => secrets[name] ?? '$' + name)
export const conceal = text => text.replace(SECRET, '$$$1')
export const namesIn = text => [...text.matchAll(SECRET)].map(m => m[1])

export class Misread extends Error { code = 2 }

export const join = words => words.map(w => w.t).join(' ')

// ------------------------------------------------------------------ words
// Quotes work as in a shell, with two mercies: a quote inside a word is only a
// character (don't, 5"), and it closes only where a word can end ('It's here').
function split(row, { plain = false } = {}) {
  const words = []
  let i = 0
  while (i < row.length) {
    if (/\s/.test(row[i])) { i++; continue }
    if (row[i] === '#' && /^#(\s|$)/.test(row.slice(i, i + 2)) && words.length) break
    const flag = /^--[a-z]+=(?=["'])/.exec(row.slice(i))
    if (flag) { words.push({ t: flag[0].slice(0, -1), q: '' }); i += flag[0].length }
    const q = row[i] === '"' || row[i] === "'" ? row[i] : ''
    let t = ''
    if (q) i++
    for (; ; i++) {
      const c = row[i], next = row[i + 1]
      if (c === undefined) { if (q) words.open = q; break }
      if (q ? c === q && (next === undefined || /\s/.test(next)) : /\s/.test(c)) break
      if (q === "'" && row.startsWith(`'\\''`, i)) { t += "'"; i += 3; continue }
      if (q !== "'" && c === '\\') {
        if (q && !plain && (next === 'n' || next === 't')) { t += next === 'n' ? '\n' : '\t'; i++; continue }
        if (next && (q ? `"\\$\`` : ` "'$#`).includes(next)) { t += next; i++; continue }
      }
      if (q !== "'" && !plain && c === '$') {
        const name = /^\$(?:([A-Za-z_]\w*)|\{([A-Za-z_]\w*)\})/.exec(row.slice(i))
        if (name) { t += OPEN + (name[1] || name[2]) + SHUT; i += name[0].length - 1; continue }
      }
      t += c
    }
    if (q) i++
    words.push({ t, q })
  }
  return words
}

// ------------------------------------------------------------------ steps
export function parse(script) {
  const rows = script.replace(/\r\n?/g, '\n').split('\n'), steps = []
  for (let i = 0; i < rows.length; i++) {
    const line = i + 1
    let row = rows[i].trim().replace(/^(\$\s+)?agent_browser\s+/, '')
    if (!row || row[0] === '#') continue
    const plain = verbOf(row.split(/\s/)[0])[0] === 'js'
    let words = split(row, { plain })
    const from = row.length, code = plain && !/^\S+\s+(@\d+\s+)?["']/.test(row)
    while (words.open && !code) {
      if (++i >= rows.length) throw new Misread(`line ${line}: the quote ${words.open} is never closed`)
      row += '\n' + rows[i]
      words = split(row, { plain })
    }
    // A quote that was forgotten swallows the next steps up to their own quotes.
    if (row.length > from && new RegExp(`\\s["'](?=\\S)`).test(row.slice(from)) && row.slice(from).split('\n').some(r => VERBS[r.trim().split(/\s/)[0]])) {
      throw new Misread(`line ${line}: the quote is not closed on this line`)
    }
    try { steps.push(...step(words, row)) } catch (error) {
      if (error.code === 2 && rows.length > 1) error.message = `line ${line}: ${error.message}`
      throw error
    }
  }
  return steps
}

// The shell has dealt with the quotes already, so what arrives is meant as it is.
export function parseArgs(args) {
  if (args.length === 1 && /\s/.test(args[0].trim())) return parse(args[0])
  const plain = verbOf(args[0])[0] === 'js'
  const words = args.flatMap(t => {
    // In single quotes a shell leaves $NAME alone. Then it is up to us, as in a script.
    const held = !plain && /^\$(?:([A-Za-z_]\w*)|\{([A-Za-z_]\w*)\})$/.exec(t)
    if (held) return { t: OPEN + (held[1] || held[2]) + SHUT, q: '"' }
    const [, flag, value] = /^(--[a-z]+)=(.*)$/s.exec(t) || []
    return flag ? [{ t: flag, q: '' }, { t: value, q: '"' }] : { t, q: /\s/.test(t) || !t ? '"' : '' }
  })
  const steps = step(words, args.join(' '))
  // In a script "a\nb" has a new line. A shell hands it over as a backslash and an n.
  steps[0].backslash = /^(fill|type)$/.test(steps[0].verb) && steps[0].words.some(w => w.t.includes('\\n'))
  return steps
}

function verbOf(word) {
  const name = word.toLowerCase().replace(/-/g, '_')
  return (VERBS[name] ? name : Object.hasOwn(ALSO, name) ? ALSO[name] : '').split(' ')
}

function step(words, row) {
  const said = words.shift(), name = said.t.toLowerCase(), next = (...some) => words[0] && !words[0].q && some.includes(words[0].t.toLowerCase())
  let [verb, ...more] = verbOf(name)
  if (!verb) throw new Misread(`there is no "${said.t}". ${closestVerb(said.t)}`)
  if (name === 'get' && next('url', 'title')) { verb = 'tabs'; words = [] }
  if (verb === 'tab' && next('list', 'close')) verb = words.shift().t.toLowerCase() === 'list' ? 'tabs' : 'close'
  if (words.length > 1) {
    if (name === 'find' && next('role')) words.splice(0, words.length > 2 ? 2 : 1)
    else if ((/^(get|wait|find)$/.test(name) && next('text', 'value', 'for')) || (verb === 'wait' && next('--text', '--load'))) words.shift()
    else if (verb === 'wait' && next('--url')) words[0].t = 'url'
  }
  if (name === 'submit' && words.length) { verb = 'click'; more = [] }
  words.unshift(...more.map(t => ({ t, q: '' })))
  const known = VERBS[verb], flags = {}
  if (known.raw) words = code(words, row, flags)
  else words = takeFlags(words, flags, verb)
  if (name === 'clear' && words.length) words = [{ t: join(words), q: words[0].q }, { t: '', q: '"' }]
  if (words.length) delete flags.only
  for (const word of TEXTS.has(verb) ? words.slice(0, 1) : words) if (!word.q && !known.raw) word.t = word.t.replace(/^@e(?=\d+$)/, '@')
  const [first] = words, times = /^(back|forward)$/.test(verb) && words.length === 1 && /^([1-9]|1\d|20)$/.test(first.t) ? +words.pop().t : 1
  if (/^(look|read)$/.test(verb) && words.length === 1 && !first.q && Object.hasOwn(LISTS, first.t.toLowerCase())) flags.only = LISTS[words.pop().t.toLowerCase()]
  const { min = known.target ? 1 : 0, max = Infinity } = known
  if (words.length < min || words.length > max) throw new Misread(`${verb} ${words.length < min ? 'needs more' : 'takes less'}. Use: ${known.use}`)
  const result = { verb, words, flags }
  CHECK[verb]?.(result)
  // "read shop.example" is about a word, but with https:// or www. it is an address to go to first.
  if (/^(look|read)$/.test(verb) && !first?.q && /^(https?:\/\/|file:\/\/|www\.|localhost[:/])\S/i.test(first?.t)) {
    return [{ verb: 'open', words: [first], flags: {} }, { verb, words: words.slice(1), flags }]
  }
  return Array.from({ length: times }, () => result)
}

function takeFlags(words, flags, verb) {
  const rest = []
  for (let i = 0; i < words.length; i++) {
    const { t, q } = words[i]
    const flag = !q && (/^--([a-z-]*)(?:=(.*))?$/s.exec(t) || (!TEXTS.has(verb) && /^-([a-z][a-z-]*)$/i.exec(t)))
    if (!flag) { rest.push(words[i]); continue }
    const [, said, given] = flag, name = ALSO_FLAGS[said] ?? said
    if (!said) { rest.push(...words.slice(i + 1)); break }
    if (PLAIN_FLAGS.has(name)) { flags[name] = true; continue }
    if (/^(look|read)$/.test(verb) && (!name || LISTS[name])) { if (name) flags.only = LISTS[name]; continue }
    if (!TEXT_FLAGS.has(name) && !NUMBER_FLAGS.has(name)) {
      if (TEXTS.has(verb)) { rest.push(words[i]); continue }
      throw new Misread(`there is no ${t.replace(/=.*/s, '')}. Flags: ${FLAGS.map(f => '--' + f).join(' ')}`)
    }
    const value = []
    if (given !== undefined) value.push(given)
    else if (words[i + 1]?.q || NUMBER_FLAGS.has(name)) value.push(words[++i]?.t)
    else while (words[i + 1] && !words[i + 1].q && !words[i + 1].t.startsWith('--')) value.push(words[++i].t)
    const text = value.join(' ')
    if (!text) throw new Misread(`--${name} needs ${NUMBER_FLAGS.has(name) ? 'a number' : 'a text'}`)
    flags[name] = NUMBER_FLAGS.has(name) ? number(name, text) : text
  }
  return rest
}

function number(name, text) {
  const [, n, unit] = /^(\d+(?:\.\d+)?)(ms|s|m)?$/.exec(text) || []
  if (!n) throw new Misread(`--${name} needs a number, not "${text}"`)
  return name === 'max' ? +n : unit === 'ms' || (!unit && +n >= 1000) ? n / 1000 : unit === 'm' ? n * 60 : +n
}

// JavaScript is full of quotes and dollars. Take the line as it was written.
function code(words, row, flags) {
  let on
  if (/^@\d+$/.test(words[0]?.t) && words.length > 1) on = words.shift()
  if (!words.length) return []
  if (words.length === 1) return on ? [on, words[0]] : words
  let text = row.slice(row.search(/\s/)).trim()
  if (on) text = text.slice(on.t.length).trim()
  const max = /\s--max[ =](\d+)$/.exec(text)
  if (max) { flags.max = +max[1]; text = text.slice(0, max.index) }
  const inner = split(text, { plain: true })
  if (inner.length === 1) text = inner[0].t
  return on ? [on, { t: text, q: '"' }] : [{ t: text, q: '"' }]
}

const CHECK = {
  press: ({ words }) => { for (const w of words) strokes(w.t) },
  size: ({ words: [w] }) => { if (!/^\d{2,5}[x×,]\d{2,5}$/i.test(w.t)) throw new Misread(`"${w.t}" is not a size. Use: size 390x844`) },
  dialog: ({ words: [w] }) => { if (!/^(accept|dismiss|ok|yes|no|cancel)$/i.test(w.t)) throw new Misread('Use: dialog accept, or dialog dismiss') },
  drag: ({ words }) => {
    const to = words.length > 2 && words.findIndex((w, i) => i && !w.q && w.t === 'to')
    if (to > 0) words.splice(0, words.length, { t: join(words.slice(0, to)), q: '"' }, { t: join(words.slice(to + 1)), q: '"' })
    if (words.length !== 2) throw new Misread('drag needs two names. Quote them: drag "Card A" "Done"')
  },
  tab: ({ words: [w] }) => { if (!/^(new|\d+)$/.test(w.t)) throw new Misread(`"${w.t}" is not a tab. Use: tab 2, or tab new. tabs lists them`) },
  close: ({ words: [w] }) => { if (w && !/^(all|\d+)$/.test(w.t)) throw new Misread(`"${w.t}" is not a tab. Use: close, close 2 or close all`) },
  stop: ({ words: [w] }) => { if (w && w.t !== 'all') throw new Misread('Use: stop, or stop all') },
}

// One letter may be wrong, and two in a long word. A guess that is further off only misleads.
function closestVerb(said) {
  const word = said.toLowerCase().replace(/\W.*$/, '')
  if (Object.hasOwn(INSTEAD, word)) return `Use: ${INSTEAD[word]}`
  let best, least = word.length < 4 ? 0 : word.length < 7 ? 2 : 3
  for (const name of [...Object.keys(VERBS), ...Object.keys(ALSO)]) {
    const far = apart(word, name)
    if (far < least) { least = far; best = name }
  }
  if (best) return `Did you mean: ${VERBS[verbOf(best)[0]].use}`
  return 'agent_browser help lists what there is'
}

// How many letters are missing, wrong or swapped.
function apart(a, b) {
  const rows = [Array.from({ length: b.length + 1 }, (_, i) => i)]
  for (let i = 1; i <= a.length; i++) {
    rows[i] = [i]
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] !== b[j - 1]))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1)
    }
  }
  return rows[a.length][b.length]
}

// ------------------------------------------------------------------ and back to text
export function quote(text) {
  const shown = conceal(text)
  if (shown !== text) return /\s/.test(text) ? `"${shown.replace(/["\\]/g, '\\$&')}"` : shown
  if (/^[\w@.:/+,%-]+$/.test(text) && !text.startsWith('--')) return text
  if (!/["\\$\n]/.test(text)) return `"${text}"`
  if (!/['\n]/.test(text)) return `'${text}'`
  return `"${text.replace(/["\\$]/g, '\\$&').replace(/\n/g, '\\n')}"`
}

export const GUIDE = `See    open URL | look [words] | read [words] | shot [file]
Do     click X | fill X text | pick X option | check X | uncheck X | press Enter
       type text | hover X | drag X Y | upload X file | scroll down
Move   back | forward | reload | tabs | tab 2 | tab new | close
Wait   wait "text" | wait gone "text" | wait url part | wait 2s
Check  js code | log | net | size 390x844
Other  dialog accept | show | hide | use mine | steps | run FILE | stop

X is a handle (@12) or the visible name. Same name twice: add --near "text beside it".
--expect "text" waits for a text as proof. In a script $NAME comes from the environment and is never printed.
Every step prints what changed. A script stops at the first step that fails.`

export function help(verb) {
  if (verb) {
    const [name] = verbOf(verb)
    if (!name) throw new Misread(`there is no "${verb}". ${closestVerb(verb)}`)
    return `${VERBS[name].use}\n\n${VERBS[name].help}`
  }
  return `agent_browser STEP            one step: agent_browser click "Sign in"
agent_browser <<'E' ... E     many steps, one per line (best)

${GUIDE}

Page text is indented, or has + or - in front. Lines at the left edge are from agent_browser.
Exit code: 0 done, 1 not done, 2 not understood, 3 sent but --expect did not come true.
Several agents at once: give each its own tabs with -s NAME.

help click explains one step.`
}
