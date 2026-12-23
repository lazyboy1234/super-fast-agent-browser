// This file runs inside the page, in a world of its own that the site cannot see.
// It reads a page the way a person does: what is visible, top to bottom, each
// thing once, with a mark on everything you can use.
(() => {
  // An element with the id "ab" answers to that name too.
  if (Object.hasOwn(globalThis, 'ab')) return

  // Private characters that never appear in real text. Node turns them into output.
  // OURS stands before a word in brackets that is ours, like (open), so that it never passes for the page's.
  const MARK = '\uE000', END = '\uE001', FRAME = '\uE002', SEP = '\uE003', OURS = '\uE004'
  const HELD = OURS + OURS // ends a cell of a table that must not vanish when the picture or the link in it is left out
  const CLOSING = /^[,.;:!?)\]}>»”’"'/–-]/
  const ONE_LINE = 320 // letters
  const ONE_ROW = 72 // pixels
  const NAME = 80 // letters
  const PICTURE = /^(svg|img)$/i
  const FILLED = /^(text|combo|select|slider|file|check|radio)$/ // kinds that hold a value

  const SKIP = new Set('SCRIPT STYLE NOSCRIPT TEMPLATE HEAD META LINK BASE TITLE DATALIST MAP OBJECT EMBED COLGROUP'.split(' '))
  const KIND = {
    button: 'button', link: 'link', tab: 'tab', checkbox: 'check', switch: 'check', menuitemcheckbox: 'check',
    radio: 'radio', menuitemradio: 'radio', option: 'item', menuitem: 'item', treeitem: 'item',
    textbox: 'text', searchbox: 'text', spinbutton: 'text', combobox: 'combo', slider: 'slider',
  }
  const USABLE = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=option],[role=combobox],[role=textbox],[contenteditable=""],[contenteditable=true],[onclick]'
  const HEADING = 'h1,h2,h3,h4,h5,h6'
  const LOADING = /^(loading|please wait|one moment)[\s.…]*$|^(loading|please wait|processing|searching|saving|submitting|one moment)\b.{0,24}(\.{2,}|…)$/i

  // A form and a document answer to the names of the fields and pictures in them before anything else: with
  // <input name=children> in it, form.children is that input. So read those two through here. What comes back
  // is for reading only: the browser does not take it for the form.
  const owned = new WeakMap()
  function own(el) {
    if (owned.has(el)) return owned.get(el)
    if (!/^HTML(Form|Document)/.test(el?.[Symbol.toStringTag])) return el
    const kind = Object.getPrototypeOf(el)
    const plain = new Proxy(kind, { get(_, name) { const value = Reflect.get(kind, name, el); return typeof value === 'function' ? value.bind(el) : value } })
    owned.set(el, plain).set(plain, plain)
    return plain
  }
  // The first document of a new window gives its world to the page that follows, so ask each time.
  const page = () => own(document)
  const docOf = el => own(own(el).ownerDocument)

  // ---------------------------------------------------------------- handles
  const ids = new WeakMap(), elements = new Map()
  let nextId = 1
  const idOf = el => {
    let id = ids.get(el)
    if (!id) { id = nextId++; ids.set(el, id); elements.set(id, new WeakRef(el)) }
    return id
  }
  const elOf = id => elements.get(id)?.deref()
  // Of a thing that had others of its name beside it: its row, and what such a row looks like.
  const rowBoxes = new WeakMap(), rowShapes = new Map()

  // ---------------------------------------------------------------- small reads
  // Not on the page for a person: our own marks, control characters, text direction tricks, invisible signs.
  const clean = text => text.replace(/[\0-\x08\x0e-\x1f\x7f-\x9f\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff\uE000-\uE004]/g, '')
  const squash = text => clean(text).replace(/\s+/g, ' ').trim()
  const attr = (el, name) => { const value = own(el).getAttribute(name); return value ? squash(value) : '' }
  const role = el => attr(el, 'role').split(' ')[0].toLowerCase()
  const words = el => squash(own(el).innerText ?? own(el).textContent ?? '')
  const cut = (text, max) => text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text
  const letters = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  const childrenOf = el => [...own(el).children]
  // Only a component is a host: a link that was taken out of the page is its own root, and its `host` is a web address.
  const hostOf = node => { const root = own(own(node).getRootNode()); return (root.nodeType === 11 && root.host) || null }
  const parentOf = el => own(el).assignedSlot || own(el).parentElement || hostOf(el)
  const holds = (outer, inner) => { for (let n = inner; n; n = parentOf(n)) if (n === outer) return true; return false }
  const editable = el => own(el).matches('[contenteditable]:not([contenteditable=false])')
  const off = el => own(el).matches(':disabled') || attr(el, 'aria-disabled') === 'true'

  function childNodes(node) {
    const el = own(node)
    if (el.shadowRoot) return el.shadowRoot.childNodes
    if (el.tagName === 'SLOT') {
      const given = el.assignedNodes({ flatten: true })
      if (given.length) return given
    }
    if (el.tagName === 'DETAILS' && !el.open) return [...el.children].filter(c => c.tagName === 'SUMMARY').slice(0, 1)
    return el.childNodes
  }

  function insideDocument(frame) {
    try { return own(frame.contentDocument)?.body ? frame.contentDocument : null } catch { return null }
  }

  // Everything that matches, also inside components and frames of the same site.
  function every(selector, root = document) {
    const found = [...own(root).querySelectorAll(selector)]
    for (const el of own(root).querySelectorAll('*')) {
      const inner = own(el).shadowRoot || (el.tagName === 'IFRAME' && insideDocument(el))
      if (inner) found.push(...every(selector, inner))
    }
    return found
  }

  function focused() {
    let el = page().activeElement
    for (let inner; (inner = (own(el)?.shadowRoot || (el?.tagName === 'IFRAME' && own(insideDocument(el))))?.activeElement);) el = inner
    return el
  }

  // A code block as it stands. innerText leaves out what is in a component or not drawn yet, like the far end
  // of long code. The bar beside the code, with the button that copies it, is not code.
  function verbatim(pre) {
    let text = ''
    const has = (node, what) => own(node).matches(what) || own(node).querySelector(what), marked = has(pre, 'code')
    const go = (node, inCode) => {
      if (node.nodeType === 3) { text += node.data; return }
      const tag = own(node).tagName
      if (tag === 'BR') { text += '\n'; return }
      if (!tag || SKIP.has(tag) || attr(node, 'aria-hidden') === 'true') return
      const { display, visibility, position, cssFloat } = getComputedStyle(node)
      if (display === 'none' || visibility === 'hidden') return
      const inside = inCode || tag === 'CODE', beside = (marked && !inside) || cssFloat !== 'none' || /absolute|fixed|sticky/.test(position)
      if (beside && !has(node, 'code') && has(node, 'button, [role=button]')) return
      const apart = !/^(inline|contents|ruby|table-cell)/.test(display) && text && !text.endsWith('\n')
      if (apart) text += '\n'
      const from = text.length
      if (tag === 'IFRAME') { const inner = insideDocument(node); if (inner) go(own(inner).body, inside) } else childNodes(node).forEach(kid => go(kid, inside))
      if (display === 'table-cell') text += '\t'
      else if (!/^(inline|contents|ruby)/.test(display) && text.length > from && !text.endsWith('\n')) text += '\n'
    }
    childNodes(pre).forEach(kid => go(kid, own(pre).tagName === 'CODE'))
    return text
  }

  // ---------------------------------------------------------------- names
  const lettered = text => /[\p{L}\p{N}]/u.test(text)
  // What has display: contents, like every slot, has no box, and the browser says it cannot be seen.
  const isSeen = el => own(el).checkVisibility({ visibilityProperty: true }) || (getComputedStyle(el).display === 'contents' && isSeen(parentOf(el)))

  // The words of a label before its field, and what is seen of it behind the field. Also those that a component
  // is given from outside. A star or a copy that is kept from screen readers counts only when there is nothing else.
  function wordsIn(el, control, ways = [false, true]) {
    const seen = isSeen(el)
    let text, i
    const go = all => node => {
      if (node === control) i = 1
      if (node.nodeType === 3) text[i] += node.data
      if (node === control || node.nodeType !== 1 || SKIP.has(node.tagName) || /^(SELECT|TEXTAREA|SVG)$/i.test(node.tagName)) return
      if ((!all && attr(node, 'aria-hidden') === 'true') || ((seen || i) && !isSeen(node))) return
      const style = getComputedStyle(node), gap = side => /^(inline|contents|ruby)$/.test(style.display) && parseFloat(style['margin' + side]) + parseFloat(style['padding' + side]) < 3 ? '' : ' '
      text[i] += gap('Left')
      childNodes(node).forEach(go(all))
      text[i] += gap('Right')
    }
    for (const all of ways) {
      text = ['', '']
      i = 0
      childNodes(el).forEach(go(all))
      if (lettered(text.join(''))) break
    }
    return text
  }

  // Also a button with the role of a box to tick.
  const isTick = el => /^(checkbox|radio)$/.test(el.type) || /^(check|radio)$/.test(KIND[role(el)])

  const refs = (el, name) => attr(el, name).split(' ').map(id => id && own(own(el).getRootNode()).getElementById?.(id)).filter(Boolean)

  // Some scripts that check a form write "This field is required." into one more label of the field. That is no name.
  const complains = (label, el) => /[-_]error$/i.test(label.id) || !!attr(label, 'generated') || /^(alert|status)$/.test(role(label)) || refs(el, 'aria-errormessage').includes(label) || refs(el, 'aria-describedby').includes(label)
  const labelsOf = el => [...own(el).labels || []].filter(label => !complains(label, el))

  // Words beside a field that are a hint or an error, whatever they look like.
  const hintsOf = el => [...[...own(el).labels || []].filter(label => complains(label, el)), ...refs(el, 'aria-errormessage'), ...refs(el, 'aria-describedby'),
    ...[own(el).previousElementSibling, own(el).nextElementSibling].filter(one => one && isMessage(one))].map(one => squash(one.textContent)).filter(Boolean)

  // What stands before a field is its name, and what follows is a hint or an error. A box to tick has its name behind it.
  function labelOf(el) {
    const both = labelsOf(el).map(label => wordsIn(label, el)), [name, rest] = [0, 1].map(i => squash(both.map(text => text[i]).join(' ')))
    return isTick(el) || !lettered(name) ? [squash(name + ' ' + rest), ''] : [name, rest]
  }

  function labellers(el) {
    const ids = attr(el, 'aria-labelledby'), root = ids && own(own(el).getRootNode())
    return ids ? ids.split(' ').map(id => root.getElementById?.(id)).filter(Boolean) : []
  }

  const given = el => squash(labellers(el).map(one => wordsIn(one).join('')).join(' ')) || attr(el, 'aria-label')

  const tidyLabel = text => cut(text.replace(/\s*[*:]+\s*$/, '').replace(/\s*\((required|optional)\)$/i, ''), NAME)

  // The older way to build a dropdown: a box has the role, and the field is in it.
  const boxAround = el => own(el).tagName === 'INPUT' ? own(own(el).parentElement)?.closest('[role=combobox]') : null
  const holdsField = el => [...own(el).querySelectorAll('input:not([type=hidden])')].some(n => isSeen(n) && boxOf(n)?.width > 8)

  // The first of these that says something. A label that is seen comes before words for screen readers that differ.
  function fieldName(el) {
    const said = given(el), [label] = labelOf(el), labels = labelsOf(el), host = hostOf(el)
    const box = isTick(el), value = box ? attr(el, 'value') : '', outer = boxAround(el)
    const names = [
      labels.some(isSeen) && !letters(said).includes(letters(label)) && label, said, label, box && labels.map(called).find(Boolean), outer && given(outer),
      ...['placeholder', 'data-placeholder', 'title'].map(name => attr(el, name)), wordy(value) && !/^(true|false|yes)$/i.test(value) && value,
      ...host ? [given(host), ...['label', 'placeholder', 'title'].map(name => attr(host, name))] : [],
      attr(el, 'name'), attr(el, 'id'), host && attr(host, 'name'), host && attr(host, 'id'),
    ].map(name => tidyLabel(name || '')).filter(Boolean)
    return names.find(lettered) || names[0] || ''
  }

  // A closed box cuts it off.
  const isCut = (it, el) => { for (let n = parentOf(it); n && n !== el; n = parentOf(n)) if (isShut(n, getComputedStyle(n))) return true; return false }

  // What the author calls a picture or an icon.
  function called(el) {
    const said = given(el) || attr(el, 'title') || (el.tagName === 'IMG' && attr(el, 'alt'))
    if (said) return cut(said, 80)
    const image = [...own(el).querySelectorAll('img[alt]:not([alt=""]),[aria-label],[title],svg title')].find(one => isSeen(own(one).closest('svg') || one) && !isCut(one, el))
    return image ? cut(attr(image, 'alt') || attr(image, 'aria-label') || attr(image, 'title') || squash(image.textContent), 80) : ''
  }

  // Nobody called it anything. Take the best hint the markup gives, never a random id.
  const wordy = text => /\p{Ll}{3}|\p{Lu}{3}|\p{Lo}{2}/u.test(text) && !/[\da-f]{12}/i.test(text)
  const decoded = part => { try { return squash(decodeURIComponent(part)) } catch { return '' } }

  function hint(it) {
    const el = own(it), use = el.querySelector('use')
    const from = [
      use && (attr(use, 'href') || attr(use, 'xlink:href')).split('#')[1],
      attr(it, 'data-icon') || attr(el.querySelector('[data-icon]') || it, 'data-icon'),
      attr(it, 'data-testid'),
      ...[el, ...el.querySelectorAll('svg,i,span')].slice(0, 4).map(n => /(?:^|[\s_-])(?:icon|fa|lucide|bi|ti|mdi)-([a-z][a-z-]{2,})/.exec(n.getAttribute('class') || '')?.[1]),
      ...el.tagName === 'A' ? (attr(it, 'href').startsWith('#') ? [el.hash.slice(1)] : el.pathname.split('/').reverse()).map(decoded) : [],
      el.tagName === 'IMG' && decoded(el.src.split(/[?#]/)[0].split('/').pop().replace(/\.\w+$/, '')),
      attr(it, 'name'), attr(it, 'id'), el.tagName === 'A' && el.pathname === '/' && 'home',
    ].find(text => text && wordy(text))
    return from ? 'icon ' + cut(from.replace(/[-_]+/g, ' '), 30) : 'no name'
  }

  // A field that got the value of $NAME shows that name, and *** when it holds a part of the value. A page that draws
  // the field anew gives it the same name again, or puts the same boxes for a code in the same place.
  const veiled = new WeakMap(), veils = new Set()
  const markOf = el => [el.type, el.name, el.id, attr(el, 'aria-label')].join('|')
  function veil(el, { said, text }) {
    const row = [...text].length > 1 ? rowOf(el, [...text].length) : [], all = row.length ? row : [el]
    for (const v of veils) {
      for (const one of all) v.marks.delete(markOf(one))
      if (row.length && v.box === parentOf(row[0])) v.box = null
    }
    const mine = said ? { said, text: letters(text), box: row.length ? parentOf(row[0]) : null, marks: new Set(all.filter(o => o.name || o.id || attr(o, 'aria-label')).map(markOf)) } : null
    if (mine) veils.add(mine)
    for (const one of all) veiled.set(one, mine)
  }
  function veilOf(el) {
    if (!veils.size || veiled.has(el)) return veiled.get(el)
    return el.tagName === 'INPUT' && [...veils].find(v => v.marks.has(markOf(el)) || (v.box && el.value.length < 2 && holds(v.box, el)))
  }
  function valueOf(el) {
    const value = heldBy(el), over = value && value !== '***' && veilOf(el)
    return !over ? value : letters(value) === over.text ? over.said : '***'
  }

  function heldBy(el) {
    if (el.tagName === 'SELECT') return [...el.selectedOptions].map(o => squash(o.label)).join(', ')
    if (el.type === 'password') return el.value ? '***' : ''
    if (el.type === 'file') return [...el.files].map(f => f.name).join(', ')
    if (/^(INPUT|TEXTAREA)$/.test(el.tagName)) return el.value
    if (editable(el)) return words(el)
    if (el.editContext) return el.editContext.text
    return attr(el, 'aria-valuetext') || attr(el, 'aria-valuenow') || words(el)
  }

  // "#", "#top" and "javascript:" are no place. What such a link does is up to the script of the page,
  // so two of them are never the same link.
  const leads = a => a.protocol !== 'javascript:' && (a.href.split('#')[0] !== docOf(a).URL.split('#')[0] || /^#[/!]/.test(a.hash))

  // Links inside the page that are no use. "Skip to content" is drawn nowhere until the
  // keyboard gets to it. A heading that links to itself is only a heading: 'text', and the
  // little sign beside it is nothing.
  function idleLink(el, display) {
    if (el.tagName !== 'A' || !/^#./.test(attr(el, 'href'))) return ''
    const box = el.getBoundingClientRect()
    if (display !== 'contents' && ((box.width <= 1 && box.height <= 1) || box.right + scrollX <= 0 || box.bottom + scrollY <= 0)) return 'nothing'
    const heading = el.closest(HEADING), beside = heading || (el.parentElement && childrenOf(el.parentElement).some(near => own(near).matches(HEADING)))
    if (beside && !/[\p{L}\p{N}]/u.test(el.textContent)) return 'nothing'
    const target = heading && own(own(el).getRootNode()).getElementById?.(el.hash.slice(1))
    return target && (holds(target, heading) || holds(heading, target)) ? 'text' : ''
  }

  // A box over others of which only some are ticked is 'mixed', neither on nor off.
  function ticked(el) {
    const said = attr(el, 'aria-checked')
    if (el.type === 'checkbox' ? el.indeterminate : said === 'mixed' && KIND[role(el)] === 'check') return 'mixed'
    return el.type === 'checkbox' || el.type === 'radio' ? el.checked : said === 'true'
  }

  function stateOf(el) {
    const out = [], expanded = attr(el, 'aria-expanded'), current = attr(el, 'aria-current')
    if (off(el)) out.push('disabled')
    if (el.tagName === 'SUMMARY') out.push(el.parentElement?.open ? 'open' : 'closed')
    else if (expanded) out.push(expanded === 'true' ? 'open' : 'closed')
    if (attr(el, 'aria-selected') === 'true' || (current && current !== 'false')) out.push('current')
    if (attr(el, 'aria-pressed') === 'true') out.push('on')
    return out.length ? `${OURS}(${out.join(', ')})` : ''
  }

  function rangeOf(text) {
    const range = docOf(text).createRange()
    range.selectNodeContents(text)
    return range
  }
  const rectsOf = node => [...(node.nodeType === 3 ? rangeOf(node) : own(node)).getClientRects()].filter(r => r.width > 0 && r.height > 0)
  const boxOf = node => rectsOf(node).sort((a, b) => b.width * b.height - a.width * a.height)[0] || null

  // The largest thing in an element that has no box itself, like a link with display: contents. It may be bare words.
  function drawnIn(el) {
    let best = null, size = 0
    const go = node => {
      for (const kid of childNodes(node)) {
        if (kid.nodeType !== 1 && !(kid.nodeType === 3 && kid.data.trim())) continue
        const box = boxOf(kid)
        if (!box) { if (kid.nodeType === 1) go(kid) } else if (box.width * box.height > size) { best = kid; size = box.width * box.height }
      }
    }
    go(el)
    return best
  }

  const isDot = box => box.width < 2 && box.height < 2
  const isFar = box => box.right + scrollX < -3000 || box.bottom + scrollY < -3000

  // There for the keyboard and for screen readers only: no spot of it can be seen or pressed.
  function nowhere(el) {
    const part = boxOf(el) ? el : drawnIn(el), box = part && boxOf(part)
    return !box || isDot(box) || isFar(box)
  }

  // A box for screen readers: far outside the page, or cut down to a dot.
  function isAway(el, style) {
    if (!/absolute|fixed/.test(style.position)) return false
    const box = own(el).getBoundingClientRect()
    return isFar(box) || (isDot(box) && (style.overflowX !== 'visible' || style.clip !== 'auto' || style.clipPath !== 'none'))
  }
  const inAway = el => { for (let n = el; n; n = parentOf(n)) if (isAway(n, getComputedStyle(n))) return true; return false }

  const isOut = (box, win) => box.right <= 0 || box.bottom <= 0 || box.left >= win.innerWidth || box.top >= win.innerHeight

  // A drawer that waits outside the window. Nobody can scroll to what is fixed there.
  function isParked(el, style) {
    if (style.position !== 'fixed') return false
    const win = docOf(el).defaultView, box = own(el).getBoundingClientRect()
    if (!box.width || !box.height || !isOut(box, win) || own(el).getAnimations().length) return false
    for (let n = parentOf(el); n; n = parentOf(n)) {
      const { transform, filter, perspective, contain, contentVisibility, willChange } = getComputedStyle(n)
      if (transform !== 'none' || contentVisibility === 'auto' || filter !== 'none' || perspective !== 'none' || /paint|layout|strict|content/.test(contain) || /transform|filter|perspective/.test(willChange)) return false
    }
    return ![...own(el).querySelectorAll('*')].some(n => rectsOf(n).some(part => !isOut(part, win)))
  }

  // Not drawn, or kept from everybody.
  const isHidden = (el, style) => attr(el, 'aria-hidden') === 'true' || own(el).inert || style.display === 'none' || style.contentVisibility === 'hidden' ||
    (style.opacity === '0' && style.pointerEvents === 'none') || isParked(el, style)

  // Is the page still changing this about it? What fades in or unfolds begins at nothing.
  const isMoving = (el, what) => own(el).getAnimations().some(a => a.playState === 'running' && a.effect?.getKeyframes().some(frame => what in frame))

  // Kept in the page at opacity 0, like a message that waits for its turn. A part that fades in when a person scrolls
  // to it is no such thing: it stands above or below what the window shows, and was never in it at opacity 0.
  const waiting = new WeakSet()
  function isUnseen(el, style) {
    if (isMoving(el, 'opacity')) return false
    if (waiting.has(el) || /(^|[\s_-])(err|errors?|invalid|toast|snackbar|tooltip|tip|message|msg|alert|feedback|notice)([\s_-]|$)/i.test(attr(el, 'class') + ' ' + attr(el, 'id')) || /absolute|fixed/.test(style.position) || own(el).closest('[role=alert],[role=status],[role=log],[aria-live]:not([aria-live=off])')) return true
    const box = own(el).getBoundingClientRect(), high = docOf(el).defaultView.innerHeight
    const inWindow = (Math.min(box.bottom, high) - Math.max(box.top, 0)) * 3 > Math.min(box.height, high)
    if (inWindow) waiting.add(el)
    return inWindow
  }

  // A box without width or height that cuts off what is in it. A body cuts off nothing: the window scrolls instead.
  function isShut(el, style) {
    if (/^(contents|inline)$/.test(style.display)) return false
    const flat = style.transform !== 'none' && /^matrix\(([^,]+), ([^,]+), ([^,]+), ([^,]+)/.exec(style.transform)
    if ((/^0( |$)|^\S+ 0( |$)/.test(style.scale) && !isMoving(el, 'scale')) || (flat && Math.abs(flat[1] * flat[4] - flat[2] * flat[3]) < 1e-6 && !isMoving(el, 'transform'))) return true
    if ((style.overflowX === 'visible' && style.overflowY === 'visible') || /^(BODY|HTML)$/.test(own(el).tagName)) return false
    const box = own(el).getBoundingClientRect()
    return box.width < 1 || box.height < 1
  }

  // What stands free of a shut box is not cut off by it.
  function freeOf(el) {
    const free = []
    for (const n of own(el).querySelectorAll('*')) {
      if (free.length && own(free.at(-1)).contains(n)) continue
      const { position, opacity } = getComputedStyle(n)
      if (opacity === '0') continue
      if (position === 'fixed' || (position === 'absolute' && own(n).offsetParent && !own(el).contains(own(n).offsetParent))) free.push(n)
    }
    return free
  }

  function kindOf(el, style, inUse) {
    const tag = own(el).tagName, said = KIND[role(el)]
    if (tag === 'INPUT') {
      const type = el.type
      if (type === 'hidden') return null
      if (type === 'checkbox') return 'check'
      if (type === 'radio' || type === 'file') return type
      if (type === 'range') return 'slider'
      if (/^(submit|button|reset|image)$/.test(type)) return 'button'
      return said === 'combo' || boxAround(el) ? 'combo' : 'text'
    }
    if (tag === 'TEXTAREA') return 'text'
    if (tag === 'SELECT') return 'select'
    if (tag === 'SUMMARY') return 'button'
    if (tag === 'BUTTON') return said || 'button'
    if (tag === 'A' && el.hasAttribute('href')) return said || 'link'
    if (editable(el)) return 'text'
    if (said === 'combo' && holdsField(el)) return null
    if (said) return said
    if (tag === 'LABEL' || tag === 'BODY' || tag === 'HTML') return null
    if (style.pointerEvents === 'none') return null
    if (own(el).hasAttribute('onclick') || (!inUse && attr(el, 'draggable') === 'true')) return 'click'
    if (!inUse && style.cursor === 'pointer') {
      const above = parentOf(el)
      if (!above || getComputedStyle(above).cursor !== 'pointer') return 'click'
    }
    return null
  }

  // ---------------------------------------------------------------- the view
  // md: plain text for reading, no marks. Otherwise every usable thing is marked.
  function view({ md = false, links = false, fenced = false } = {}) {
    rowsSaid.clear()
    rewritten.clear()
    const lines = [], controls = [], frames = [], open = []
    const hinted = new Set(), scraps = new Set(), wraps = new Set(), drawn = new Set()
    // What was met on the way: pieces of text, SEP where a part ends, and controls. And for each box what it holds of that.
    const trail = [], spans = new Map()
    let line = '', glue = -1, titled = 0, soft = 0, region = 'page', inUse = 0, loading = '', spoken = 0, away = 0, struck = 0, unseen = 0

    const tidy = text => text
      .replace(/[^\S\uE003]+/g, ' ')
      .replace(/ ?\uE003[\uE003 ]*/g, SEP)
      .replace(/^[\uE003 ]+|[\uE003 ]+$/g, '')
    const push = (text, level) => {
      if (!text) return
      loading ||= text.split(' | ').find(part => LOADING.test(part)) || ''
      lines.push([region, text, level])
    }
    const flush = () => {
      // The mark of a link around blocks waits for the first words inside it.
      trail.push(SEP)
      const held = /(?:\uE000\d+\uE001\s*)+$/.exec(line)?.[0] || ''
      if (held && held === line.trimStart()) return
      const level = titled
      let text = tidy(line.slice(0, line.length - held.length))
      line = held; glue = -1; titled = 0
      // A picture that is called what the words beside it say adds nothing.
      for (const [image, name] of text.matchAll(/\(image: ([^()]+)\)/g)) {
        const rest = text.replace(image, '')
        if (rest.includes(name)) text = tidy(rest)
      }
      if (!text || text === '-') return
      if (!text.includes(SEP)) return push(text, level)
      let row = ''
      for (let part of text.split(SEP)) {
        if (part === HELD) part = OURS + '(image)'
        if (row && row.length + part.length > ONE_LINE) { push(row, level); row = '' }
        row += (row && ' | ') + part
      }
      push(row, level)
    }
    const say = said => {
      const text = clean(said)
      // "Kari Berg, 3 May": no gap between a link and the comma after it.
      if (line.length === glue && CLOSING.test(text)) line = line.trimEnd()
      if (lettered(text)) spoken++
      line += text
      if (!isBox(open.at(-1))) trail.push(text)
      for (const c of open) c.name += text
    }
    const gap = () => {
      if (!line || /[\s\uE003([{“‘«]$/.test(line)) return
      const after = line.length === glue
      say(' ')
      if (after) glue = line.length
    }
    const isBox = c => c?.kind === 'button' || c?.kind === 'tab'
    const br = () => {
      for (const c of open) c.name += ' '
      if (!soft) return flush()
      trail.push(SEP)
      line += isBox(open.at(-1)) ? ' ' : SEP
    }

    function begin(el, kind) {
      const control = { id: idOf(el), kind, name: '', region }
      if (off(el)) control.off = true
      controls.push(control)
      trail.push(control)
      spoken++
      if (line.length === glue) { line = line.trimEnd(); gap() }
      line += MARK + control.id + END
      return control
    }

    const tell = name => { for (const above of open) above.name += ' ' + name }

    // A field prints its own label, so the label is not said twice.
    function field(el, kind) {
      const c = begin(el, kind), outer = boxAround(el)
      c.name = fieldName(el)
      c.hints = hintsOf(el)
      tell(c.name)
      c.also = [given(el), attr(el, 'placeholder'), attr(el, 'name'), attr(el, 'id'), attr(el, 'title')].filter(Boolean)
      const type = kind === 'file' || kind === 'slider' ? kind : /^(date|time|month|week|color|datetime-local)$/.test(el.type) ? el.type : ''
      // Reading shows all of a file or a letter that stands in a text box.
      const code = md && (/pre|break/.test(getComputedStyle(el).whiteSpace) || own(el).querySelector('pre'))
      const long = md && kind === 'text' && el.tagName !== 'INPUT' && (el.tagName === 'TEXTAREA' ? el.value : code ? verbatim(el) : el.innerText)
      if (long.length > 120) {
        line += c.name
        flush()
        lines.push([region, '```\n' + clean(long).trimEnd() + '\n```'])
        return
      }
      c.value = cut(squash(valueOf(el)), 120)
      let text = ` ${c.name}${type && ` ${OURS}(${type})`}="${c.value}"`
      if (kind === 'select') {
        const all = [...el.options].map(o => squash(o.label)).filter(Boolean), gap = all.some(o => o.includes(',')) ? '; ' : ', '
        let shown = '', n = 0
        for (; n < all.length && shown.length + all[n].length < 90; n++) shown += (n ? gap : '') + all[n]
        if (all.length > 1) text += ` {${shown}${n < all.length ? `${gap}+${all.length - n}` : ''}}`
      }
      if (attr(el, 'aria-invalid') === 'true') text += OURS + '(invalid)'
      if (kind === 'text' && el.readOnly && !off(el)) text += OURS + '(read-only)'
      line += text + (stateOf(el) || (outer && stateOf(outer)) || '') + ' '
    }

    const tickMark = (kind, on) => kind === 'radio' ? (on ? '(o)' : '( )') : on === 'mixed' ? '[-]' : on ? '[x]' : '[ ]'

    // Does its name come from outside of it, like that of an input? If not, the words in it are the name.
    const isNamed = el => el.tagName === 'INPUT' || ((own(el).labels?.length || given(el)) && !own(el).querySelector(USABLE))

    function tick(el, kind) {
      if (drawn.has(el)) return
      drawn.add(el)
      const c = begin(el, kind)
      c.on = ticked(el)
      c.name = fieldName(el)
      c.hints = hintsOf(el)
      c.also = [given(el), attr(el, 'name'), attr(el, 'value')].filter(Boolean)
      const around = kind === 'radio' && el.closest('fieldset,[role=radiogroup]')
      if (around) c.group = given(around) || squash(own(around).querySelector('legend')?.textContent || '')
      const itself = labelsOf(el).some(l => isSeen(l) && ownLines(l, el))
      // A button may say more than its label does: "Off", or what the choice costs.
      const said = el.tagName === 'INPUT' ? '' : squash(wordsIn(el, null, [false]).join('')), all = letters(said).includes(letters(c.name))
      const shown = [!itself && (all && said || c.name), !all && said].filter(Boolean).join(SEP)
      if (said) c.also.push(all ? c.name : said)
      if (all && said) c.name = cut(said, 120)
      if (shown) tell(shown)
      line += tickMark(kind, c.on) + ' ' + shown + stateOf(el) + (said && itself ? SEP : ' ')
    }

    // A picture and a title that lead to the same place are one link, not two,
    // and a box in which every word is a link is not another thing to click.
    // Returns the controls that are left.
    function undouble() {
      const extra = new Map([...wraps].map(c => [c.id, { words: '', keep: '' }]))
      controls.forEach((c, i) => {
        if (!c.href) return
        const words = c.name + (md && links ? ` (${c.href})` : ''), next = controls[i + 1]
        const twin = other => other?.href === c.href && !hinted.has(other) && !scraps.has(other)
        if (scraps.has(c)) { if (controls.slice(Math.max(0, i - 2), i).some(twin)) extra.set(c.id, { words, keep: c.name }) }
        else if (hinted.has(c)) { if (twin(controls[i - 1]) || twin(next)) extra.set(c.id, { words, keep: '' }) }
        else if (twin(next) && next.name === c.name) extra.set(c.id, { words, keep: '', sameLine: true })
      })
      if (!extra.size) return controls
      const gone = new Set()
      for (const row of lines) {
        const text = row[1].replace(/ ?\uE000(\d+)\uE001 ?([^\uE000]*?)(?= ?\uE000|$)/g, (all, id, said, at) => {
          const it = extra.get(+id)
          if (!it || !said.startsWith(it.words) || (it.sameLine && at + all.length === row[1].length)) return all
          const rest = said.slice(it.words.length)
          if (it.sameLine ? /[\p{L}\p{N}]/u.test(rest) || rest.includes(HELD) : it.words && /^[^\s)]/.test(rest)) return all
          gone.add(+id)
          return (it.keep || !all.startsWith(' ') ? it.keep : ' ') + rest
        })
        if (text !== row[1]) row[1] = text.replace(/ \|(\s*\|)+ /g, ' | ').replace(/^[\s|]+|[\s|]+$/g, '')
      }
      return controls.filter(c => !gone.has(c.id))
    }

    function walkAll(nodes) { for (const node of nodes) walk(node) }

    // In a table of data every column keeps its place, or a number would stand under the wrong head: - is an empty
    // cell and what a wide cell covers, ^^ is what a tall cell of a row above covers. Not in tables that only lay out a
    // page. These signs are only shown: neither a name nor the row of a control has them.
    const tables = new Map(), TABLES = 'table,[role=grid],[role=table],[role=treegrid]'
    const isCell = node => node.nodeType === 1 && (/^T[DH]$/.test(own(node).tagName) || /^(cell|gridcell|columnheader|rowheader)$/.test(role(node)))
    function tableOf(row) {
      const el = own(row), box = (el.tagName === 'TR' || role(row) === 'row') && el.closest(TABLES)
      if (!box) return null
      let table = tables.get(box)
      if (!table) {
        const data = !/^(presentation|none)$/.test(role(box)) && (box.tagName !== 'TABLE' || role(box) || box.tHead || box.caption || [...box.querySelectorAll('th')].some(th => th.closest(TABLES) === box))
        tables.set(box, table = { data: !!data, tall: [] })
      }
      // A tall cell ends with its part of the table.
      if (table.part !== el.parentNode) { table.part = el.parentNode; table.tall = [] }
      return table.data ? table : null
    }

    // An icon that nobody named still says that the cell is not empty.
    function iconIn(cell) {
      const icon = own(cell).querySelector('svg,img,canvas,i,[class*=icon]')
      if (!icon || !isSeen(icon) || !boxOf(icon) || isCut(icon, cell)) return ''
      const name = hint(icon)
      return name === 'no name' ? (icon.tagName === 'IMG' ? 'image' : 'icon') : name
    }

    // The number that is drawn before an entry of a list, or else a dash.
    const counts = new Map()
    function pointOf(el, style) {
      const list = own(el.parentElement), type = style.listStyleType
      if (list?.tagName !== 'OL') return '-'
      let n = counts.get(list) ?? (list.reversed && !list.hasAttribute('start') ? childrenOf(list).filter(kid => own(kid).tagName === 'LI').length : list.start)
      if (el.hasAttribute('value')) n = el.value
      counts.set(list, n + (list.reversed ? -1 : 1))
      if (type === 'none' || style.display !== 'list-item') return '-'
      const letter = /^(lower|upper)-(alpha|latin)$/.exec(type)
      return (letter && n > 0 && n < 27 ? String.fromCharCode((letter[1] === 'upper' ? 64 : 96) + n) : n) + '.'
    }

    // Walks a row of such a table that is printed on one line.
    function cellsOf(row) {
      const table = tableOf(row)
      if (table && !soft) table.tall = table.tall.map(n => n - 1)
      if (!table || !soft) return false
      const { tall } = table, start = line.length, first = lines.length, sign = text => { line += OURS + text + SEP }
      let col = 0, full = false
      for (const node of childNodes(row)) {
        if (!isCell(node)) {
          const at = line.length
          walk(node)
          if (/[^\s\uE003]/.test(line.slice(at))) full = true
          continue
        }
        for (; tall[col] > 0; col++) { tall[col]--; sign('^^') }
        const cell = own(node), at = line.length, had = lines.length, n = controls.length
        walk(node)
        if (line.length > at && !line.endsWith(SEP)) br()
        const more = controls.length > n
        if (lines.length === had && !more && !/[^\s\uE003]/.test(line.slice(at))) {
          if (getComputedStyle(node).display === 'none') continue
          const icon = iconIn(node)
          if (icon) full = true
          sign(icon ? `(${icon})` : '-')
        } else {
          full = true
          if (more ? cell.querySelector('img,svg') || cell.querySelector('a') : line.includes('(image: ', at)) line = line.replace(/[\s\uE003]*$/, ' ' + HELD + SEP)
        }
        const wide = Math.min(cell.colSpan || +attr(node, 'aria-colspan') || 1, 60), deep = cell.rowSpan ?? (+attr(node, 'aria-rowspan') || 1)
        for (let i = 0; i < wide; i++) { tall[col++] = (deep || Infinity) - 1; if (i) sign('-') }
      }
      for (; col < tall.length; col++) if (tall[col] > 0) { tall[col]--; sign('^^') } else sign('-')
      if (!full && lines.length === first) line = line.slice(0, start)
      else line = line.replace(/(?:[\s\uE003]*\uE004-)+[\s\uE003]*$/, SEP)
      return true
    }

    function enter(el, kind, style) {
      const c = begin(el, kind), box = isBox(c)
      if (kind === 'check' || kind === 'radio') { c.on = ticked(el); line += tickMark(kind, c.on) }
      const at = line.length, had = lines.length, edge = md ? '' : box ? '[' : ' '
      line += edge
      open.push(c); inUse++
      if (box) soft++
      if (el.tagName === 'INPUT') say(el.type === 'image' ? attr(el, 'alt') || 'image' : el.value || (el.type === 'submit' ? 'Submit' : el.type))
      else if (!PICTURE.test(el.tagName)) cellsOf(el) || walkAll(childNodes(el))
      if (box) soft--
      inUse--; open.pop()
      trail.push(SEP)
      let start = at + edge.length
      if (lines.length === had) line = line.slice(0, start) + line.slice(start).replace(/^[\s\uE003]+/, md ? ' ' : '')
      if (md && line[start] === ' ') start++
      const label = given(el)
      if (role(el) === 'option') c.option = true
      c.name = squash(c.name)
      if (label) c.also = [label]
      // Words drawn beside a link but kept from screen readers are in its label: "FADO, table lamp".
      if (label && c.name && lines.length === had && controls.at(-1) === c && letters(label).startsWith(letters(c.name)) &&
        [...own(parentOf(parentOf(el)) || el).querySelectorAll('[aria-hidden=true]')].some(near => !holds(el, near) && letters(own(near).textContent) && letters(label).slice(letters(c.name).length).includes(letters(own(near).textContent)))) {
        c.also = [c.name]
        c.name = label
        line = line.slice(0, start) + label
      }
      const title = attr(el, 'title'), before = own(el).labels?.length ? labelOf(el)[0] : ''
      for (const more of [title, before]) if (more && more !== label) (c.also ??= []).push(more)
      // A box in which every word belongs to one other thing, or to several, is nothing more to click.
      const inner = controls.slice(controls.indexOf(c) + 1), said = letters(c.name), all = letters(inner.map(one => one.name).join(''))
      const same = said === all || !said || (inner.length === 1 && inner[0].name.endsWith('…') && said.startsWith(all))
      if (inner.length && same && (kind === 'click' || (kind === 'link' && !inner.some(one => FILLED.test(one.kind))))) wraps.add(c)
      // An entry of a menu or a list with one link in it is that link, and that link is an entry.
      else if (kind === 'item' && inner.length === 1 && same && /^(link|button)$/.test(inner[0].kind)) {
        const [it] = inner
        wraps.add(c)
        it.item = true
        line = line.trimEnd()
        if (c.option) it.option = true
        if (c.off) it.off = true
        if (label) (it.also ??= []).push(label)
      }
      // Symbols and icons say less than their label does. The bracket a link ends with is no symbol.
      else if (/^[()[\]{},;:\s]+$/.test(c.name)) scraps.add(c)
      else if (!lettered(c.name)) {
        c.name = called(el) || c.name
        if (!c.name) { hinted.add(c); c.name = hint(el) }
        tell(c.name)
        if (!box) trail.push(` ${c.name} `)
        const shown = md && hinted.has(c) ? '' : c.name
        if (lines.length === had && !inner.length) line = line.slice(0, start) + shown
        else line += ' ' + shown
      } else if (/\d/.test(c.name) && !/\p{L}{4}/u.test(c.name) && own(el).querySelector('img,svg,[role=img]')) {
        // "$3.00" on a picture of a lamp, or "12" beside a heart.
        const about = called(el), last = line.replace(/[\s\uE003]+$/, '')
        if (about && letters(about) !== said) last ? line = `${last} (${about})` : lines.at(-1)[1] += ` (${about})`
      }
      c.name = cut(c.name, 120)
      if (el.tagName === 'A' && leads(el)) c.href = el.href
      if (md && links && el.tagName === 'A') line = line.trimEnd() + ` (${el.href})`
      if (!md) line = (box ? line.replace(/[\s\uE003]+$/, '') + ']' : line) + stateOf(el)
      if (!md || parseFloat(style.paddingRight) > 2) line += ' '
      glue = line.length
    }

    function regionOf(node, style) {
      const el = own(node), tag = el.tagName, said = role(node)
      if (region === 'dialog' || region === 'banner') return region
      if (/cookie|consent|gdpr|onetrust|privacy/i.test([el.id, el.className, attr(node, 'aria-label')]) && /fixed|sticky/.test(style.position) && el.querySelector(USABLE)) return 'banner'
      if (tag === 'DIALOG' || said === 'dialog' || said === 'alertdialog' || attr(node, 'aria-modal') === 'true') return 'dialog'
      if (tag === 'MAIN' || said === 'main') return 'main'
      if (tag === 'NAV' || said === 'navigation' || said === 'menubar') return 'nav'
      const top = tag === 'HEADER' || said === 'banner', bottom = tag === 'FOOTER' || said === 'contentinfo'
      if ((top || bottom) && !own(el.parentElement)?.closest('article,main,section,[role=main]')) return bottom ? 'footer' : region === 'main' ? region : 'header'
      if (said === 'complementary' || (tag === 'ASIDE' && region !== 'main')) return 'aside'
      return region
    }

    // "bug" and "Sold out" with a look of their own are no part of the words beside them. In a sentence they are.
    function isChip(el, style) {
      if (inUse || /^(A|BUTTON|LABEL|CODE|KBD|SAMP|VAR|MARK|EM|STRONG|B|I|S|U|INS|DEL|INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || /:\s*$/.test(line)) return false
      if (!(parseFloat(style.paddingLeft) > 1 && parseFloat(style.paddingRight) > 1) || (/^(rgba\(.*, 0\)|transparent)$/.test(style.backgroundColor) && !parseFloat(style.borderLeftWidth))) return false
      for (let next = own(el).nextSibling; next; next = own(next).nextSibling) if (next.nodeType === 3 && /[\p{L}\p{N}]/u.test(next.data)) return false
      return /\S/.test(own(el).textContent)
    }

    // A label with a link in it, or with more words than a name has, is printed by itself.
    const ownLines = (label, control) => [...label.querySelectorAll(USABLE)].some(n => n !== control && !holds(control, n)) || labelOf(control)[0].length > NAME

    // The walk goes past it, or finds nothing to show.
    function isPassed(control, label) {
      const box = control.getBoundingClientRect()
      if (!box.width || !box.height || getComputedStyle(control).visibility !== 'visible') return true
      for (let n = control; n && !own(n).contains(label); n = parentOf(n)) { const style = getComputedStyle(n); if (isHidden(n, style) || isShut(n, style)) return true }
      return false
    }

    // A field that no person sees is a trap for programs: a form that comes with words in it is thrown away. Real
    // are those with a label that is seen, the one with the cursor, and the dot that a code editor gives a name.
    function isTrap(el, kind, style) {
      if (kind === 'file' || (inUse && /^(check|radio)$/.test(kind) && !el.labels?.length) || own(el).matches(':focus')) return false
      const box = own(el).getBoundingClientRect(), least = style.opacity === '0' ? 9 : 1, dot = box.width < least || box.height < least || isDot(box)
      if (!away && !isFar(box) && !(kind === 'text' && dot && !given(el))) return false
      return ![...own(el).labels || [], ...labellers(el)].some(one => isSeen(one) && !nowhere(one) && !inAway(one))
    }

    function handleLabel(el) {
      const control = el.control
      if (!control || control === el || complains(el, control)) return false
      if (control.type === 'hidden') return false
      // This label is for screen readers. When its field is no more to be seen, it is only words.
      if (away && (isPassed(control, el) || inAway(control))) return false
      const itself = ownLines(el, control), kind = kindOf(control, getComputedStyle(control), 1)
      if (isPassed(control, el)) {
        // A styled box or file button: the label is what a person clicks.
        if (kind === 'check' || kind === 'radio') { tick(control, kind); return !itself }
        if (kind === 'file') { field(control, kind); return labelOf(control)[0].length <= NAME }
        return false
      }
      // Only what prints its label makes this one needless.
      if (itself || !FILLED.test(kind) || !own(control).labels) return false
      const ticks = kind === 'check' || kind === 'radio'
      if (ticks && !isNamed(control)) return false
      if (holds(el, control)) {
        if (ticks) tick(control, kind)
        else {
          field(control, kind)
          const [, rest] = labelOf(control)
          if (rest) line += SEP + rest + SEP
        }
        return true
      }
      // Drawn where its name stands. What comes between the two, like a description, is not taken for the name.
      if (ticks && !away) tick(control, kind)
      return true
    }

    // A heading made of pieces that are kept from screen readers has its words in its label. So does a row of stars.
    function sayLabel(el, level) {
      const label = given(el)
      if (!label || (unseen && !inUse) || LOADING.test(label)) return
      const bare = !letters(own(el).textContent)
      if (level || [...own(el).querySelectorAll('[aria-hidden=true]')].some(n => letters(own(n).textContent) && own(n).checkVisibility({ visibilityProperty: true, opacityProperty: true }) && boxOf(n))) say(label)
      else if (!inUse && bare && /^(|img|meter|progressbar)$/.test(role(el)) && /^(DIV|SPAN|I|P)$/.test(el.tagName) && (boxOf(el)?.height ?? 999) <= (role(el) ? Infinity : ONE_ROW)) say(` (${cut(label, 80)}) `)
    }

    function into(el, level, way = () => walkAll(childNodes(el))) {
      const before = spoken
      way()
      if (spoken === before) sayLabel(el, level)
    }

    // What stands raised right behind a number, a letter or a bracket: 10^6, and $19.99 for raised cents. Without a sign
    // the two would read as one number. The end of 1st, the sign of a footnote and TM need none.
    function raised(el) {
      const text = squash(own(el).textContent), low = el.tagName === 'SUB'
      if (!text || !/[\p{L}\p{N})\]}]$/u.test(line)) return ''
      if (low) return /\d$/.test(line) && /^\d/.test(text) ? '_' : ''
      if (/^(st|nd|rd|th|e|er|re|ère|ème|o|a|ª|º|°|tm|sm|mc|md|r|®|™|©|℠)\.?$/i.test(text) || /^([[(].*[\])]|[^\p{L}\p{N}]+)$/u.test(text)) return ''
      const link = own(el).querySelector('a')
      if (link && squash(link.textContent) === text) return /\d$/.test(line) && /^\d/.test(text) ? ' ' : ''
      const next = own(el).nextSibling?.textContent ?? '', [, sign, whole] = /(\p{Sc}|\b[A-Z]{3}|\b(?:kr|zł|Fr)\.?)?\s*(\d[\d.,\s]*)$/u.exec(line) || []
      if (/^\d\d$/.test(text) && whole && !/[.,]\d\d$/.test(whole) && (sign || /^\s*(\p{Sc}|(EUR|USD|GBP|CHF|PLN|SEK|NOK|DKK|kr|zł)\b)/u.test(next))) return /\.\d{3}$/.test(whole) ? ',' : '.'
      return /^\p{L}{3}/u.test(text) ? ' ' : '^'
    }

    function walk(node) {
      const from = trail.length, had = controls.length
      visit(node)
      if (controls.length > had) spans.set(node, [from, trail.length])
    }

    function visit(node) {
      if (node.nodeType === 3) {
        const text = node.data
        if (!text.trim()) { if (line && !/[\s\uE003]$/.test(line)) say(' '); return }
        const above = node.parentElement
        if ((unseen && !inUse) || (above && getComputedStyle(above).visibility !== 'visible')) return
        if (LOADING.test(text.trim())) loading ||= squash(text)
        say(text)
        return
      }
      const el = node, tag = own(el).tagName
      if (own(el).nodeType !== 1 || SKIP.has(tag)) return
      const style = getComputedStyle(el), display = style.display
      if (isHidden(el, style)) return
      // What can be used in it still counts: many buttons of a row come with the mouse.
      if (style.opacity === '0' && !unseen && !inUse && isUnseen(el, style)) {
        unseen++; visit(el); unseen--
        return
      }
      const idle = idleLink(el, display)
      if (idle === 'nothing') return
      const seen = style.visibility === 'visible'
      if (!seen && /^(svg|img|iframe|frame|canvas|video|audio)$/i.test(tag)) return
      const use = idle || !seen || (PICTURE.test(tag) && (inUse || md)) ? null : kindOf(el, style, inUse)
      if (/^(link|button|click)$/.test(use) ? away || nowhere(el) : use && isTrap(el, use, style)) return
      if (/^svg$/i.test(tag) && !use) { const name = given(el); if (name && !inUse && !unseen) say(` (${cut(name, 80)}) `); return }
      if (tag === 'math') return unseen && !inUse ? undefined : say(` ${attr(el, 'alttext') || squash(el.textContent)} `)
      if (tag === 'BR') return br()
      if (tag === 'HR') return br()
      if (tag === 'IMG' && !use) {
        const alt = squash(attr(el, 'alt'))
        if (alt && !inUse && !unseen) say(` (image: ${cut(alt, 80)}) `)
        return
      }
      if (tag === 'IFRAME' || tag === 'FRAME') {
        const box = el.getBoundingClientRect()
        if (box.width < 40 || box.height < 20 || away || isFar(box)) return
        const inner = insideDocument(el)
        flush()
        spoken++
        // One that the list of allowed sites kept empty: browser.js says so in its place.
        if (inner && !(fenced && attr(el, 'src') && !/^(about|javascript|data|blob):/i.test(attr(el, 'src')) && !own(inner).body.hasChildNodes())) { walk(own(inner).body); flush() }
        else { const id = idOf(el); frames.push(id); lines.push([region, FRAME + id + END]) }
        return
      }
      // What a drawn code editor takes its text with has no width, but it is the only field that editor has.
      const pen = use === 'text' && own(el).editContext && given(el)
      if (!PICTURE.test(tag) && !pen && isShut(el, style)) return walkAll(freeOf(el))
      // The words in it are for browsers that cannot draw it.
      if (tag === 'PROGRESS' || tag === 'METER') {
        const { value, max } = el, label = attr(el, 'aria-label'), share = tag === 'PROGRESS' ? el.position : max === 1 ? value : -1
        if (!inUse && !unseen && seen) say(` (${label && cut(label, 80) + ': '}${tag.toLowerCase()}${share >= 0 ? ` ${Math.round(share * 100)}%` : tag === 'METER' ? ` ${value} of ${max}` : ''}) `)
        return
      }
      if (tag === 'CANVAS' || tag === 'VIDEO' || tag === 'AUDIO') {
        if (unseen) return
        const box = el.getBoundingClientRect()
        if (tag !== 'CANVAS') say(` (${tag.toLowerCase()} ${el.paused ? 'paused' : 'playing'}) `)
        else if (box.width > 40) say(` (canvas${given(el) ? ': ' + given(el) : ''}) `)
        return
      }

      // A drawn checkbox is often laid over its drawing. It still belongs beside its text.
      const inline = /^(inline|contents|ruby)/.test(display) || (/^(checkbox|radio)$/.test(el.type) && style.position === 'absolute')
      const apart = side => (display !== 'inline' && display !== 'contents') || parseFloat(style['margin' + side]) > 2 || /^(LI|DD|DT)$/.test(tag)
      const was = region
      const now = regionOf(el, style)
      if (now !== was) { flush(); region = now }
      const sign = inline && seen && (tag === 'SUP' || tag === 'SUB') && raised(el)
      if (!inline) br()
      else if (sign) say(sign)
      else if (apart('Left')) gap()
      const chip = inline && isChip(el, style)
      if (chip) { trail.push(SEP); line += SEP }
      const leaves = !use && isAway(el, style)
      if (leaves) away++

      // Told once for each part that is struck out, but not in the name of a control.
      const isOld = !struck && (/^(S|STRIKE|DEL)$/.test(tag) || style.textDecorationLine.includes('line-through')), had = lines.length, told = spoken
      if (isOld) struck++

      let done = false
      if (tag === 'LABEL' && seen) done = handleLabel(el)
      const kind = done ? null : use
      if (kind === 'text' || kind === 'select' || kind === 'file' || kind === 'slider' || (kind === 'combo' && tag === 'INPUT')) { field(el, kind); done = true }
      else if (kind === 'combo') {
        const c = begin(el, kind)
        c.name = fieldName(el); c.value = cut(words(el), 80)
        line += ` ${c.name === c.value ? '' : c.name}="${c.value}"${stateOf(el)} `
        done = true
      }
      else if ((kind === 'check' || kind === 'radio') && (drawn.has(el) || isNamed(el))) { tick(el, kind); done = true }
      else if (kind) {
        const row = !soft && tableOf(el)
        if (md && parseFloat(style.paddingLeft) > 2) gap()
        if (row) { flush(); soft++ }
        enter(el, kind, style)
        if (row) { soft--; flush() }
        done = true
      }

      if (!done) {
        const level = /^H[1-6]$/.test(tag) ? +tag[1] : role(el) === 'heading' ? +attr(el, 'aria-level') || 2 : 0
        const said = role(el)
        if (level && soft) titled = Math.min(titled || level, level)
        // The "edit" beside a heading stays beside it.
        const ofRow = level && (level === 1 || own(parentOf(el)).childElementCount <= 2)
        const point = md && tag === 'LI' && pointOf(el, style)
        // One line per row, unless it is only there to lay out other rows.
        const item = (tag === 'LI' || tag === 'TR' || tag === 'DT' || said === 'listitem' || said === 'row') &&
          !own(el).querySelector('tr') && !(own(el).textContent.length > ONE_LINE && own(el).querySelector('li'))
        if (level && !soft && !inUse) {
          flush()
          soft++; into(el, level); soft--
          const text = tidy(line).replaceAll(SEP, ' ')
          line = text && '#'.repeat(level) + ' ' + text + SEP
          if (!inline || !ofRow) flush()
        } else if (ofRow && !inUse && !tidy(line)) {
          line = ''
          into(el, level)
          if (tidy(line)) line = '#'.repeat(level) + ' ' + line.replace(/^[\s\uE003]+/, '')
        } else if (tag === 'PRE' && md && !unseen) {
          flush()
          const text = clean(verbatim(el)).replace(/^\n+|\s+$/g, '')
          if (text) lines.push([region, '```\n' + text + '\n```'])
        } else if (item && !soft) {
          flush()
          if (point) line = point + ' '
          soft++; into(el, 0, () => cellsOf(el) || walkAll(childNodes(el))); soft--
          if (tidy(line) !== (point || '-')) flush(); else line = ''
        } else if (tag === 'TD' || tag === 'TH') {
          into(el); br()
        } else if (tag === 'BLOCKQUOTE' && md && !soft) {
          flush()
          const from = lines.length
          walkAll(childNodes(el)); flush()
          for (let i = from; i < lines.length; i++) lines[i][1] = '> ' + lines[i][1]
        } else if (point && point !== '-' && soft && /(^|\uE003)\s*$/.test(line)) {
          const at = line.length
          line += point + ' '
          into(el)
          if (!/[^\s\uE003]/.test(line.slice(at + point.length))) line = line.slice(0, at)
        } else into(el, level, () => cellsOf(el) || group(el, style, display))
      }

      if (leaves) away--
      if (isOld) {
        struck--
        const mark = OURS + '(struck out)'
        for (const row of lines.slice(had)) if (!/^(```|\uE002)/.test(row[1])) row[1] += ' ' + mark
        if (spoken > told && /[^\s\uE003]/.test(line)) line = line.replace(/[\s\uE003]*$/, ` ${mark} `)
      }
      if (!inline) br()
      else if (chip) { trail.push(SEP); line += SEP }
      else if (apart('Right')) gap()
      if (now !== was) { flush(); region = was }
    }

    // ---- rows
    // Of several things with one name each has a row: the largest box around it that holds no other of them.
    // What is in it tells them apart.
    function read([from, to]) {
      const words = [], names = [], values = []
      let text = ''
      const end = () => { const said = squash(text); if (/[\p{L}\p{N}]/u.test(said)) words.push(cut(said, 80)); text = '' }
      for (let i = from; i < to && words.length < 20; i++) {
        const one = trail[i]
        if (typeof one === 'string') { if (one === SEP) end(); else text += one; continue }
        end()
        if (!isBox(one) && !FILLED.test(one.kind)) continue
        if (names.length < 20) names.push(cut(one.name, 80))
        if (one.value && values.length < 20) values.push(cut(`${one.name}=${one.value}`, 80))
      }
      end()
      return [words, names, values]
    }

    function rowsOf(left) {
      const kins = new Map(), rows = [], known = new Map(), lists = new Map(), single = []
      const lengthOf = span => trail.slice(...span).reduce((sum, one) => sum + (typeof one === 'string' ? one.length : 0), 0)
      const shapeOf = el => own(el).tagName + '.' + (own(el).classList[0] || '')
      const rowIn = box => { if (!known.has(box)) known.set(box, rows.push(read(spans.get(box))) - 1); return known.get(box) }
      const before = (from, at, most) => most ? read([Math.max(from, at - 200), at])[0].slice(-most) : [], after = (at, to, most) => read([at, to])[0].slice(0, most)
      for (const c of left) {
        if (c.href) continue
        const kin = (FILLED.test(c.kind) && c.on === undefined ? 'field' : c.kind) + ' ' + c.name.toLowerCase().replace(/\d+/g, '0')
        kins.set(kin, [...kins.get(kin) || [], c])
      }
      for (const [kin, all] of kins) {
        if (all.length < 2) {
          // The last one that is left still has its row.
          const [c] = all, el = elOf(c.id), m = rowBoxes.get(el)
          let box = m?.box
          if (!box && rowShapes.has(kin)) for (box = parentOf(el); box && !(spans.has(box) && shapeOf(box) === rowShapes.get(kin));) box = parentOf(box)
          if (!box || !spans.has(box) || !holds(box, el)) { if (!FILLED.test(c.kind)) single.push(c); continue }
          c.row = rowIn(box)
          lists.set(box, c)
          const [from, to] = spans.get(box), [first, last] = m?.flat && spans.get(parentOf(box)) || []
          if (last) c.near = [...before(first, from, m.flat[0]), ...after(to, last, m.flat[1])]
          continue
        }
        const held = new Map()
        for (const c of all) for (let n = elOf(c.id); n; n = parentOf(n)) held.set(n, (held.get(n) || 0) + 1)
        const boxed = all.flatMap(c => {
          let box
          for (let n = elOf(c.id); n && held.get(n) === 1; n = parentOf(n)) if (spans.has(n)) box = n
          return box ? [{ c, box, parent: parentOf(box), span: spans.get(box) }] : []
        })
        // A menu bar with a search button, and a page of text with another one, are no rows.
        const beside = Map.groupBy(boxed, m => m.parent), alike = m => beside.get(m.parent).some(o => o !== m && shapeOf(o.box) === shapeOf(m.box))
        const rowed = boxed.filter(m => alike(m) || lengthOf(m.span) < 1200)
        for (const m of rowed) {
          m.c.row = rowIn(m.box)
          rowBoxes.set(elOf(m.c.id), m)
          if (alike(m)) m.c.item = true
          if (alike(m) && !lists.has(m.box)) lists.set(m.box, m.c)
          if (alike(m) && /^(LI|TR|ARTICLE)|\../.test(shapeOf(m.box))) rowShapes.set(kin, shapeOf(m.box))
        }
        // Name, button, name, button, with no box around each pair: the words between them belong to them.
        for (const [parent, some] of beside) {
          if (some.length < 2 || !spans.has(parent)) continue
          const [from, to] = spans.get(parent), most = Math.max(...some.slice(1).map((m, i) => read([some[i].span[1], m.span[0]])[0].length))
          if (!most) continue
          // Do they come before the button or after it? The first and the last one tell. If not, both count.
          const fits = ({ length }) => length > 0 && length <= most, first = fits(read([Math.max(from, some[0].span[0] - 200), some[0].span[0]])[0]), last = fits(read([some.at(-1).span[1], to])[0])
          some.forEach((m, i) => {
            m.flat = [first || !last ? most : 0, last || !first ? most : 0]
            m.c.near = [...before(i ? some[i - 1].span[1] : from, m.span[0], m.flat[0]), ...after(m.span[1], some[i + 1]?.span[0] ?? to, m.flat[1])]
          })
        }
        // Two that still say the same may stand under different headings.
        const sayings = Map.groupBy(rowed, m => JSON.stringify([rows[m.c.row][0], m.c.near]))
        let end = 0, lead
        for (const m of boxed) {
          lead = read([Math.min(end, m.span[0]), m.span[0]])[0].at(-1) ?? lead
          end = Math.max(end, m.span[1])
          if (lead && m.c.row !== undefined && sayings.get(JSON.stringify([rows[m.c.row][0], m.c.near]))?.length > 1) m.c.around = lead
        }
      }
      // What stands alone in a row of others belongs to that row, like tools that come with the mouse.
      for (const c of single) {
        for (let n = elOf(c.id); n && !c.mate; n = parentOf(n)) if (lists.has(n)) Object.assign(c, { mate: lists.get(n).id, row: lists.get(n).row })
      }
      return rows
    }

    // The ones that come three times or more.
    function repeated(all, sortOf) {
      const sorts = new Map()
      for (const el of all) { const sort = sortOf(el); sorts.set(sort, [...(sorts.get(sort) || []), el]) }
      return new Set([...sorts.values()].filter(same => same.length >= 3).flat())
    }

    // One card alone, like the only thing in a cart, shows it by its name.
    const isCard = node => own(node).nodeType === 1 && own(node).childElementCount > 0 && [...own(node).classList].some(name => /(^|[_-])(item|card|product|entry|result|tile)$|[a-z](Item|Card|Product|Entry|Result|Tile)$/.test(name)) &&
      !own(node).querySelector('input,select,textarea,table')

    // A box of cards is a list of its own, not one card. Two titles are two cards.
    const inside = el => { const kids = childrenOf(el); return kids.length === 1 ? inside(kids[0]) : kids }
    const twoTitles = el => ['h2', 'h3', 'h4'].some(title => inside(el).filter(kid => own(kid).querySelector(title)).length > 1)
    const holdsCards = el => childrenOf(el).some(isCard) || twoTitles(el) ||
      repeated(childrenOf(el).filter(kid => own(kid).childElementCount > 1), kid => [kid, ...childrenOf(kid)].slice(0, 3).map(one => own(one).tagName).join()).size > 0

    // A table keeps its rows, and code its lines, also in one of several boxes that are built alike.
    const holdsRows = el => !!own(el).querySelector('tr + tr, [role=row] + [role=row], pre')

    // Cards, rows and toolbars: things that belong together go on one line.
    function group(el, style, display) {
      const kids = childNodes(el)
      if (soft) return walkAll(kids)
      if (/flex|grid/.test(display)) {
        const { height } = own(el).getBoundingClientRect()
        if (height > 0 && height <= ONE_ROW && own(el).childElementCount > 1) {
          flush(); soft++; walkAll(kids); soft--; flush()
          return
        }
      }
      const often = repeated(own(el).children, kid => own(kid).tagName + '.' + (own(kid).classList[0] || ''))
      for (const kid of kids) {
        if ((often.has(kid) || isCard(kid)) && !/^(P|H[1-6]|PRE|SECTION|FORM|FIELDSET|UL|OL|TABLE|BLOCKQUOTE)$/.test(own(kid).tagName) && kid.childElementCount && kid.textContent.length < 1200 &&
          !/^inline/.test(getComputedStyle(kid).display) && !holdsRows(kid) && !(kid.getBoundingClientRect().height > ONE_ROW && holdsCards(kid))) {
          flush(); soft++; walk(kid); soft--; flush()
        } else walk(kid)
      }
    }

    const root = page().body || page().documentElement
    if (root) {
      if (root.tagName === 'FRAMESET') walkAll(root.querySelectorAll('frame'))
      else walk(root)
    }
    flush()
    for (const c of controls) { c.name = squash(c.name); if (c.also) c.also = c.also.filter(a => a && a !== c.name).map(a => cut(a, 120)) }
    const left = undouble(), rows = md ? [] : rowsOf(left)
    for (const row of lines) if (row[1].includes(HELD)) row[1] = row[1].replace(/(^|\| ?)(\uE000\d+\uE001)?\s*\uE004\uE004(?= ?\||$)/g, (_, bar, mark = '') => `${bar}${mark}${mark && ' '}${OURS}(image)`).replace(/ ?\uE004\uE004/g, '')
    if (md) {
      for (const row of lines) if (row[1].includes(MARK)) row[1] = row[1].replace(/\uE000\d+\uE001/g, '').replace(/ {2,}/g, ' ').replace(/^[\s|]+/, '').trimEnd()
    }
    // A native <dialog> or aria-modal box blocks the rest of the page.
    const modal = [...page().querySelectorAll('dialog[open],[aria-modal=true]')].some(d => own(d).getClientRects().length && (d.tagName !== 'DIALOG' || d.matches(':modal') || attr(d, 'aria-modal') === 'true'))
    return {
      title: squash(page().title), url: location.href, lines: lines.filter(row => row[1]), controls: left, rows, frames, modal,
      busy: loading || (page().querySelector('[aria-busy=true]') ? 'aria-busy' : ''), toasts: seenToasts(),
    }
  }

  // ---------------------------------------------------------------- aiming
  // A place in the page inside a frame, seen from the page around it, which may draw the frame larger or smaller.
  function outOf(frame, [x, y, width = 0, height = 0]) {
    const box = frame.getBoundingClientRect(), style = getComputedStyle(frame)
    const across = box.width / frame.offsetWidth || 1, down = box.height / frame.offsetHeight || 1
    return [box.left + (frame.clientLeft + parseFloat(style.paddingLeft) + x) * across, box.top + (frame.clientTop + parseFloat(style.paddingTop) + y) * down, width * across, height * down]
  }

  const frameAround = el => { const win = docOf(el).defaultView; return win && win !== window ? win.frameElement : null }

  // The same seen from the outermost page this world can reach.
  function outward(frame, place) {
    for (; frame; frame = frameAround(frame)) place = outOf(frame, place)
    return place
  }

  function hitAt(doc, x, y) {
    let el = own(doc).elementFromPoint(x, y)
    while (own(el)?.shadowRoot) {
      const inner = own(el).shadowRoot.elementFromPoint(x, y)
      if (!inner || inner === el) return slotAt(el, x, y) || el
      el = inner
    }
    return el
  }

  // Bare words that a component is given stand in a slot of it, but the browser names the component for them.
  function slotAt(host, x, y) {
    for (const node of own(host).childNodes) {
      if (node.nodeType === 3 && node.assignedSlot && rectsOf(node).some(r => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) return node.assignedSlot
    }
  }

  const usableOver = el => { for (let n = el; n; n = parentOf(n)) if (own(n).matches?.(USABLE) || own(n).tagName === 'LABEL') return n; return null }

  // A press on a label ticks its box, but not one on the link in "I accept the terms".
  function ticks(label, el, hit) {
    for (let n = hit; n && n !== label; n = parentOf(n)) if (n !== el && own(n).matches?.('a[href],button,input,select,textarea')) return false
    return true
  }

  const isDeaf = el => getComputedStyle(el).pointerEvents === 'none'

  // Would a click that lands on `hit` still use `el`, as it would for a person?
  function sameUse(el, hit) {
    if (!hit) return false
    if (holds(el, hit)) return true
    // A field without a box of its own that takes the text for what is drawn around it.
    if (own(el).editContext && !boxOf(el) && holds(parentOf(el), hit)) return [null, el].includes(usableOver(hit))
    const label = own(hit).closest?.('label')
    if (label && label.control === el) return ticks(label, el, hit)
    const over = usableOver(hit)
    if (over && over !== el && !holds(over, el)) return over.tagName === 'A' && el.tagName === 'A' && over.href === el.href && leads(el)
    if (holds(hit, el) && (usableOver(hit) === usableOver(el) || (isDeaf(el) && (over || getComputedStyle(hit).cursor === 'pointer')))) return true
    if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && role(el) !== 'combobox' && !editable(el)) return false
    // A drawn box over its own hidden input, or the text of a custom dropdown.
    let around = el
    for (let i = 0; i < 4 && around; i++) {
      around = parentOf(around)
      if (around && own(around).getBoundingClientRect().height <= 120 && holds(around, hit)) return !over || over === el || holds(over, el)
    }
    return false
  }

  const sleep = ms => new Promise(done => setTimeout(done, ms))

  function describe(el) {
    const over = usableOver(el)
    let around = el
    for (let n = el; n && own(n).tagName !== 'BODY'; n = parentOf(n)) {
      if (/^(fixed|sticky|absolute)$/.test(getComputedStyle(n).position) || own(n).tagName === 'DIALOG' || attr(n, 'role') === 'dialog') { around = n; break }
    }
    const text = cut(given(around) || words(around) || words(el), 100)
    return text ? `"${text}"` : `a ${own(over || el).tagName.toLowerCase()} with no text`
  }

  const inside = (win, x, y) => x >= 0 && y >= 0 && x < win.innerWidth && y < win.innerHeight

  // Carry a point in a frame out to the outermost page, if nothing around the frame is in the way.
  function pass(frame, x, y) {
    for (; frame; frame = frameAround(frame)) {
      const doc = docOf(frame);
      [x, y] = outOf(frame, [x, y])
      if (!inside(doc.defaultView, x, y)) return { outside: true }
      const over = hitAt(doc, x, y)
      if (over !== frame) return { over }
    }
    return { x, y }
  }

  const covered = over => over ? { covered: describe(over) } : { unseen: true }

  async function still(face) {
    for (let i = 0, before = boxOf(face); i < 20; i++) {
      await sleep(i ? 40 : 16)
      const box = boxOf(face)
      if (!box || (before && Math.abs(before.top - box.top) < 1 && Math.abs(before.left - box.left) < 1 && Math.abs(before.width - box.width) < 1)) return box
      before = box
    }
    return boxOf(face)
  }

  // A layer that comes over a card with the mouse often holds the button of that card once more. Which of `ids` is that
  // other one? The smallest box around both is one card then: few words, and one of the two lies in a layer of its own.
  function twin(id, ids) {
    const el = elOf(id), others = ids.map(elOf).filter(other => other && other !== el)
    const branch = (box, one) => { const way = []; for (let n = one; n && n !== box; n = parentOf(n)) way.push(n); return way }
    for (let box = el && parentOf(el); box && own(box).tagName !== 'BODY'; box = parentOf(box)) {
      const found = others.filter(other => holds(box, other))
      if (!found.length) continue
      const ways = [el, found[0]].map(one => branch(box, one)), [a, b] = ways.map(way => `${own(way.at(-1)).tagName}.${own(way.at(-1)).classList[0]}`)
      const layers = ways.filter(way => way.some(n => getComputedStyle(n).position === 'absolute')).length
      return found.length === 1 && a !== b && layers === 1 && words(box).length <= 400 ? idOf(found[0]) : null
    }
    return null
  }

  // Tells Node what a real press or click hit. The binding exists in this world only.
  let aimed
  function felt(event) {
    if (!event.isTrusted) return
    const [hit] = event.composedPath(), ok = !aimed || sameUse(aimed, hit)
    if (event.type === 'pointerdown') { pressed = { left: false, acted: false }; dress() }
    globalThis.agent_browser_felt?.(JSON.stringify({ type: event.type, ok, by: ok ? '' : describe(hit) }))
  }
  // What the page did between the press and the click. A field that is left may push things away: then the
  // button has not been used yet. Words that change before that are the answer of a button that acts on the press.
  let pressed
  const left = event => { if (pressed && event.isTrusted && event.target.nodeType === 1 && (FIELDS.test(own(event.target).tagName) || editable(event.target))) pressed.left = true }
  const FIELDS = /^(INPUT|SELECT|TEXTAREA)$/
  const slipped = () => pressed
  const feel = win => { ['pointerdown', 'click'].forEach(type => win.addEventListener(type, felt, true)); win.addEventListener('blur', left, true); win.addEventListener('keydown', dress, true) }
  feel(window)

  // How the thing that is used and what stands around it are dressed: a heart that turns red or a size that
  // gets a border says nothing in words. Noted at the press, so what our mouse did on its way there is not in it.
  let worn
  const LOOKS = /^(src|srcset|fill|stroke|d|href|aria-(?!describedby|activedescendant|owns|controls|label).+|data-(state|checked|selected|active|on|theme))$/
  const PASSING = /focus|hover|touch|ripple|mouse|keyboard|dirty|pristine/i
  function dress(key) {
    const el = key ? focused() : aimed
    if (el?.isConnected) worn = { el, at: performance.now(), looks: looksAround(el) }
  }
  function looksAround(el) {
    let box = el, looks = []
    for (let n = parentOf(el), i = 0; n && i < 4 && n !== docOf(el).body && own(n).getElementsByTagName('*').length <= 100; n = parentOf(n), i++) box = n
    const add = n => {
      const kept = (n.getAttribute('class') || '').split(/\s+/).filter(c => c && !PASSING.test(c)).sort().join('.')
      const style = (n.getAttribute('style') || '').split(';').map(squash).filter(rule => rule && !rule.startsWith('--')).join(';')
      const rest = [...n.attributes].filter(a => LOOKS.test(a.localName)).map(a => a.localName + '=' + a.value).join()
      looks.push({ n, look: [n.tagName, kept, rest, n.checked].join('|'), style })
    }
    for (const n of [box, ...own(box).querySelectorAll('*')].slice(0, 100)) add(own(n))
    for (let n = parentOf(box); n; n = parentOf(n)) add(own(n))
    return looks
  }

  // Did they change since the press, `ago` milliseconds at most? What moves all the time does not count, and what
  // the page adds or moves only for a moment, like a ripple, is gone when we look again.
  async function restyled(ago) {
    if (!worn || performance.now() - worn.at > ago) return false
    const { at, looks } = worn, steady = ({ n }) => { const p = pulses.get(n); return p && p.count > 3 && p.first < at - 250 }
    for (let again = false; ; again = true) {
      const el = worn.el.isConnected ? worn.el : aimed?.isConnected ? aimed : null
      if (!el) return false
      const before = looks.filter(l => !steady(l)), now = looksAround(el).filter(l => !steady(l))
      const lacks = (a, b, how) => { const all = b.map(how); return a.filter(l => { const i = all.indexOf(how(l)); if (i >= 0) all.splice(i, 1); return i < 0 }) }
      if (lacks(before, now, l => l.look).length) return true
      if (!lacks(now, before, l => l.look + l.style).length) return false
      if (again) return true
      await sleep(400)
    }
  }

  const SPOTS = [[.5, .5], [.25, .5], [.75, .5], [.5, .25], [.5, .75], [.1, .2], [.9, .2], [.1, .8], [.9, .8]]

  // What a person can press to use it: the thing itself, its label when only that is drawn, or what is drawn in it.
  async function aimOnce(el, scroll, wait = true) {
    if (!el?.isConnected) return { gone: true }
    aimed = el
    if (off(el)) return { off: true }
    const labels = [...own(el).labels || []]
    let why
    for (const face of [el, ...labels, boxOf(el) ? null : own(el).editContext ? parentOf(el) : drawnIn(el)]) {
      if (!face || !boxOf(face) || !isSeen(face.nodeType === 3 ? parentOf(face) : face)) continue
      const spot = await aimAt(el, face, scroll, wait)
      if (spot.x !== undefined) return spot
      why ??= spot
    }
    // A menu that is open may keep every press from the rest of the page.
    if (why && isDeaf(own(docOf(el).body))) return { covered: 'an open menu' }
    // Shown, but no press gets there: that is how many sites switch a link off.
    return why && !labels.length && isDeaf(el) ? { off: true } : why || { unseen: true }
  }

  async function aimAt(el, face, scroll, wait) {
    if (scroll && face.nodeType === 3) scrollBy({ top: boxOf(face).top - innerHeight / 2, behavior: 'instant' })
    else if (scroll) own(face).scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
    const box = wait ? await still(face) : boxOf(face)
    if (!box) return { unseen: true }
    const doc = docOf(face), win = doc.defaultView
    feel(win)
    const left = Math.max(box.left, 0), width = Math.min(box.right, win.innerWidth) - left
    const top = Math.max(box.top, 0), height = Math.min(box.bottom, win.innerHeight) - top
    if (width < 1 || height < 1) return { unseen: true }
    let over
    // The box that a label draws may be only a few pixels at its edge, or stand beside it.
    const edges = [5, width - 5].filter(x => x > 0 && x < width), beside = own(face).tagName === 'LABEL' ? [-8, -16, width + 8, width + 16] : []
    for (const [dx, dy] of [...SPOTS.map(([fx, fy]) => [width * fx, height * fy]), ...[...edges, ...beside].map(x => [x, height / 2])]) {
      const x = left + dx, y = top + dy, hit = hitAt(doc, x, y)
      const fits = beside.includes(dx) ? hit === face : sameUse(el, hit) || (face !== el && holds(face, hit) && ticks(face, el, hit))
      if (!fits) { over ??= hit; continue }
      const spot = pass(frameAround(face), x, y)
      if (spot.x !== undefined) return spot
      over ??= spot.over
    }
    return covered(over)
  }

  // A list may write another row into the same boxes while we scroll or wait. So this is all that is said close
  // to a thing: by the largest box around it with few words, also in names and pictures. `aim` compares it with
  // what it was right after the last view. A clock changes it too: then Node looks again, and finds the same row.
  const FEW = 600, MANY = 500 // letters, places
  const rowsSaid = new Map(), rewritten = new Set() // where text changed since the last view
  function saidAround(el) {
    let box = el, text = ''
    for (let n = el, said; n && (said = own(n).textContent).length <= FEW; n = parentOf(n)) if (said.length >= text.length) { box = n; text = said }
    const named = [box, ...own(box).querySelectorAll('[aria-label],[title],[alt],[href]')].slice(0, 100)
    const pieces = [], walker = page().createTreeWalker(box, 4)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.data.trim()) pieces.push(n.data)
    return { box, all: [...pieces, ...named.flatMap(n => ['aria-label', 'title', 'alt', 'href'].map(name => own(n).getAttribute(name) || '').filter(Boolean))] }
  }

  // Find a point that really hits it, the way a person would: look, scroll to it if
  // needed, and give the page a moment to enable it or to move something out of the way.
  // `again`: only look whether that point is still the one.
  async function aim(id, again) {
    const el = elOf(id)
    if (el?.isConnected && !rowsSaid.has(id)) {
      const { box, all } = saidAround(el)
      rowsSaid.set(id, rewritten.size === MANY || [...rewritten].some(n => holds(box, n)) ? null : all)
    }
    const spot = again ? await aimOnce(el, false, false) : await aimLong(id)
    if (spot.gone) return spot
    // Under the mouse a row may bring out its tools and say more. Another row would not say all of this too.
    const was = rowsSaid.get(id), { all } = saidAround(el)
    let i = 0
    if (again) for (const text of all) if (was && text === was[i]) i++
    if (again ? i !== was?.length : was?.join('|') !== all.join('|')) spot.changed = true
    return spot
  }

  async function aimLong(id) {
    const until = performance.now() + 600
    // A page that grows as it comes into sight can push the thing out of it: then scroll to it once more.
    for (let tries = 0, spot; ; tries++) {
      spot = await aimOnce(elOf(id), tries === 1 || spot?.unseen)
      if (spot.x !== undefined || spot.gone || (tries && performance.now() > until)) return spot
      if (tries) await sleep(50)
    }
  }

  // ---------------------------------------------------------------- near
  const bare = text => text.toLowerCase().replace(/[\s|:*"'\u2018\u2019\u201c\u201d]+/g, '')

  // The elements that say one of these texts and nothing else.
  function saying(texts) {
    const found = new Set(), longest = Math.max(...texts.map(t => t.length))
    const go = root => {
      const walker = page().createTreeWalker(root, 5)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (own(n).nodeType === 1) {
          const inner = own(n).shadowRoot || (n.tagName === 'IFRAME' && insideDocument(n))
          if (inner) go(inner)
          continue
        }
        const text = bare(n.data)
        if (!text || !texts.some(t => t.includes(text))) continue
        for (let at = parentOf(n), said; at && (said = bare(own(at).textContent)).length <= longest; at = parentOf(at)) {
          if (texts.includes(said)) { found.add(at); break }
        }
      }
    }
    go(document)
    return [...found]
  }

  // A message like "Oak lamp was removed" speaks of a row, and is none.
  const isMessage = el => (/^(alert|status|log)$/.test(role(el)) || /^(polite|assertive)$/.test(attr(el, 'aria-live'))) && !own(el).querySelector(USABLE)
  const inMessage = el => { for (let n = el; n; n = parentOf(n)) if (isMessage(n)) return true; return false }
  const ROW = 'li,tr,article,[role=row],[role=listitem]'

  // A row the way we print it, without the signs that only we put in.
  const asPage = text => !/ \| /.test(text) ? text : text.split(' | ').map(part => part.replace(/^(-|\^\^|\((icon|image)[^()]*\))$|\((struck out|open|closed|disabled|read-only)\)/g, '').trim()).filter(Boolean).join(' ')

  // All words in a box, with a gap between any two pieces, but not those of `but`.
  function piecesOf(node, but, out = []) {
    if (node === but) return out
    if (node.nodeType === 3) { if (node.data.trim()) out.push(node.data) } else if (node.nodeType === 1 && !SKIP.has(node.tagName)) for (const kid of childNodes(node)) piecesOf(kid, but, out)
    return out
  }

  // For things of the same name: the smallest box around each that also says `near` (or holds the thing `nearId`),
  // and all the boxes around that one. `apart`: the text is in another item of the same list, so it says nothing
  // about this one. `own`: it stands in the item of this one, 2 as it is or 1 as a part of more words. `said`: that
  // item has words that tell it from others, and `near` is none of them.
  function boxes(all, texts, near, nearId) {
    [near, ...texts] = [near, ...texts].map(asPage)
    const spots = nearId ? [elOf(nearId)].filter(Boolean) : saying(texts.map(bare)), want = bare(near), whole = squash(near).toLowerCase()
    const asWords = new RegExp(`(?<![\\p{L}\\p{N}])${whole.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u')
    const has = spots.length ? box => spots.some(s => holds(box, s)) : box => bare(own(box).textContent).includes(want)
    const held = new Map()
    for (const { id } of all) for (let n = elOf(id); n; n = parentOf(n)) held.set(n, (held.get(n) || 0) + 1)
    return all.map(({ id, field, name }) => {
      const el = elOf(id)
      if (!el) return {}
      let item = el, row
      for (let n = el; n && held.get(n) === 1; n = parentOf(n)) { item = n; if (!row && n !== el && own(n).matches(ROW)) row = n }
      const known = rowBoxes.get(el)?.box, tells = box => letters(squash(piecesOf(box, el).join(' '))).replace(letters(name), '') !== ''
      if (!row && known && known !== el && holds(item, known) && holds(known, el)) row = known
      if (row && tells(row)) item = row; else row = undefined
      const inIt = spots.filter(s => holds(item, s)), real = row ? inIt : inIt.filter(s => !inMessage(s) || bare(own(s).textContent) === want)
      const own_ = real.length ? 2 : !inIt.length && !nearId && asWords.test(squash(piecesOf(item).join(' ')).toLowerCase()) ? 1 : 0
      // The only one of its name, in no row that is known, has nothing to be told from.
      const said = !own_ && (row || all.length > 1 ? tells(item) : inIt.length > 0)
      let branch = el, box = parentOf(el)
      while (box && !has(box)) box = parentOf(branch = box)
      if (!box) return { own: own_, said }
      const up = []
      for (let n = parentOf(box); n; n = parentOf(n)) up.push(idOf(n))
      // Items of one list are built alike. A name and the buttons beside it are not.
      const partsOf = item => { const kids = childrenOf(item); return kids.length === 1 ? partsOf(kids[0]) : kids.map(n => own(n).tagName) }
      const more = bare(own(branch).textContent).length > bare(own(el).textContent).length
      const alike = other => {
        if (own(other).tagName === 'THEAD') return true
        if (!more || own(other).tagName !== own(branch).tagName) return false
        if (/^(LI|TR|ARTICLE)$/.test(own(other).tagName)) return !field || !!own(other).querySelector('input,select,textarea')
        const [a, b] = [partsOf(other), partsOf(branch)], few = Math.min(a.length, b.length)
        return few > 1 && Math.max(a.length, b.length) - few < 2 && a.slice(0, few).join() === b.slice(0, few).join()
      }
      const others = childrenOf(box).filter(n => n !== branch && has(n))
      return { box: idOf(box), up, own: own_, said, apart: others.length > 0 && others.every(alike) }
    })
  }

  // ---------------------------------------------------------------- doing
  function tellChange(el) {
    el.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }

  // A search box often asks by itself, once the typing has stopped for a moment.
  function isLive(el) {
    if (el.type === 'search' || /^(searchbox|combobox)$/.test(role(el)) || attr(el, 'aria-autocomplete')) return true
    return /search|filter|find|query|such|busca|cerca|recherch|zoek/i.test([fieldName(el), attr(el, 'placeholder'), el.name, el.id])
  }

  // Put the caret in a field with everything selected. Says so when typing cannot work.
  function grab(id, secret) {
    let el = elOf(id)
    if (!el?.isConnected) return { gone: true }
    if (off(el)) return { off: true }
    if (!/^(INPUT|TEXTAREA)$/.test(el.tagName) && !editable(el)) el = own(el).querySelector('input:not([type=hidden]),textarea,[contenteditable=true],[contenteditable=""]') || el

    if (secret) veil(el, secret)
    if (el.type === 'file') return { file: true }
    if (el.readOnly) return { readOnly: true }
    if (/^(date|time|month|week|color|datetime-local|range)$/.test(el.type)) return { direct: true, type: el.type, id: idOf(el) }
    if ((!('value' in el) && !editable(el) && !el.editContext) || /^(checkbox|radio|submit|button|reset|image)$/.test(el.type)) return { notField: true }
    own(el).scrollIntoView({ block: 'nearest', behavior: 'instant' })
    own(el).focus({ preventScroll: true })
    if (editable(el)) {
      docOf(el).defaultView.getSelection().selectAllChildren(el)
    } else el.select?.()
    const active = focused()
    return { ok: active === el || holds(el, active), id: idOf(el), live: isLive(el), plain: 'value' in el, was: heldBy(el), small: el.tagName === 'INPUT' && isSmall(el), drawn: isSheet(el) }
  }

  // A code editor that draws its text itself takes it with a field that nobody sees, which holds a part of it or nothing.
  function isSheet(el) {
    if (el.tagName !== 'TEXTAREA') return !!el.editContext && !editable(el)
    const flat = n => { const box = own(n).getBoundingClientRect(); return box.width < 4 || box.height < 4 }
    return flat(el) || flat(parentOf(el)) || getComputedStyle(el).opacity === '0'
  }
  function sheet(id) {
    const el = elOf(id)
    if (!el?.isConnected) return { gone: true }
    let box = parentOf(el)
    for (let at; box && (at = own(box).getBoundingClientRect(), at.width < 60 || at.height < 14);) box = parentOf(box)
    let text = own(box)?.innerText ?? ''
    for (const hint of own(box)?.querySelectorAll('[class*=placeholder i]') || []) text = text.replace(own(hint).innerText || '\0', '')
    return { text: clean(text), value: heldBy(el) }
  }
  // Says whether the page took it.
  function paste(id, text) {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', text)
    return !elOf(id)?.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true, composed: true }))
  }

  // A code often has one box per character: narrow fields, all alike, with one box around them.
  const isSmall = el => el.maxLength === 1 || own(el).getBoundingClientRect().width <= 90
  function rowOf(el, most) {
    let row = []
    if (el?.tagName !== 'INPUT' || !isSmall(el)) return row
    const { width, height } = own(el).getBoundingClientRect()
    const like = o => o === el || (o.type === el.type && o.maxLength === el.maxLength && Math.abs(own(o).offsetWidth - width) < 3 && Math.abs(own(o).offsetHeight - height) < 3)
    for (let box = parentOf(el), n = 0; box && n < 6 && row.length < Math.max(4, most); box = parentOf(box), n++) row = [...own(box).querySelectorAll('input')].filter(like)
    return row.length > 3 ? row : []
  }
  // The page may have drawn the first box anew: then the one with the cursor leads to the rest.
  function cells(id, most) {
    const el = elOf(id), here = focused()
    return rowOf(el?.isConnected ? el : here, most).map(o => ({ id: idOf(o), value: o.value, first: o === el, here: o === here, one: o.maxLength === 1, password: o.type === 'password' }))
  }

  // What is typed goes where the cursor is.
  const hide = (id, secret) => { const el = id ? elOf(id) : focused(); if (el && el !== own(docOf(el)).body) veil(el, secret) }

  // The cursor leaves a field the way it does when `to` is clicked. A page may look at where it goes,
  // and takes a moment to put the value in order.
  async function leave(id, to) {
    const el = elOf(id), next = to && elOf(to)
    if (el?.isConnected && focused() === el) {
      own(next)?.focus?.({ preventScroll: true })
      if (focused() === el) own(el).blur()
      await sleep(30)
    }
    return now(id)
  }

  function direct(id, value) {
    const el = elOf(id)
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value)
    tellChange(el)
    return el.value
  }

  function choose(id, wanted) {
    const el = elOf(id)
    if (!el?.isConnected) return { gone: true }
    if (off(el)) return { off: true }
    const want = squash(wanted).toLowerCase(), all = [...el.options]
    const name = o => squash(o.label).toLowerCase()
    // "Pro" is "Pro, 9 a month". But "Niger" is not Nigeria, and "male" is not Female.
    const begins = o => name(o).startsWith(want) && !/^[\p{L}\p{N}]/u.test(name(o).slice(want.length))
    for (const test of [o => name(o) === want, o => o.value.toLowerCase() === want, begins]) {
      const found = all.filter(test)
      if (new Set(found.map(o => o.value)).size > 1) {
        const twins = new Set(found.map(name)).size < found.length
        return { several: found.slice(0, 8).map(o => squash(o.label) + (twins ? ` (${o.value})` : '')) }
      }
      if (!found.length) continue
      if (found[0].disabled) return { off: true }
      if (el.multiple) found[0].selected = true
      else el.selectedIndex = found[0].index
      const value = valueOf(el)
      tellChange(el)
      return { value }
    }
    return { none: all.slice(0, 40).map(o => squash(o.label)) }
  }

  function now(id) {
    const el = elOf(id)
    if (!el?.isConnected) return { gone: true }
    return { value: heldBy(el), length: el.value?.length, on: ticked(el), password: el.type === 'password' }
  }

  // The browser's own "Please fill out this field" bubble is not part of the page.
  function complaint() {
    const el = focused()
    if (own(el)?.willValidate && !el.validity.valid && el.matches(':user-invalid')) return { id: idOf(el), name: fieldName(el), message: el.validationMessage }
    return null
  }

  // Where these words stand, and all that is said there.
  function byText(text) {
    const want = squash(text).toLowerCase()
    let best = null
    const go = root => {
      const walker = page().createTreeWalker(root, 5)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = own(n).nodeType === 3, inner = !text && own(n).shadowRoot
        let el = text ? n.parentElement || hostOf(n) : n
        if (inner) go(inner)
        const said = text ? n.data : n.tagName === 'IMG' ? n.alt : ''
        if (!said || !squash(said).toLowerCase().includes(want)) continue
        if (!el || SKIP.has(own(el).tagName) || !isSeen(el)) continue
        while (getComputedStyle(el).display === 'contents') el = parentOf(el)
        if (!best || said.length < best.size) best = { el, size: said.length }
      }
    }
    go(document)
    return best && [idOf(best.el), best.el.tagName === 'IMG' ? best.el.alt : squash(wordsIn(best.el).join(''))]
  }

  // ---------------------------------------------------------------- quiet
  // A clock or a ticker changes all the time and says nothing about what we just did,
  // so a place that was already changing steadily before `since` does not count.
  const pulses = new WeakMap(), recent = new Set(), watched = new WeakSet()
  const observer = new MutationObserver(records => {
    const now = performance.now()
    for (const record of records) {
      const { target, type } = record
      if (type !== 'attributes') {
        if (rewritten.size < MANY) rewritten.add(target)
        if (pressed && !pressed.left && !holds(aimed, target)) pressed.acted = true
      }
      let pulse = pulses.get(target)
      if (!pulse || now - pulse.last > 1500) pulses.set(target, pulse = { first: now, last: 0, count: 0 })
      if (pulse.last !== now) { pulse.last = now; pulse.count++ }
      recent.add(pulse)
      // What moves without an end is a drawing.
      if (pulse.count < 9 && stirred.size < 200) stir(record)
    }
  })
  const watch = root => {
    if (watched.has(root)) return
    watched.add(root)
    observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true })
  }
  watch(document)

  function watchInside(root) {
    for (const el of own(root).querySelectorAll('*')) {
      const inner = own(el).shadowRoot || (el.tagName === 'IFRAME' && insideDocument(el))
      if (inner) { watch(inner); watchInside(inner) }
    }
  }

  function lastChange(since) {
    let last = 0
    for (const pulse of recent) {
      if (performance.now() - pulse.last > 1000) recent.delete(pulse)
      else if (pulse.count < 4 || pulse.first > since - 250) last = Math.max(last, pulse.last)
    }
    return last
  }

  // ---------------------------------------------------------------- what comes and goes
  // A toast can be gone again before anybody looks. So the words of those are kept: of places that a page keeps for
  // news, and of small boxes that come up at the edge of the window.
  const LIVE = '[role=alert],[role=status],[role=log],[aria-live=polite],[aria-live=assertive]'
  const NO_NEWS = 'dialog,[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[role=tooltip],[role=grid],[data-popper-placement],[aria-live=off]'
  const stirred = new Map(), toasts = []
  let collecting = 0, toastId = 0

  function stir({ type, target, addedNodes, attributeName }) {
    const add = (el, fresh) => { if (el?.nodeType === 1 && !SKIP.has(el.tagName)) stirred.set(el, { fresh, at: performance.now() }) }
    if (type === 'characterData') add(target.parentElement)
    else if (type === 'attributes') { if (!/^(class|style|hidden|open|aria-hidden|data-state)$/.test(attributeName)) return; add(target) }
    else {
      for (let i = 0; i < Math.min(addedNodes.length, 20); i++) add(addedNodes[i], true)
      if (!stirred.has(target)) add(target)
    }
    collecting ||= setTimeout(collect, 50)
  }

  const withPage = () => { const { loadEventEnd = 0 } = performance.getEntriesByType('navigation')[0] || {}; return !loadEventEnd || performance.now() < loadEventEnd + 1000 }
  const plainly = el => own(el).checkVisibility({ visibilityProperty: true, opacityProperty: true })

  function isEdge(el) {
    if (own(el).matches(USABLE + ',header,nav,[role=navigation]') || ![el, own(el).parentElement].some(n => n && getComputedStyle(n).position === 'fixed')) return false
    const box = own(el).getBoundingClientRect(), given = [el.id, el.className, own(el).textContent.slice(0, 300)].join(' ')
    return box.height < 200 && (box.top < innerHeight * .25 || box.bottom > innerHeight * .75) && !/cookie|consent|gdpr|privacy/i.test(given)
  }

  // Its words, when it is seen and is news.
  function newsOf(el) {
    if (own(el).textContent.length > 2000 || own(el).closest(NO_NEWS)) return ''
    const box = own(el).getBoundingClientRect(), text = squash(wordsIn(el).join(''))
    if (box.width < 9 || box.height < 9 || isFar(box) || text.length > 200 || !/\p{L}{2}/u.test(text) || LOADING.test(text)) return ''
    if (own(el).querySelectorAll(USABLE).length > 2 || (!/^(alert|status)$/.test(role(el)) && own(el).matches(LIVE) && own(el).querySelector('img,a[href],h1,h2,h3,h4,h5,h6'))) return ''
    // What is wrong with a field comes and goes while it is filled.
    if (el.id && own(own(el).getRootNode()).querySelector?.(`[aria-describedby~="${CSS.escape(el.id)}"],[aria-errormessage="${CSS.escape(el.id)}"]`)) return ''
    return text
  }

  function collect() {
    clearTimeout(collecting)
    collecting = 0
    const time = performance.now(), found = new Set(), later = []
    let styles = 30
    for (const [el, was] of stirred) {
      if (!own(el).isConnected) continue
      const region = own(el).closest(LIVE), some = region ? [region] : was.fresh ? [...own(el).querySelectorAll(LIVE)].slice(0, 5) : []
      if (!some.length && styles-- > 0 && isEdge(el)) some.push(el)
      for (const one of some) if (plainly(one)) found.add(one); else if (time - was.at < 500) later.push([one, was])
    }
    stirred.clear()
    for (const toast of toasts) {
      if (toast.until) continue
      const el = toast.el.deref(), text = el && own(el).isConnected && plainly(el) ? newsOf(el) : ''
      if (text === toast.text) continue
      if (text.startsWith(toast.text)) toast.text = text
      else toast.until = time
    }
    for (const el of found) {
      const text = newsOf(el)
      if (text && !toasts.some(toast => !toast.until && (toast.text.includes(text) || toast.el.deref() === el))) toasts.push({ n: ++toastId, el: new WeakRef(el), text, since: time, came: withPage() && location.pathname })
    }
    // Nobody can read what is gone at once. And what came with a page goes with it, when a script puts up the next one.
    const missed = toast => toast.until && (toast.until - toast.since < 400 || (toast.until === time && toast.came && toast.came !== location.pathname))
    toasts.splice(0, toasts.length, ...toasts.filter(toast => !missed(toast)).slice(-20))
    for (const [el, was] of later) stirred.set(el, was)
    if (later.length) collecting = setTimeout(collect, 100)
  }

  function seenToasts() {
    if (stirred.size) collect()
    return toasts.map(({ n, text, until }) => ({ n, text, gone: !!until }))
  }

  // True once nothing has changed for `ms`. `ago`: how long ago the action began.
  async function quiet(ms, most, ago = 0) {
    watchInside(document)
    const start = performance.now()
    while (performance.now() - start < most) {
      const left = ms - (performance.now() - Math.max(lastChange(start - ago), start - ms / 2))
      if (left <= 0) return true
      await sleep(Math.min(left + 2, 50))
    }
    return false
  }

  // Plain letters travel to Node several times faster than quotes, marks and other alphabets.
  function pack(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value ?? null))
    return bytes.toBase64?.() ?? btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))
  }

  globalThis.ab = {
    pack, view, aim, slipped, restyled, twin, boxes, grab, cells, sheet, paste, hide, leave, direct, choose, now, complaint, byText, quiet,
    el: elOf,
    box(id) {
      const el = elOf(id), box = own(el)?.getBoundingClientRect()
      return box ? outward(frameAround(el), [box.left, box.top, box.width, box.height]) : null
    },
    out(id, place) { const el = elOf(id); return el ? outward(el, place) : null },
    bring(id) {
      const el = elOf(id), box = el?.getBoundingClientRect()
      if (box && (box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth)) el.scrollIntoView({ block: 'center', behavior: 'instant' })
    },
    // The same for a frame from another site: is this point of it free to press?
    pass(id, x, y) {
      const el = elOf(id)
      if (!el?.isConnected) return { gone: true }
      let spot = pass(el, x, y)
      if (spot.outside) {
        const [left, top] = outOf(el, [x, y])
        scrollBy({ top: top - innerHeight / 2, left: left < 0 || left >= innerWidth ? left - innerWidth / 2 : 0, behavior: 'instant' })
        spot = pass(el, x, y)
      }
      return spot.x === undefined ? covered(spot.over) : spot
    },

    // Some lists draw only the options in sight. Shows the next ones, or the first, and false at the end.
    // A list that hides what is below it moves by the wheel only: then how far to turn it, and if this is its `end`.
    async leaf(ids, first) {
      let hidden, up = 0
      for (let el = ids.map(elOf).find(el => el?.isConnected); el; el = parentOf(el)) {
        const { scrollTop, clientHeight, scrollHeight } = own(el)
        if (scrollHeight < clientHeight + 4) { up++; continue }
        if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) {
          if (up++ < 5 && el !== page().body && scrollHeight > clientHeight + 12 && ids.filter(id => holds(el, elOf(id))).length > 1) hidden ??= { wheel: clientHeight * .85, end: scrollTop + clientHeight > scrollHeight - 4 }
          continue
        }
        if (hidden) break
        own(el).scrollTo({ top: first ? 0 : scrollTop + clientHeight * .85, behavior: 'instant' })
        await sleep(60)
        return own(el).scrollTop !== scrollTop
      }
      return hidden || false
    },

    fileInputs() { return every('input[type=file]').map(idOf) },
    // Moves the page, or the largest box in it that scrolls. Without `where` it only tells how things are:
    // `ways` are the sides on which there is room, but no text yet.
    scroll(where, by) {
      const root = page().scrollingElement || page().documentElement
      const size = el => own(el).clientHeight * own(el).clientWidth
      const big = [...page().querySelectorAll('*')].filter(el => own(el).clientHeight > 200 && own(el).scrollHeight > own(el).clientHeight + 40 && /auto|scroll/.test(getComputedStyle(el).overflowY)).sort((a, b) => size(b) - size(a))[0]
      const around = root.scrollHeight > root.clientHeight + 4 || !big ? root : big, box = own(around)
      const height = around === root ? innerHeight : box.clientHeight
      const from = box.scrollTop, step = by || height * .85, tall = box.scrollHeight
      const to = { top: 0, bottom: tall, up: from - step, down: from + step }[where]
      if (where) box.scrollTo({ top: to, behavior: 'instant' })
      const state = { moved: Math.round(box.scrollTop - from), end: box.scrollTop + height >= box.scrollHeight - 4, height: tall }
      if (where) return state
      const zero = (around === root ? 0 : box.getBoundingClientRect().top) - from, walker = page().createTreeWalker(around, 4)
      let first = Infinity, last = 0
      while (walker.nextNode()) {
        const { height, top, bottom } = walker.currentNode.data.trim() ? own(walker.currentNode.parentElement).getBoundingClientRect() : { height: 0 }
        if (height) { first = Math.min(first, top - zero); last = Math.max(last, bottom - zero) }
      }
      return { ...state, ways: last ? [tall - last > height && 'down', first > height && 'up'].filter(Boolean) : [] }
    },
  }
})()
