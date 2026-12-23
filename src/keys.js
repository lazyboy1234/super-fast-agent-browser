// "Control+Shift+K" -> the key events a real keyboard sends.
const NAMED = {
  enter: ['Enter', 13, '\r'], tab: ['Tab', 9], escape: ['Escape', 27], esc: ['Escape', 27], space: [' ', 32, ' ', 'Space'],
  backspace: ['Backspace', 8], delete: ['Delete', 46], insert: ['Insert', 45], home: ['Home', 36], end: ['End', 35],
  pageup: ['PageUp', 33], pagedown: ['PageDown', 34], arrowleft: ['ArrowLeft', 37], arrowup: ['ArrowUp', 38],
  arrowright: ['ArrowRight', 39], arrowdown: ['ArrowDown', 40], left: ['ArrowLeft', 37], up: ['ArrowUp', 38],
  right: ['ArrowRight', 39], down: ['ArrowDown', 40], return: ['Enter', 13, '\r'],
}
for (let i = 1; i <= 12; i++) NAMED['f' + i] = ['F' + i, 111 + i]

const MODIFIERS = {
  alt: ['Alt', 18, 1], option: ['Alt', 18, 1], control: ['Control', 17, 2], ctrl: ['Control', 17, 2],
  meta: ['Meta', 91, 4], cmd: ['Meta', 91, 4], command: ['Meta', 91, 4], shift: ['Shift', 16, 8],
}
const MAC = process.platform === 'darwin'
MODIFIERS.mod = MAC ? MODIFIERS.meta : MODIFIERS.control
const HYPHEN = new RegExp(`(?<=^|[+-])(${Object.keys(MODIFIERS).join('|')})-(?=.)`, 'gi') // ctrl-a

// Where each sign sits on a US keyboard. Without this "(" would arrive as ArrowDown.
const SIGNS = {
  ';': ['Semicolon', 186], '=': ['Equal', 187], ',': ['Comma', 188], '-': ['Minus', 189], '.': ['Period', 190], '/': ['Slash', 191],
  '`': ['Backquote', 192], '[': ['BracketLeft', 219], '\\': ['Backslash', 220], ']': ['BracketRight', 221], "'": ['Quote', 222], ' ': ['Space', 32],
}
const UPPER = '~!@#$%^&*()_+{}|:"<>?', LOWER = '`1234567890-=[]\\;\',./'
// macOS menus turn these into edits. A synthetic key has no menu, so say it outright.
const EDITS = { a: 'selectAll', c: 'copy', v: 'paste', x: 'cut', z: 'undo' }

export function strokes(said) {
  const combo = said.replace(HYPHEN, '$1+')
  const parts = combo === '+' ? ['+'] : combo.split('+').map((p, i, all) => p === '' && i === all.length - 1 ? '+' : p).filter(Boolean)
  const last = parts.pop()
  const held = parts.map(p => MODIFIERS[p.toLowerCase()] || fail(p))
  const only = MODIFIERS[last.toLowerCase()]
  const events = []
  let modifiers = 0
  for (const [key, code, bit] of only ? [...held, only] : held) {
    modifiers |= bit
    events.push({ type: 'rawKeyDown', key, code: key + 'Left', windowsVirtualKeyCode: code, modifiers })
  }
  if (!only) {
    const named = NAMED[last.toLowerCase()]
    if (!named && [...last].length > 1) fail(last)
    const [key, number, char, code = key] = named || character(last, modifiers)
    if (!named && key !== character(last, 1)[0]) modifiers |= 8
    const text = modifiers & 7 ? undefined : char
    const edit = MAC && modifiers === 4 && EDITS[key]
    const event = { key, code, windowsVirtualKeyCode: number, modifiers }
    events.push({ type: text ? 'keyDown' : 'rawKeyDown', text, unmodifiedText: text, commands: edit ? [edit] : undefined, ...event }, { type: 'keyUp', ...event })
  }
  for (const [key, code, bit] of (only ? [...held, only] : held).reverse()) {
    modifiers &= ~bit
    events.push({ type: 'keyUp', key, code: key + 'Left', windowsVirtualKeyCode: code, modifiers })
  }
  return events
}

// "a" and "A" are the same key. Control+A is a small "a", as on a real keyboard.
function character(typed, modifiers) {
  const at = UPPER.indexOf(typed), low = at < 0 ? typed.toLowerCase() : LOWER[at]
  const raised = modifiers & 8 || (typed !== low && !modifiers)
  const char = !raised ? low : LOWER.includes(low) ? UPPER[LOWER.indexOf(low)] : low.toUpperCase()
  if (/^[a-z]$/.test(low)) return [char, low.toUpperCase().charCodeAt(0), char, 'Key' + low.toUpperCase()]
  if (/^\d$/.test(low)) return [char, low.charCodeAt(0), char, 'Digit' + low]
  const [code, number] = SIGNS[low] || ['', 0]
  return [char, number, char, code]
}

function fail(name) {
  throw Object.assign(new Error(`no key called "${name}". Try Enter, Tab, Escape, ArrowDown, PageDown, Control+A`), { code: 2 })
}
