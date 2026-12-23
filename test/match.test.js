import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Handles } from '../src/handles.js'
import { beside, christen, closest, find, nameOf, readings, sameText, splitTarget } from '../src/match.js'
import { parse } from '../src/script.js'
import { view } from './view.js'

const words = text => parse('hover ' + text)[0].words
const keys = found => found.control ? found.control.key : found.several?.map(c => c.key) ?? null

test('the best kind of match wins', () => {
  const page = view(`[Save as draft] [Save] [Do not save]\n[Search orders]\n<Orders>\n<Old orders>`)
  assert.equal(keys(find(page, 'save')), 'Save')
  assert.equal(keys(find(page, 'save as')), 'Save as draft')
  assert.equal(keys(find(page, 'orders old')), 'Old orders')
  assert.equal(keys(find(page, 'Orders')), 'Orders')
  assert.equal(keys(find(page, 'SEARCH  Orders:')), 'Search orders')
  assert.equal(keys(find(page, 'nothing')), null)
})

test('two that fit equally well are never guessed', () => {
  const page = view('Lamp | [Add]\nChair | [Add]')
  assert.deepEqual(keys(find(page, 'Add')), ['Add', 'Add#2'])
})

test('--near takes the closest one, and text before a thing counts more', () => {
  const page = view('# Lamps\nDesk lamp\n4 euro\n[Add]\nFloor lamp\n9 euro\n[Add]\n# Chairs\nOak chair | [Add] | [Delete]\nPine chair | [Add] | [Delete]')
  assert.equal(keys(find(page, 'Add', { near: 'Desk lamp' })), 'Add')
  assert.equal(keys(find(page, 'Add', { near: 'Floor lamp' })), 'Add#2')
  assert.equal(keys(find(page, 'Add', { near: '9 euro' })), 'Add#2')
  assert.equal(keys(find(page, 'Add', { near: 'pine' })), 'Add#4')
  assert.equal(keys(find(page, 'Delete', { near: 'Oak chair' })), 'Delete')
  assert.deepEqual(find(page, 'Add', { near: 'sofa' }), { noNear: true })
})

test('--near goes by what the rows say, then by the title over them, and never by the closest', () => {
  const page = view('header: Ann Hill\n# Members\nBob Lake | [Remove]\nAnn Hill (you) | [Remove]\n# Guests\nCem Moor | [Remove]\nDora was removed')
  const near = text => { const found = find(page, 'Remove', { near: text }); return keys(found) }
  assert.equal(near('Ann Hill'), 'Remove#2')
  assert.equal(near('Guests'), 'Remove#3')
  assert.deepEqual(near('Members'), ['Remove', 'Remove#2'])
  assert.equal(near('Dora'), null)
})

test('only what the verb can use, the open dialog first, and no disabled twin', () => {
  const page = view('[Email]\n{Email}\n[Delete]\ndialog: Delete it? [Delete] [Cancel]\n[Next](disabled)\n[Next]')
  assert.equal(keys(find(page, 'Email', { kinds: ['text'] })), 'Email#2')
  assert.equal(keys(find({ ...page, modal: true }, 'Delete')), 'Delete#2')
  assert.equal(keys(find(page, 'Next')), 'Next#2')
})

test('links to the same address are one, and the main content beats the menu', () => {
  const page = view('nav: <Docs> <Blog>\nmain: <Blog>\nmain: <Docs>')
  assert.equal(keys(find(page, 'Docs')), 'Docs#2')
  const twice = view('<Docs>\n<Docs>')
  for (const c of twice.controls.values()) c.href = 'https://a.example/docs'
  assert.equal(keys(find(twice, 'Docs')), 'Docs')
})

test('a role may come first or last', () => {
  const kinds = text => readings(words(text)).map(r => [r.text, r.kinds?.[0]])
  assert.deepEqual(kinds('button Save'), [['Save', 'button'], ['button Save', undefined]])
  assert.deepEqual(kinds('Save button'), [['Save button', undefined], ['Save', 'button']])
  assert.deepEqual(kinds('"Save button"'), [['Save button', undefined], ['Save', 'button']])
  assert.deepEqual(kinds('Save'), [['Save', undefined]])
})

test('where the field ends and the text begins', () => {
  const page = view('{First name} {First} {Note}')
  const split = text => splitTarget(words(text), page, ['text']).map(part => part.map(w => w.t).join(' '))
  assert.deepEqual(split('First name Ada'), ['First', 'name Ada'])
  assert.deepEqual(split('"First name" Ada'), ['First name', 'Ada'])
  assert.deepEqual(splitTarget(words('First name Ada'), view('{First name}'), ['text'])[1][0].t, 'Ada')
  assert.deepEqual(split('Note say hi'), ['Note', 'say hi'])
  assert.deepEqual(split('field Note hi'), ['field Note', 'hi'])
})

test('what a label stands in front of', () => {
  const page = view('Colour [Pick one]\nPlan\n(Small)\n(Large)\n[Order]\nNothing\nText')
  const names = label => beside(page, label, ['button', 'radio']).map(c => c.key)
  assert.deepEqual(names('Colour'), ['Pick one'])
  assert.deepEqual(names('Plan'), ['Small', 'Large'])
  assert.deepEqual(names('Nothing'), [])
})

test('the closest names, and nothing when nothing is close', () => {
  const page = view('{Password} [Log in] <About us>')
  assert.deepEqual(closest(page, 'Passwort').map(c => c.key), ['Password'])
  assert.deepEqual(closest(page, 'zebra'), [])
})

test('a name for a later run', () => {
  const page = view('[Save]\nLamp | [Add]\nChair | [Add]')
  const name = key => nameOf(page, page.controls.get(key))
  assert.deepEqual(name('Save'), { name: 'Save' })
  assert.deepEqual(name('Add#2'), { name: 'Add', near: 'Chair' })
})

test('a handle stays with its thing when the page draws it again', () => {
  const handles = new Handles(), tab = {}
  const before = view('Lamp | [Add]\nChair | [Add]\n{Note}')
  const number = (page, key) => handles.number(page.controls.get(key), page, tab)
  assert.deepEqual(['Add', 'Add#2', 'Note'].map(k => number(before, k)), [1, 2, 3])

  const after = view('Sofa | [Add]\nLamp | [Add]\nChair | [Add]\n{Note="hi"}', 'new ')
  handles.adopt(after, tab)
  assert.deepEqual(['new Add#2', 'new Add#3', 'new Note'].map(k => number(after, k)), [1, 2, 3])
  assert.equal(number(after, 'new Add'), 4)

  const gone = view('Sofa | [Add]', 'last ')
  handles.adopt(gone, tab)
  assert.equal(gone.controls.has(handles.get(1).key), false)
  assert.equal(number(gone, 'last Add'), 4)
  assert.equal(handles.get(99), undefined)
})

test('two that look the same are not mixed up when one of them is gone', () => {
  const handles = new Handles(), tab = {}, before = view('[Delete]\n[Delete]')
  assert.deepEqual([...before.controls.values()].map(c => handles.number(c, before, tab)), [1, 2])
  const after = view('[Delete]', 'new ')
  handles.adopt(after, tab)
  assert.equal(handles.number([...after.controls.values()][0], after, tab), 3)
})

test('a field keeps its handle when the page swaps it for another one', () => {
  const handles = new Handles(), tab = {}, before = view('Shop | {Search=""} | [Go]')
  const old = before.controls.get('Search')
  assert.equal(handles.number(old, before, tab), 1)
  const after = view('Shop | {Search="lamp"} | <Desk lamp> | <Floor lamp>', 'new ')
  after.controls.get('new Search').kind = 'combo'
  handles.adopt(after, tab)
  assert.equal(handles.now(old, after)?.value, 'lamp')
  assert.equal(handles.number(after.controls.get('new Desk lamp'), after, tab), 2)
})

test('text that stands beside a field or a box names it too, after everything else', () => {
  const page = view('First name\n{fn}\nE-mail: {contact}\nCity | {c7} | Country | {k="Peru"}\n(when) Mornings (when) Evenings\n# Address\n{street}\nStreet | {st2}\n<Edit> {e1}')
  christen(page)
  const named = text => keys(find(page, text, { kinds: ['text', 'radio'] }))
  assert.deepEqual(['first name', 'E-mail', 'City', 'Country', 'Mornings', 'Evenings', 'Address'].map(named),
    ['fn', 'contact', 'c7', 'k', 'when', 'when#2', null])
  assert.equal(named('street'), 'street')
  assert.equal(named('Edit'), null)
  assert.deepEqual(splitTarget(words('First name Ada'), page, ['text']).map(part => part.map(w => w.t)), [['First', 'name'], ['Ada']])

  const list = view('(x) | Buy milk | [Delete]\n(y) | Call Ada | [Delete]')
  for (const c of list.controls.values()) if (c.kind === 'radio') c.name = ''
  for (const line of list.lines) line.text = line.text.replace(/\( \) [xy]/, '( )')
  christen(list)
  assert.deepEqual([...list.controls.values()].map(c => c.name), ['Buy milk', 'Delete', 'Call Ada', 'Delete'])
})

test('a field may write a value in its own way, but not another value', () => {
  const same = [['4242 4242', '42424242'], ['1,000', '1000'], ['1.000', '1000'], ['€ 12.50', '12.50'], ['12,50', '12.50'], ['+43 (660) 555-0142', '+436605550142'],
    ['12/31/2026', '12312026'], ['ADA', 'ada'], ['1,234.50', '1234.5'], ['', '']]
  const other = [['1250', '12.50'], ['12.50', '1250'], ['40', '-40'], ['ab@x.example', 'a+b@x.example'], ['1234', '12345678'], ['436605550142', '+436605550142'], ['7', '007'], ['', 'a'], ['a', '']]
  for (const [got, want] of same) assert.ok(sameText(got, want), `${got} is ${want}`)
  for (const [got, want] of other) assert.ok(!sameText(got, want), `${got} is not ${want}`)
})

test('a disabled button in another card of the list is no twin of the one that can be used', () => {
  const cards = view('Oak lamp | [Add to cart](disabled)\nBrass lamp | [Add to cart]\nPaper lamp | [Add to cart](disabled)')
  for (const c of cards.controls.values()) c.item = true
  assert.deepEqual(keys(find(cards, 'Add to cart')), ['Add to cart', 'Add to cart#2', 'Add to cart#3'])
  assert.equal(keys(find(cards, 'Add to cart', { near: 'Brass lamp' })), 'Add to cart#2')
  assert.equal(keys(find(cards, 'Add to cart', { near: 'Oak lamp' })), 'Add to cart')
  assert.deepEqual(nameOf(cards, cards.controls.get('Add to cart#2')), { name: 'Add to cart', near: 'Brass lamp' })
  const form = view('Name | [Save](disabled)\nMail | [Save]')
  assert.equal(keys(find(form, 'Save')), 'Save#2')
})

test('a word that turns the meaning around counts in other languages, too', () => {
  const taken = (name, want) => keys(find(view(`[${name}]`), want)) !== null
  for (const [name, want] of [['Nicht mehr folgen', 'folgen'], ['Dejar de seguir', 'seguir'], ['Ne plus suivre', 'suivre'], ['Continuer sans accepter', 'accepter'], ["Je n'accepte pas", 'accepte'],
    ['Ohne Konto weiter', 'weiter'], ['Continuar sin aceptar', 'aceptar'], ['Non accettare', 'accettare'], ['Smetti di seguire', 'seguire'], ['Não aceitar', 'aceitar'], ['Deixar de seguir', 'seguir'],
    ['Niet accepteren', 'accepteren'], ['Doorgaan zonder accepteren', 'accepteren'], ['Sluta följa', 'följa'], ['Ikke godta', 'godta'], ['Не принимать', 'принимать'], ['Bez zgody', 'zgody'],
    ['Abo kündigen', 'Abo'], ['Supprimer le compte', 'compte'], ['Eliminar cuenta', 'cuenta'], ['Remover conta', 'conta'], ['Account verwijderen', 'Account'], ['Annulla ordine', 'ordine'], ["Don't save", 'save']]) {
    assert.equal(taken(name, want), false, name)
    assert.equal(taken(name, name), true, name)
  }
  for (const [name, want] of [['Omaha, NE', 'Omaha'], ['Open Sans', 'Open'], ['Comic Sans MS', 'Comic'], ['Taal aanpassen', 'Taal'], ['Pas voorkeuren aan', 'voorkeuren'], ['Non-stop flights', 'flights'], ["Rock n'roll", 'Rock'],
    ['Stain remover', 'Stain'], ['Bez. Mitte', 'Mitte'], ['Wissen testen', 'testen'], ['Mai 2026', '2026'], ['Mostra mai altro', 'Mostra'], ['Nota inteira', 'Nota'], ['Mot de passe', 'Mot'], ['No. 5 lamp', 'lamp']]) assert.equal(taken(name, want), true, name)
})

test('an error that comes beside a field does not name it', () => {
  const before = view('Street | {c7}\n{q9}\n{Town}\nFax\n{f5}')
  christen(before)
  const after = view('Street | This field is required. | {c7}\nThis field is required. | {q9}\nThis field is required. | {Town}\nFax\nDigits only\n{f5}')
  after.controls.get('f5').hints = ['Digits only']
  christen(after, before)
  assert.deepEqual([...after.controls.values()].map(c => c.beside), ['Street', undefined, undefined, 'Fax'])
  const later = view('Street | This field is required. | {c7}\nThis field is required. | {q9}')
  christen(later, after)
  assert.deepEqual([...later.controls.values()].map(c => c.beside), ['Street', undefined])
  // The next question in the same field is no error.
  const first = view('Your name? | {a}'), next = view('Your town? | {a}')
  christen(first)
  christen(next, first)
  assert.equal(next.controls.get('a').beside, 'Your town?')
})
