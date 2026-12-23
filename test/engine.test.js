// The engine against a real Chrome. What counts is what the test server received.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { PASSWORD, startSite } from './site.js'

const HOME = process.env.AGENT_BROWSER_HOME = mkdtempSync(join(tmpdir(), 'agent_browser-test-'))
const { findChrome, join_, launch, stop } = await import('../src/chrome.js')
const { Browser, Tab } = await import('../src/browser.js')

const downloads = join(HOME, 'downloads')
const begin = async options => new Browser(await launch(options), { size: [1280, 720], downloads }).start()
let site, browser

before(async () => {
  mkdirSync(downloads, { recursive: true })
  site = await startSite()
  browser = await begin({ profile: 'main' })
})
after(async () => {
  await browser?.close()
  site?.close()
  rmSync(HOME, { recursive: true, force: true, maxRetries: 5 })
})

const text = view => view.lines.map(l => l.text.replace(/[\uE000-\uE004]/g, '')).join('\n')
const lineOf = (view, control) => view.lines[control.line].text.replace(/[\uE000-\uE004]/g, '')

function find(view, name, { kind, near } = {}) {
  const found = [...view.controls.values()].filter(c => (!kind || c.kind === kind) && (c.name === name || c.also?.includes(name)) && (!near || lineOf(view, c).includes(near)))
  assert.equal(found.length, 1, `"${name}" found ${found.length} times in\n${text(view)}`)
  return found[0]
}

async function visit(path, owner = 'me') {
  const tab = await browser.open(owner)
  const { error } = await tab.goto(site.url + path)
  assert.equal(error, undefined)
  return tab
}

async function look(tab, ...expected) {
  const view = await tab.view(), all = text(view)
  for (const part of expected) assert.ok(part instanceof RegExp ? part.test(all) : all.includes(part), `no ${part} in\n${all}`)
  return view
}

async function press(tab, name, options) {
  const since = Date.now(), spot = await tab.aim(find(await tab.view(), name, options))
  assert.ok(spot.x !== undefined, `${name}: ${JSON.stringify(spot)}`)
  assert.equal(await tab.click(spot), true, `${name}: the press never arrived`)
  await tab.settle(since)
}

async function fill(tab, name, value, options) {
  const since = Date.now(), control = find(await tab.view(), name, options)
  const held = await tab.ask(control.frame, 'grab', control.id)
  if (held.direct) await tab.ask(control.frame, 'direct', held.id, value)
  else { assert.ok(held.ok, `${name}: ${JSON.stringify(held)}`); await tab.insert(value) }
  await tab.settle(since)
  return (await tab.ask(control.frame, 'now', control.id)).value
}

async function until(check, what, most = 5000) {
  for (const end = Date.now() + most; Date.now() < end; await sleep(20)) if (await check()) return
  assert.fail('never happened: ' + what)
}

const median = numbers => numbers.sort((a, b) => a - b)[numbers.length >> 1]
const timed = async work => { const at = performance.now(); await work(); return performance.now() - at }

// ---------------------------------------------------------------- reading

test('a view has one line per row, nothing from closed menus, and links around blocks', async () => {
  const tab = await visit('/layout.html')
  const view = await look(tab)
  assert.equal(text(view), [
    '[Products](closed)',
    '1. |  upvote |  A small boat crosses the North Sea in winter and lives to tell about it ( example.com)',
    '120 points by  kari  3 hours ago |  44 comments',
    '2. |  upvote |  Why the old lighthouse keeper still writes a letter every single morning ( example.org)',
    '98 points by  ola  5 hours ago |  12 comments',
    ' Twenty places to see',
    'From the fjords to the desert.',
    '[Maybe later Ctrl L]',
    'Pot One | Clay | [Take]',
    'Pot Two | Iron | [Give]',
    'Pot Three | Iron | [Give] [Keep]',
    'Description',
    '1 |  Copper pan | Heavy and wide. | 30 euro | [Remove]',
    'Weather Oslo (image: A grey cloud)',
    'Prices | Loading...',
    'Write to < kari@example.com> today.',
  ].join('\n'))
  assert.equal(find(view, 'Twenty places to see From the fjords to the desert.').kind, 'link')
  assert.equal(view.busy, 'Loading...')
  assert.ok((await tab.ask(tab.main, 'byText', 'grey cloud'))[0] > 0)
  assert.equal(await tab.ask(tab.main, 'byText', 'no such words'), null)
  await press(tab, 'Products')
  await look(tab, '[Products](open)', 'Pricing', '(opens in a new tab)', 'hidden-search=""')
  await tab.close()
})

test('prose keeps the spaces, headings and names of the page, without signs nobody sees', async () => {
  const tab = await visit('/prose.html')
  assert.equal(text(await tab.view()), [
    ' One  Two',
    '# Lighthouse | [12 languages]',
    ' Join the day at the sea',
    'John  Smeaton\'s tower ( 1759) used " lime". [5] It is  solar-powered.',
    '## History | [ edit]',
    '### Towers',
    '### Lamps',
    ' icon File:Türme am Meer.jpg',
    ' The keeper',
    ' fix: the lamp ( #12)  icon change',
    '###  FADO, table lamp, white',
    'Seen from D=1.22\\sqrt{H} miles.',
  ].join('\n'))
  assert.equal(text(await tab.view({ md: true })), [
    'One Two',
    '# Lighthouse | 12 languages',
    'Join the day at the sea',
    'John Smeaton\'s tower (1759) used "lime".[5] It is solar-powered.',
    '## History | [edit]',
    '### Towers',
    '### Lamps',
    'The keeper',
    'fix: the lamp (#12)',
    '### FADO, table lamp, white',
    'Seen from D=1.22\\sqrt{H} miles.',
  ].join('\n'))
  await tab.close()
})

// ---------------------------------------------------------------- forms

test('a React-style form takes typed values and sends them', async () => {
  const tab = await visit('/form.html')
  await look(tab, '[Create account](disabled)', 'Plan="Free" {Free; Pro, 9 a month; Team, 29 a month}')
  assert.deepEqual(await tab.aim(find(await tab.view(), 'Create account')), { off: true })
  assert.equal(await fill(tab, 'E-mail', 'ada'), 'ada')
  await look(tab, 'That is not an e-mail address')
  assert.equal(await fill(tab, 'E-mail', 'ada@example.com'), 'ada@example.com')
  assert.equal(await fill(tab, 'Password', 'correct horse'), '***')
  assert.equal(await fill(tab, 'Born', '1990-12-10'), '1990-12-10')
  assert.equal(await fill(tab, 'Volume', '75'), '75')
  assert.equal(await fill(tab, 'About you', 'Line one\nLine "two" 👋'), 'Line one\nLine "two" 👋')
  const plan = find(await tab.view(), 'Plan')
  assert.deepEqual(await tab.ask(plan.frame, 'choose', plan.id, 'pro'), { value: 'Pro, 9 a month' })
  assert.deepEqual((await tab.ask(plan.frame, 'choose', plan.id, 'gold')).none, ['Free', 'Pro, 9 a month', 'Team, 29 a month'])
  await press(tab, 'I accept the terms')
  await press(tab, 'Create account')
  await look(tab, 'Account created for ada@example.com', '[x] I accept the terms', 'Password="***"')
  assert.deepEqual(site.saved('signup'), [{ email: 'ada@example.com', password: 'correct horse', plan: 'pro', terms: true, born: '1990-12-10', volume: '75', about: 'Line one\nLine "two" 👋' }])
  await tab.close()
})

test('logging in works, is shared by normal tabs and not by fresh ones', async () => {
  const tab = await visit('/account')
  await look(tab, '# Log in')
  await fill(tab, 'E-mail', 'ada@example.com')
  await fill(tab, 'Password', 'wrong')
  await tab.press('Enter')
  await tab.settle(Date.now())
  await look(tab, 'Wrong e-mail or password')
  assert.equal((await tab.view()).status, 401)
  await tab.goto(site.url + '/login.html')
  await fill(tab, 'E-mail', 'ada@example.com')
  await fill(tab, 'Password', PASSWORD)
  await press(tab, 'Log in', { kind: 'button' })
  const view = await look(tab, 'Welcome back, Ada')
  assert.equal(view.url, site.url + '/account')
  const other = await visit('/account', 'someone else')
  await look(other, 'Welcome back, Ada')
  const fresh = await browser.open('stranger', { fresh: true })
  await fresh.goto(site.url + '/account')
  await look(fresh, '# Log in')
  await browser.drop('stranger')
  await other.close()
  await tab.close()
})

test('a link that was changed and taken out is no hindrance for the next click', async () => {
  const tab = await visit(site.page('<p>Lamp <button>Buy</button></p><a id=old href="https://shop.example/news">News</a>').slice(site.url.length))
  const buy = find(await tab.view(), 'Buy')
  await tab.js(`old.textContent = 'Old news'; new Promise(done => setTimeout(() => done(old.remove()), 50))`)
  assert.ok((await tab.aim(buy)).x > 0)
  await tab.close()
})

test('the browser\'s own form bubble is reported', async () => {
  const tab = await visit('/validate.html')
  await press(tab, 'Place order')
  const { message, name } = await tab.ask(tab.main, 'complaint')
  assert.equal(name, 'Name')
  assert.match(message, /fill/i)
  await fill(tab, 'Name', 'Ada')
  await fill(tab, 'Amount', '9')
  await press(tab, 'Place order')
  assert.equal((await tab.ask(tab.main, 'complaint')).name, 'Amount')
  assert.equal(site.saved('order').length, 0)
  await fill(tab, 'Amount', '3')
  await press(tab, 'Place order')
  await look(tab, 'Thank you, order was saved')
  assert.deepEqual(site.saved('order'), [{ name: 'Ada', amount: '3' }])
  await tab.close()
})

test('hidden, styled and drawn boxes can be ticked', async () => {
  const tab = await visit('/choices.html')
  await look(tab, '[ ] Extra cheese Extra cheese', '[ ] Basil', '[ ] Spicy oil', '(o) Small', '( ) Large', '[ ] Home delivery', 'Town 0, Town 1')
  for (const name of ['Extra cheese', 'Basil', 'Spicy oil', 'Large', 'Home delivery']) await press(tab, name)
  const view = await look(tab, '[x] Extra cheese', '[x] Basil', '[x] Spicy oil', '( ) Small', '(o) Large', '[x] Home delivery')
  const drink = find(view, 'Drink'), city = find(view, 'City')
  await tab.ask(tab.main, 'choose', drink.id, 'Water')
  assert.deepEqual(await tab.ask(tab.main, 'choose', drink.id, 'beer'), { value: 'Water, Beer' })
  assert.deepEqual(await tab.ask(tab.main, 'choose', city.id, 'lima'), { off: true })
  assert.equal((await tab.ask(tab.main, 'choose', city.id, 'town 5')).value, 'Town 5')
  assert.equal((await tab.ask(tab.main, 'choose', city.id, 'town')).several.length, 8)
  assert.equal((await tab.ask(tab.main, 'choose', city.id, 'osl')).value, 'Oslo')
  await press(tab, 'Order')
  assert.deepEqual(site.saved('pizza'), [{ cheese: true, basil: true, spicy: true, size: 'large', delivery: true, drinks: ['Water', 'Beer'], city: 'osl' }])
  await tab.close()
})

test('drop-down lists that are not real selects', async () => {
  const tab = await visit('/combo.html')
  await fill(tab, 'Going to', 'v')
  await look(tab, 'Vienna', 'Venice', 'Valencia')
  await press(tab, 'Venice')
  await look(tab, 'Going to="Venice"')
  await press(tab, 'Class', { kind: 'combo' })
  await press(tab, 'Business')
  await press(tab, 'Book')
  await look(tab, 'Class="Business"', 'Booked')
  assert.deepEqual(site.saved('trip').map(t => [t.city, t.class]), [['Venice', 'Business']])
  await tab.close()
})

test('typing survives a page that rebuilds everything on every key', async () => {
  const tab = await visit('/rerender.html')
  const note = find(await tab.view(), 'Write a note')
  assert.ok((await tab.ask(note.frame, 'grab', note.id)).ok)
  await tab.type('Milk & (2) eggs!')
  await tab.settle(Date.now())
  assert.ok((await tab.aim(note)).gone)
  await look(tab, 'Write a note="Milk & (2) eggs!"', '16 letters')
  await press(tab, 'Keep note')
  await look(tab, 'Kept: Milk & (2) eggs!')
  assert.deepEqual(site.saved('note-kept'), [{ text: 'Milk & (2) eggs!' }])
  await tab.close()
})

test('a rich text editor', async () => {
  const tab = await visit('/editor.html')
  assert.equal(await fill(tab, 'Post', 'Hello world', { kind: 'text' }), 'Hello world')
  await tab.press('Enter')
  await tab.type('Second line')
  await press(tab, 'Post', { kind: 'button' })
  await look(tab, 'Posted')
  assert.match(site.saved('post')[0].text, /^Hello world\n+Second line$/)
  await tab.close()
})

test('keys arrive as a keyboard would send them', async () => {
  const tab = await visit('/keys.html')
  await fill(tab, 'Pad', '')
  for (const key of ['(', 'A', 'a', 'Shift+Enter', 'Control+a', 'ArrowDown', 'Escape', 'é']) await tab.press(key)
  await look(tab, 'S-(/Digit9/57 S-A/KeyA/65 a/KeyA/65 S-Shift/ShiftLeft/16 S-Enter/Enter/13 C-Control/ControlLeft/17 C-a/KeyA/65 ArrowDown/ArrowDown/40 Escape/Escape/27 é//0')
  await tab.type('one two')
  await tab.press('Mod+A')
  await tab.type('three')
  assert.equal((await tab.view()).lines.find(l => l.text.includes('Pad=')).text.includes('Pad="three"'), true)

  await fill(tab, 'More', 'first')
  await tab.press('Shift+Enter')
  await tab.type('second')
  assert.equal(site.saved('enter').length, 0)
  await fill(tab, 'Query', 'lamps')
  const since = Date.now()
  await tab.press('Enter')
  await tab.settle(since)
  await look(tab, 'Thank you, enter was saved')
  assert.deepEqual(site.saved('enter'), [{ q: 'lamps', more: 'first\r\nsecond' }])
  await tab.close()
})

// ---------------------------------------------------------------- finding and pressing

test('the right button out of thirty equal ones', async () => {
  const tab = await visit('/list.html')
  const view = await look(tab, 'Lamp 17 | 85 euro | [Add to cart]')
  assert.equal(find(view, 'Lamp 17').href, site.url + '/product/17')
  await press(tab, 'Add to cart', { near: 'Lamp 17 ' })
  await press(tab, 'Add to cart', { near: 'Lamp 30 ' })
  await look(tab, 'Cart: 2')
  assert.deepEqual(site.saved('cart'), [{ id: 17 }, { id: 30 }])
  await tab.close()
})

test('controls keep their key while they live', async () => {
  const tab = await visit('/list.html')
  const first = find(await tab.view(), 'Lamp 3'), again = find(await tab.view(), 'Lamp 3')
  assert.equal(first.key, again.key)
  await tab.goto(site.url + '/list.html')
  assert.equal(tab.alive(first), false)
  assert.deepEqual(await tab.aim(first), { gone: true })
  await tab.close()
})

test('traps: disabled, covered, moving, refused, asked twice, late', async () => {
  const tab = await visit('/traps.html')
  const view = await look(tab, '[Publish](disabled)')
  assert.equal(find(view, 'Publish').off, true)
  assert.deepEqual(await tab.aim(find(view, 'Publish')), { off: true })
  assert.match((await tab.aim(find(view, 'Under the veil'))).covered, /no text/)
  assert.equal(site.saved('under').length, 0)

  await press(tab, 'I have read it')
  await press(tab, 'Publish')
  assert.equal(site.saved('publish').length, 1)

  await press(tab, 'Catch me')
  await look(tab, 'Caught')
  assert.equal(site.saved('moving').length, 1)

  const from = tab.requests.length
  await press(tab, 'Reserve')
  await look(tab, 'Sorry: 409')
  assert.deepEqual(tab.requests.slice(from).map(r => [r.method, r.status]), [['POST', 409]])

  await press(tab, 'Delete account')
  assert.equal(site.saved('deleted').length, 0)
  await press(tab, 'Really delete?')
  await look(tab, 'Account deleted')
  assert.equal(site.saved('deleted').length, 1)

  await press(tab, 'Save later')
  await until(async () => text(await tab.view()).includes('Saved after a while'), 'the late save')
  assert.equal(site.saved('late').length, 1)
  await tab.close()
})

test('a press that a window of Chrome itself swallows is noticed', async () => {
  const tab = await visit('/traps.html')
  await press(tab, 'Count')
  await until(() => site.saved('counted').length === 1, 'the first count')
  await tab.click(await tab.aim(find(await tab.view(), 'Ask for the secret')))
  await sleep(500)
  assert.equal(await tab.click(await tab.aim(find(await tab.view(), 'Count'))), false)
  await tab.goto(site.url + '/traps.html')
  assert.equal(site.saved('counted').length, 1)
  await press(tab, 'Count')
  await until(() => site.saved('counted').length === 2, 'the second count')
  await tab.close()
})

test('a press that Chrome loses is made again, and never counts twice', async () => {
  const tab = await visit('/traps.html'), { mouse } = tab, counted = () => site.saved('counted').length
  const count = find(await tab.view(), 'Count'), from = counted()
  for (const [lost, felt, times] of [[2, true, 1], [4, false, 1], [0, true, 2]]) {
    let left = lost
    tab.mouse = async (type, ...rest) => { if (!/Pressed|Released/.test(type) || left-- <= 0) return mouse.call(tab, type, ...rest) }
    assert.equal(await tab.click(await tab.aim(count)), felt, `${lost} events lost`)
    if (felt) await until(() => counted() === from + times, 'the count')
    await sleep(100)
    assert.equal(counted(), from + times)
  }
  await tab.close()
})

test('a button under a fixed header and a cookie banner', async () => {
  const tab = await visit('/sticky.html')
  const view = await look(tab, 'We use cookies')
  assert.equal(view.lines[find(view, 'Accept all').line].region, 'banner')
  assert.equal(view.lines[find(view, 'Top bar').line].region, 'header')
  await tab.js('scrollTo(0, 660)')
  await press(tab, 'Was this useful?')
  await look(tab, 'Thanks')
  await press(tab, 'Accept all')
  assert.ok(!text(await tab.view()).includes('cookies'))
  assert.equal(site.saved('sticky').length, 1)
  await tab.close()
})

test('components with a shadow tree', async () => {
  const tab = await visit('/shadow.html')
  await look(tab, 'Newsletter', 'Your name=""', '[Subscribe]')
  await fill(tab, 'Your name', 'Ada')
  await press(tab, 'Subscribe')
  await look(tab, 'Subscribed')
  assert.deepEqual(site.saved('subscribe'), [{ name: 'Ada' }])
  await tab.close()
})

test('frames: from another site, inside that one, and from the same site', async () => {
  const tab = await visit('/frames.html')
  const view = await look(tab, 'Pay by card', 'Card number=""', 'Your bank may ask for a code', 'Voucher code=""', 'Below the frames')
  assert.ok(text(view).indexOf('Card number') < text(view).indexOf('Voucher code'))
  assert.notEqual(find(view, 'Card number').frame, tab.main)
  assert.equal(await fill(tab, 'Card number', '4242 4242'), '4242 4242')
  await press(tab, 'Keep this card')
  await press(tab, 'Pay now')
  await look(tab, 'Paid. Thank you', '[x] Keep this card')
  assert.deepEqual(site.saved('card'), [{ card: '4242 4242', keep: 'on' }])
  await press(tab, 'Understood')
  await look(tab, 'Understood, thanks')
  assert.equal(site.saved('note').length, 1)
  await fill(tab, 'Voucher code', 'SAVE10')
  await press(tab, 'Use voucher')
  await look(tab, 'Voucher used')
  assert.deepEqual(site.saved('voucher'), [{ code: 'SAVE10' }])
  await fill(tab, 'Card number', '')
  await tab.type('55')
  await look(tab, 'Card number="55"')
  await tab.close()
})

test('frames that are drawn larger or smaller', async () => {
  const seats = Array.from({ length: 8 }, (_, i) => `<button onclick="this.textContent += ' taken'">Seat ${i + 1}</button>`).join(' ')
  const from = address => ['zoom: 1.4', 'zoom: .7', 'transform: scale(.6)'].map(look => `<div style="${look}"><iframe src="${address}" width=700 height=60></iframe></div>`).join('')
  const near = site.page(seats), far = site.page(seats + from(near)).replace(site.url, site.other), tab = await browser.open('me')
  await tab.goto(site.page(from(near) + from(far).replaceAll('height=60', 'height=400')))
  const last = [...(await tab.view()).controls.values()].filter(c => c.name === 'Seat 8')
  assert.equal(last.length, 3 + 3 + 9)
  for (const seat of last) assert.equal(await tab.click(await tab.aim(seat)), true)
  const said = text(await tab.view())
  assert.deepEqual([said.match(/Seat 8 taken/g).length, said.match(/taken/g).length], [15, 15])
  await tab.close()
})

test('a frame of another site that Chrome forgets to announce, or to prepare, is still read', async () => {
  const { join: attach } = Tab.prototype, { wire } = browser, { send } = wire, missed = new Set()
  const forget = {
    announce: () => { Tab.prototype.join = function (session, frame, more) { return session === this.sessionId || missed.has(frame) ? attach.call(this, session, frame, more) : (missed.add(frame), Promise.resolve()) } },
    prepare: () => { wire.send = (method, params, session, most) => method === 'Page.addScriptToEvaluateOnNewDocument' && [...browser.tabs.values()].every(tab => tab.sessionId !== session) ? Promise.resolve({}) : send.call(wire, method, params, session, most) },
  }
  for (const [what, start] of Object.entries(forget)) {
    start()
    try {
      const tab = await visit('/frames.html', what)
      await look(tab, 'Card number=""', 'Your bank may ask for a code', 'Voucher code=""')
      assert.equal(await fill(tab, 'Card number', '4242'), '4242')
      await tab.close()
    } finally { Tab.prototype.join = attach; wire.send = send }
  }
})

test('a frame that is replaced, moves between sites, or is locked in a sandbox', async () => {
  const tab = await visit('/list.html')
  await tab.js(`document.body.innerHTML = '<iframe id=f src="/note.html"></iframe><iframe id=box sandbox="allow-scripts" src="/note.html"></iframe>'`)
  await until(async () => (text(await tab.view()).match(/Your bank/g) || []).length === 2, 'both frames')
  for (const address of [site.other, site.url, site.other]) {
    await tab.js(`document.querySelector('#f').src = '${address}/voucher.html'`)
    await until(async () => text(await tab.view()).includes('Voucher code'), 'the voucher from ' + address)
    await fill(tab, 'Voucher code', 'A1')
    await look(tab, 'Voucher code="A1"')
    await tab.js(`document.querySelector('#f').src = '${address}/note.html'`)
    await until(async () => (text(await tab.view()).match(/Your bank/g) || []).length === 2, 'the note from ' + address)
  }
  await tab.js(`document.querySelector('#f').remove()`)
  await press(tab, 'Understood')
  await look(tab, 'Understood, thanks')
  await tab.close()
})

test('drag and drop, and dragging with the plain mouse', async () => {
  const tab = await visit('/drag.html')
  let view = await tab.view()
  const card = find(view, 'Paint the door'), [column] = await tab.ask(tab.main, 'byText', 'Finished')
  const at = async id => { const [x, y, w, h] = await tab.ask(tab.main, 'box', id); return { x: x + w / 2, y: y + h / 2 } }
  await tab.drag(await tab.aim(card), await at(column))
  await until(() => site.saved('board').length, 'dragend')
  assert.deepEqual([...new Set(site.saved('board')[0].events)], ['start', 'enter', 'drop', 'end'])
  view = await tab.view()
  assert.ok(text(view).indexOf('Paint the door') > text(view).indexOf('Finished'))
  await tab.drag(await tab.aim(find(view, 'Knob')), await at((await tab.ask(tab.main, 'byText', 'Goal'))[0]))
  await tab.settle(Date.now())
  await look(tab, 'In the goal')
  assert.deepEqual(site.saved('knob'), [{ hit: true }])
  await tab.close()
})

test('files: visible field, hidden field, chooser button, drop zone', async () => {
  const tab = await visit('/upload.html')
  const [photo, contract, notes] = ['photo.png', 'contract.pdf', 'notes.txt'].map(name => { const file = join(HOME, name); writeFileSync(file, 'inside ' + name); return file })
  const view = await look(tab, 'Your photo (file)=""', 'Attach contract (file)=""')
  await tab.setFiles(find(view, 'Attach contract'), [contract])
  assert.equal(await tab.chooseFiles(() => press(tab, 'Choose files'), [photo, notes]), true)
  assert.equal(await tab.chooseFiles(() => tab.click({ x: 5, y: 5 }), [photo]), false)
  await tab.dropFiles(await tab.aim(find(await tab.view(), 'Choose files')), [notes])
  assert.equal(site.saved('dropped').length, 0)
  const [x, y, w, h] = await tab.ask(tab.main, 'box', (await tab.ask(tab.main, 'byText', 'Drop files here'))[0])
  await tab.dropFiles({ x: x + w / 2, y: y + h / 2 }, [photo, notes])
  await tab.settle(Date.now())
  await look(tab, 'contract: contract.pdf (19 bytes)', 'chosen: photo.png', 'chosen: notes.txt', 'dropped: photo.png', 'dropped: notes.txt')
  await tab.setFiles(find(await tab.view(), 'Your photo'), [photo])
  await look(tab, 'Your photo (file)="photo.png"')
  await press(tab, 'Send photo')
  const files = name => site.state.saved.filter(s => s.name === name).flatMap(s => s.files.map(f => [f.name, f.text]))
  assert.deepEqual(files('visible'), [['photo.png', 'inside photo.png']])
  assert.deepEqual(files('contract'), [['contract.pdf', 'inside contract.pdf']])
  assert.deepEqual(files('chosen'), [['photo.png', 'inside photo.png'], ['notes.txt', 'inside notes.txt']])
  assert.deepEqual(files('dropped'), [['photo.png', 'inside photo.png'], ['notes.txt', 'inside notes.txt']])
  await tab.close()
})

// ---------------------------------------------------------------- dialogs, windows, downloads

async function dialogs(browser) {
  const tab = await browser.open('me')
  await tab.goto(site.url + '/dialogs.html')
  await press(tab, 'Alert me')
  assert.deepEqual(tab.alerts, ['Low battery'])
  await look(tab, 'alert closed')

  const from = site.saved('confirm').length
  await press(tab, 'Delete files')
  assert.equal(tab.dialog.type, 'confirm')
  assert.equal(tab.dialog.message, 'Delete 3 files?')
  await assert.rejects(tab.view(), { dialog: true })
  await tab.answer(false)
  await tab.settle(Date.now())
  await look(tab, 'Kept')
  await press(tab, 'Delete files')
  await tab.answer(true)
  await tab.settle(Date.now())
  await look(tab, 'Deleted')
  assert.deepEqual(site.saved('confirm').slice(from), [{ yes: false }, { yes: true }])

  await press(tab, 'Rename')
  assert.deepEqual([tab.dialog.type, tab.dialog.value], ['prompt', 'draft'])
  await tab.answer(true, 'final')
  await tab.settle(Date.now())
  await look(tab, 'Name: final')

  await press(tab, 'Open settings')
  const view = await look(tab, 'Settings')
  assert.equal(view.modal, true)
  assert.equal(view.lines[find(view, 'Nickname').line].region, 'dialog')
  assert.match((await tab.aim(find(view, 'Rename'))).covered, /Settings/)
  await press(tab, 'Save settings')
  assert.equal((await tab.view()).modal, false)

  await press(tab, 'Guard this page')
  assert.deepEqual(await tab.goto(site.url + '/article.html'), {})
  await look(tab, 'The long way north')
  await tab.close()
}
test('alert, confirm, prompt, a page that does not want to be left, and a modal box', () => dialogs(browser))

test('new tabs and windows belong to the one who opened them', async () => {
  const tab = await visit('/popup.html', 'opener')
  await press(tab, 'Open the article')
  assert.equal(tab.children.length, 1)
  const article = await tab.children[0]
  await article.settle(Date.now())
  await look(article, 'The long way north')
  assert.equal(article.owner, 'opener')

  await press(tab, 'Open a small window')
  const small = await tab.children[1]
  await small.settle(Date.now())
  await look(small, 'Child window')
  const spot = await small.aim(find(await small.view(), 'Say yes and close'))
  await small.click(spot).catch(error => assert.equal(error.gone, true))
  await until(() => small.closed, 'the window closing itself')
  await until(async () => text(await tab.view()).includes('The child said yes'), 'the message from the window')

  await press(tab, 'Open a loud window')
  const loud = await tab.children[2]
  await loud.settle(Date.now())
  await look(loud, 'Child window')
  assert.deepEqual(loud.alerts, ['Hello from the new window'])
  assert.equal(browser.tabsOf('opener').length, 3)
  await browser.drop('opener')
  assert.equal(browser.tabsOf('opener').length, 0)
})

// Behind another tab Chrome draws a page once a second, and a click used to wait for that.
test('a tab behind others is as quick as the one in front', async t => {
  const tab = await visit('/popup.html', 'behind')
  await press(tab, 'Open a small window')
  await (await tab.children[0]).settle(Date.now())
  const others = await Promise.all([1, 2, 3].map(n => visit('/list.html', 'behind ' + n)))
  await sleep(1500)
  const heading = async tab => { for (let i = 0; i < 8; i++) assert.equal(await tab.click({ x: 40, y: 40 }), true) }
  const took = await timed(() => Promise.all([tab, ...others].map(heading)))
  t.diagnostic(`8 clicks in each of 4 tabs in ${Math.round(took)} ms`)
  assert.ok(took < 3000, `${took} ms`)
  for (const name of ['behind', 'behind 1', 'behind 2', 'behind 3']) await browser.drop(name)
})

test('downloads end in the folder with their content', async () => {
  const tab = await visit('/download.html'), files = () => [...browser.downloads.values()].filter(f => f.tab === tab)
  await press(tab, 'Download the report')
  await press(tab, 'Make a file')
  await until(() => files().length === 2 && files().every(f => f.state === 'completed'), 'both files')
  assert.deepEqual(files().map(f => f.name), ['report.csv', 'made.txt'])
  assert.deepEqual(files().map(f => readFileSync(f.path, 'utf8')), ['city,sales\nOslo,12\nLima,34\n', 'made here'])
  await look(tab, '# Reports')
  assert.deepEqual(await tab.goto(site.url + '/report.csv'), {})
  await until(() => files()[2]?.state === 'completed', 'the direct download')
  assert.equal(files()[2].path, join(downloads, 'report (1).csv'))
  await look(tab, '# Reports')
  await tab.close()
})

// ---------------------------------------------------------------- reading and waiting

test('a page that never stands still does not hold us up', async () => {
  const tab = await visit('/live.html')
  await sleep(600)
  const before = await tab.view()
  const took = await timed(() => press(tab, 'Buy'))
  assert.ok(took < 700, `took ${took} ms`)
  await look(tab, 'Bought')
  assert.notEqual(text(before), text(await tab.view()))
  assert.equal(site.saved('buy').length, 1)
  await tab.close()
})

test('a request that always hangs does not hold up every click', async () => {
  const tab = await visit('/poll.html')
  await until(() => tab.requests.at(-1).ms > 2500, 'the first long answer')
  const took = await timed(() => press(tab, 'Send'))
  assert.ok(took < 1200, `took ${took} ms`)
  await look(tab, 'Sent 1')
  await tab.close()
})

test('a slow app is waited for only as long as it is honest', async () => {
  const tab = await visit('/slow.html')
  assert.equal((await tab.view()).lines.length, 0)
  await until(async () => (await tab.view()).busy, 'the loading text')
  await until(async () => text(await tab.view()).includes('Dashboard'), 'the real page')
  assert.equal((await tab.view()).busy, '')
  await tab.close()
})

test('moving inside a single-page app, and back', async () => {
  const tab = await visit('/spa/home')
  await look(tab, '# Your home')
  await press(tab, 'Orders')
  const view = await look(tab, '# Your orders')
  assert.equal(view.url, site.url + '/spa/orders')
  const since = Date.now()
  await tab.js('history.back()')
  await tab.settle(since)
  await look(tab, '# Your home')
  assert.equal(tab.url, site.url + '/spa/home')
  await tab.goto(site.url + '/article.html')
  const then = Date.now()
  await tab.js('history.back()')
  await tab.settle(then)
  assert.equal((await look(tab, '# Your home')).url, site.url + '/spa/home')
  await tab.close()
})

test('addresses that do not lead to a page', async () => {
  const tab = await visit('/redirect')
  assert.equal(tab.url, site.url + '/article.html')
  assert.deepEqual(await tab.goto('http://'), { error: 'not a valid address' })
  assert.deepEqual(await tab.goto('http://127.0.0.1:1/'), { error: 'ERR_UNSAFE_PORT' })
  await tab.goto(site.url + '/article.html')
  assert.match((await tab.goto(site.url + '/empty')).error, /did not change/)
  await look(tab, 'The long way north')
  await tab.goto(site.url + '/nope')
  assert.equal((await tab.view()).status, 404)
  await tab.goto(site.url + '/broken')
  assert.equal((await tab.view()).status, 500)
  assert.deepEqual(await tab.goto(site.url + '/hang', 500), { error: 'no answer in 0.5 s' })
  await tab.goto(site.url + '/late/300')
  await look(tab, 'This page took its time')
  await tab.close()
})

test('a long article reads as text', async () => {
  const tab = await visit('/article.html')
  const view = await look(tab, '# The long way north', 'Kari Berg, 3 May')
  assert.equal(view.lines[find(view, 'World').line].region, 'nav')
  const md = text(await tab.view({ md: true, links: true }))
  for (const part of ['## What you need', '- A warm coat', '> Snow does not care', '```\nday 1   Oslo\nday 2   Trondheim\n```', `Kari Berg (${site.url}/authors/kari), 3 May`]) assert.ok(md.includes(part), `no ${part} in\n${md.slice(-900)}`)
  await tab.close()
})

test('tables, endless lists and lists that only exist where you look', async () => {
  const tab = await visit('/table.html')
  await look(tab, /Mia \| 41 \| Oslo\nBen \| 29 \| Lima\nZoe/)
  await press(tab, 'Age')
  await look(tab, /Ben \| 29 \| Lima\nZoe \| 35 \| Rome\nMia/)

  await tab.goto(site.url + '/infinite.html')
  const items = async () => (text(await tab.view()).match(/^Item \d+$/gm) || []).length
  assert.equal(await items(), 20)
  for (const expected of [40, 60]) {
    const since = Date.now()
    await tab.ask(tab.main, 'scroll', 'bottom')
    await tab.settle(since)
    assert.equal(await items(), expected)
  }
  await tab.ask(tab.main, 'scroll', 'bottom')
  await until(async () => text(await tab.view()).includes('You have seen it all'), 'the end of the list')

  await tab.goto(site.url + '/virtual.html')
  await look(tab, 'Row 1 [Open 1]')
  const { moved } = await tab.ask(tab.main, 'scroll', 'down')
  assert.ok(moved > 300 && moved < 400, `moved ${moved}`)
  await tab.settle(Date.now())
  await press(tab, 'Open 12')
  await look(tab, 'Opened 12')
  assert.equal((await tab.ask(tab.main, 'scroll', 'bottom')).end, true)
  await tab.settle(Date.now())
  await look(tab, '[Open 10000]')
  assert.deepEqual(site.saved('open'), [{ row: 12 }])
  await tab.close()
})

test('other alphabets and emoji', async () => {
  const tab = await visit('/languages.html')
  await look(tab, 'مرحبا بالعالم', '👨‍👩‍👧', '漢字かな', 'naïve', 'می‌خواهم', 'שם מלא=""')
  await fill(tab, 'שם מלא', 'עדה 👩‍💻')
  await press(tab, 'إرسال 🚀')
  await look(tab, '✅ تم')
  assert.deepEqual(site.saved('hello'), [{ name: 'עדה 👩‍💻' }])
  await tab.close()
})

test('a page cannot forge our marks or start a new line in a name', async () => {
  const tab = await visit('/hostile.html')
  const view = await tab.view()
  assert.equal(view.controls.size, 3)
  const marks = view.lines.reduce((n, l) => n + (l.text.match(/\uE000\uE001/g) || []).length, 0)
  assert.equal(marks, 3)
  assert.equal(view.lines.reduce((n, l) => n + l.keys.length, 0), 3)
  assert.ok(!/[\uE002-\uE004\x1b\u202a-\u202e]/.test(view.lines.map(l => l.text).join('')))
  for (const { text: line } of view.lines) assert.ok(!line.includes('\n'), line)
  for (const control of view.controls.values()) assert.ok(!/[\n\uE000-\uE004]/.test([control.name, control.value, ...(control.also || [])].join('')))
  assert.ok(!/[\n\uE000-\uE004]/.test(view.title))
  const read = (await tab.view({ md: true })).lines.map(l => l.text).join('\n')
  assert.ok(!/[\uE000-\uE004\x1b]/.test(read))
  await tab.close()
})

test('what the page reports: log, requests, bodies', async () => {
  const tab = await visit('/list.html')
  await tab.js('console.log("hello", 5, { a: 1 }); console.warn("careful"); setTimeout(() => { throw new Error("broken on purpose") })')
  await until(() => tab.log.length === 3, 'three log lines')
  assert.deepEqual(tab.log.map(l => [l.level, l.text]), [['log', 'hello 5 Object'], ['warn', 'careful'], ['error', 'Error: broken on purpose']])
  await tab.js('fetch("/wait/5").then(r => r.text())')
  const request = tab.requests.at(-1)
  await until(() => request.ms !== undefined, 'the end of the request')
  assert.deepEqual([request.status, request.mime, await tab.body(request)], [200, 'application/json', '{"waited":5}'])
  await tab.close()
})

test('running JavaScript in the page', async () => {
  const tab = await visit('/list.html')
  const run = (code, control) => tab.js(code, control)
  assert.deepEqual(await run('1 + 1'), { value: 2 })
  assert.deepEqual(await run('count'), { value: 0 })
  assert.deepEqual(await run('return document.title'), { value: 'Shop' })
  assert.deepEqual(await run('() => document.title'), { value: 'Shop' })
  assert.deepEqual(await run('await Promise.resolve({ a: [1, null] })'), { value: { a: [1, null] } })
  assert.deepEqual(await run('const a = 1; const b = a + 1; b'), { value: 2 })
  assert.deepEqual(await run('null'), { value: null })
  assert.deepEqual(await run('undefined'), { value: undefined })
  assert.deepEqual(await run('0/0'), { value: 'NaN' })
  assert.match((await run('nope.x')).error, /ReferenceError: nope is not defined/)
  assert.match((await run('1 +')).error, /SyntaxError/)
  const lamp = find(await tab.view(), 'Lamp 2')
  assert.deepEqual(await run('el.getAttribute("href")', lamp), { value: '/product/2' })
  assert.deepEqual(await run('el => el.textContent', lamp), { value: 'Lamp 2' })
  assert.deepEqual(await run('(async () => { await null; return [1] })()'), { value: [1] })
  assert.deepEqual(await run('Promise.reject(new Error("no luck"))').then(r => r.error.split(' at')[0].trim()), 'Error: no luck')
  assert.deepEqual(await run('document.querySelector("h1")'), { value: 'h1' })
  assert.deepEqual(await run('new Set([1])'), { value: 'Set(1)' })
  assert.deepEqual(await run('window'), { value: 'Window' })
  assert.deepEqual(await run('document.querySelector'), { value: 'function querySelector() { [native code] }' })
  await tab.close()
})

test('pictures: the window, the whole page, one thing', async () => {
  const tab = await visit('/list.html')
  const size = png => { assert.equal(png.toString('latin1', 1, 4), 'PNG'); return [png.readUInt32BE(16), png.readUInt32BE(20)] }
  assert.deepEqual(size(await tab.shot()), [1280, 720])
  const [width, height] = size(await tab.shot({ full: true }))
  assert.equal(width, 1280)
  assert.ok(height > 1800, `height ${height}`)
  const button = find(await tab.view(), 'Add to cart', { near: 'Lamp 25 ' })
  const [w, h] = size(await tab.shot({ control: button }))
  assert.ok(w > 60 && w < 160 && h > 25 && h < 60, `${w}x${h}`)

  assert.equal((await tab.shot({ type: 'jpeg' })).readUInt16BE(0), 0xffd8)
  const others = await Promise.all(['a', 'b'].map(owner => visit('/list.html', owner)))
  for (let i = 0; i < 9; i++) assert.deepEqual(size(await [tab, ...others][i % 3].shot()), [1280, 720])
  for (const other of others) await other.close()
  await tab.resize(390, 844)
  assert.deepEqual((await tab.js('[innerWidth, innerHeight]')).value, [390, 844])
  await tab.close()
})

// ---------------------------------------------------------------- one Chrome, many users

test('workers run, and nothing calls itself Headless', async () => {
  const from = site.state.visits.length
  const tab = await visit('/workers.html')
  const agents = async () => text(await tab.view()).match(/^(Plain|Shared|Service): Mozilla.*$/gm) || []
  await until(async () => (await agents()).length === 3, 'an answer from all three workers')
  const { value: page } = await tab.js('[navigator.userAgent, navigator.userAgentData.brands.map(b => b.brand + b.version).join()]')
  await tab.goto(site.url + '/popup.html')
  await press(tab, 'Open the article')
  const popup = await tab.children[0]
  await popup.settle(Date.now())
  await tab.goto(site.url + '/workers.html')
  const said = [...page, ...await agents(), (await popup.js('navigator.userAgent')).value, ...site.state.visits.slice(from).flatMap(v => [v.agent, v.hints || 'none'])]
  for (const words of said) assert.ok(words && !/headless/i.test(words), `said ${words}`)
  assert.ok(site.state.visits.slice(from).filter(v => v.path.endsWith('.html')).every(v => v.hints), 'client hints were sent')
  assert.ok(page[1].includes(/Chrome\/(\d+)/.exec(page[0])[1]), page[1])
  await popup.close()
  await tab.close()
})

test('two agents type at the same time without disturbing each other', async () => {
  const notes = ['The quick brown fox jumps', 'Zwölf Boxkämpfer jagen ihn', 'Pack my box with jugs']
  const from = site.saved('note-kept').length
  await Promise.all(notes.map(async (note, i) => {
    const tab = await visit('/rerender.html', 'agent ' + i)
    await fill(tab, 'Write a note', '')
    await tab.type(note)
    await press(tab, 'Keep note')
    await look(tab, 'Kept: ' + note)
    assert.equal((await tab.js('document.hasFocus() && document.visibilityState')).value, 'visible')
  }))
  assert.deepEqual(site.saved('note-kept').slice(from).map(n => n.text).sort(), [...notes].sort())
  assert.equal(browser.tabsOf('agent 1').length, 1)
  await Promise.all(notes.map((_, i) => browser.drop('agent ' + i)))
})

test('twenty tabs at once', async t => {
  const from = site.saved('cart').length
  const took = await timed(() => Promise.all(Array.from({ length: 20 }, async (_, i) => {
    const tab = await visit('/list.html', 'crowd')
    await press(tab, 'Add to cart', { near: `Lamp ${i + 1} ` })
    await look(tab, 'Cart: 1')
  })))
  t.diagnostic(`20 tabs opened, loaded, clicked and read in ${Math.round(took)} ms`)
  assert.deepEqual(site.saved('cart').slice(from).map(c => c.id).sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1))
  assert.equal(browser.tabsOf('crowd').length, 20)
  await browser.drop('crowd')
  assert.equal(browser.tabsOf('crowd').length, 0)
})

test('a tab that closes or crashes lets go of its callers', async () => {
  const tab = await visit('/list.html')
  const waiting = assert.rejects(tab.js('new Promise(() => {})'), { gone: true })
  await tab.close()
  await waiting
  await assert.rejects(tab.view(), /closed/)

  const doomed = await visit('/list.html')
  const crashed = assert.rejects(doomed.js('new Promise(() => {})'), { gone: true })
  doomed.send('Page.crash').catch(() => {})
  await crashed
  assert.equal(doomed.crashed, true)
  await assert.rejects(doomed.view(), /closed|crash/)
  const next = await visit('/list.html')
  await look(next, 'Lamp 30')
  await next.close()
})

test('a page stuck in a loop can be closed, and one that wants to stay too', async () => {
  const stuck = await visit('/list.html')
  await stuck.js('setTimeout(() => { while (true); }, 10)')
  await sleep(50)
  const since = Date.now()
  assert.equal(await stuck.settle(since, 500), false)
  assert.ok(Date.now() - since < 800)
  const guarded = await visit('/dialogs.html')
  await press(guarded, 'Guard this page')
  await Promise.all([stuck.close(), guarded.close()])
  const open = async () => (await browser.wire.send('Target.getTargets')).targetInfos.map(t => t.targetId)
  await until(async () => ![stuck.targetId, guarded.targetId].some(id => browser.tabs.has(id)) && !(await open()).some(id => [stuck.targetId, guarded.targetId].includes(id)), 'both tabs gone')
})

test('joining a Chrome that already runs, without touching its tabs', async () => {
  const person = join(HOME, 'person'), data = join(person, process.platform === 'darwin' ? 'Library/Application Support/Google/Chrome' : '.config/google-chrome')
  const folder = data + (process.platform === 'darwin' ? ' Beta' : '-beta')
  const theirs = spawn(findChrome(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${folder}`, '--no-first-run', '--password-store=basic', '--use-mock-keychain', ...(process.env.AGENT_BROWSER_FLAGS || '').split(' ').filter(Boolean), site.url + '/article.html'], { stdio: 'ignore' })
  try {
    const note = join(folder, 'DevToolsActivePort')
    await until(() => existsSync(note) && readFileSync(note, 'utf8').includes('\n'), 'the port of the other Chrome', 20000)
    const joined = await new Browser(await join_(readFileSync(note, 'utf8').split('\n')[0]), { downloads }).start()
    assert.equal(joined.tabs.size, 0)
    const tab = await joined.open('me')
    await tab.goto(site.url + '/popup.html')
    await press(tab, 'Open the article')
    const article = await tab.children[0]
    await article.settle(Date.now())
    await look(article, 'The long way north')
    await dialogs(joined)
    // Twice each, so that one of them is always the tab in the background.
    for (const each of [tab, article, tab, article]) assert.equal((await each.shot()).toString('latin1', 1, 4), 'PNG')
    const pages = async () => (await (await fetch(`http://127.0.0.1:${readFileSync(note, 'utf8').split('\n')[0]}/json/list`)).json()).filter(t => t.type === 'page').length
    await until(async () => await pages() === 3, 'theirs, ours and the one ours opened')
    await joined.close()
    await until(async () => await pages() === 1, 'only their own tab left')
    assert.equal(theirs.exitCode, null)
    await assert.rejects(join_('1'), /no Chrome answers at/)
    if (process.platform === 'win32') return
    const home = process.env.HOME
    try {
      process.env.HOME = HOME
      await assert.rejects(join_(), /not sharing yet/)
      process.env.HOME = person
      mkdirSync(data, { recursive: true })
      writeFileSync(join(data, 'DevToolsActivePort'), '1\n/devtools/browser/closed-long-ago')
      const found = await join_()
      assert.match((await found.wire.send('Browser.getVersion')).product, /Chrome/)
      found.wire.close()
    } finally { process.env.HOME = home }
  } finally { theirs.kill('SIGKILL') }
})

test('Chrome dying lets go of everybody', async () => {
  const other = await begin({ profile: 'doomed' })
  let told = false
  other.onclose = () => { told = true }
  const tab = await other.open('me')
  await tab.goto(site.url + '/list.html')
  const waiting = assert.rejects(tab.js('new Promise(() => {})'), /browser closed/)
  other.child.kill('SIGKILL')
  await waiting
  assert.deepEqual([told, other.closed, tab.closed], [true, true, true])
  await assert.rejects(tab.view(), /closed/)
  await assert.rejects(other.open('me'), /closed/)
  await other.close()
})

test('a profile that is already open says so', async () => {
  await assert.rejects(begin({ profile: 'main' }), /open in another Chrome/)
  const tab = await visit('/list.html')
  await tab.close()
})

test('a second start keeps the login', async () => {
  const first = await begin({ profile: 'member' })
  let tab = await first.open('me')
  await tab.goto(site.url + '/login.html')
  await tab.js(`document.cookie = 'kept=yes; max-age=9999'`)
  await first.close()
  const second = await begin({ profile: 'member' })
  tab = await second.open('me')
  await tab.goto(site.url + '/login.html')
  assert.match((await tab.js('document.cookie')).value, /kept=yes/)
  await second.close()
  const settings = JSON.parse(readFileSync(join(HOME, 'profiles', 'member', 'Default', 'Preferences'), 'utf8'))
  assert.equal(settings.profile.password_manager_leak_detection, false)
})

test('a visible window', { skip: process.platform === 'linux' && !process.env.DISPLAY && 'no display' }, async () => {
  const shown = await begin({ profile: 'shown', show: true })
  try {
    await dialogs(shown)
    const tab = await shown.open('me')
    await tab.goto(site.url + '/form.html')
    await fill(tab, 'E-mail', 'ada@example.com')
    await look(tab, 'E-mail="ada@example.com"')
    assert.ok(!/headless/i.test((await tab.js('navigator.userAgent')).value))
    await tab.js(`document.cookie = 'memory=only'`)
    const more = await shown.open('me')
    await sleep(1500)
    const took = await timed(async () => { for (let i = 0; i < 8; i++) assert.equal(await tab.click({ x: 5, y: 5 }), true) })
    assert.ok(took < 3000, `8 clicks in a tab behind another: ${took} ms`)
    await Promise.all([tab.close(), more.close()])
    assert.equal(shown.tabs.size, 1, 'an empty tab holds the window')
    const next = await shown.open('me')
    assert.equal(shown.tabs.size, 1)
    await next.goto(site.url + '/form.html')
    assert.match((await next.js('document.cookie')).value, /memory=only/)
  } finally { await shown.close() }
})

test('speed of a warm step', async t => {
  for (const [page, name, limit] of [['/list.html', 'Lamp 5 ', 600], ['/big.html', 'Record 5 ', 1200]]) {
    const tab = await visit(page)
    const button = [...(await tab.view()).controls.values()].filter(c => c.kind === 'button')[4]
    const clicks = [], views = []
    for (let i = 0; i < 9; i++) {
      views.push(await timed(() => tab.view()))
      clicks.push(await timed(async () => { const since = Date.now(); await tab.click(await tab.aim(button)); await tab.settle(since) }))
    }
    const click = median(clicks), view = median(views)
    t.diagnostic(`${page}: click until settled ${click.toFixed(0)} ms, view ${view.toFixed(0)} ms`)
    assert.ok(click + view < limit, `${page}: ${click} + ${view} ms, near ${name}`)
    await tab.close()
  }
})

test('closing leaves no Chrome behind', async () => {
  const chrome = await launch({ profile: 'brief' })
  await stop(chrome)
  assert.ok(chrome.child.exitCode !== null || chrome.child.signalCode !== null)
  assert.throws(() => process.kill(chrome.child.pid, 0))
})
