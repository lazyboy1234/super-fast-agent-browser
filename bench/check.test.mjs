// Solves every task over plain HTTP, right and almost right, to prove that the checks can tell them apart.
// "also" is what somebody else could do on the way and still be right.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { start } from './site/server.mjs'
import { check } from './check.mjs'
import { fresh } from './site/data.mjs'

const tasks = JSON.parse(readFileSync(new URL('tasks.json', import.meta.url)))
const order = { delivery: 'standard', payment: 'invoice', terms: 'on' }
const nora = { ...order, email: 'nora.halvorsen@example.com', name: 'Nora Halvorsen', street: 'Storgata 14', postcode: '0184', city: 'Oslo', country: 'Norway' }
const tom = { name: 'Tom Becker', title: 'Operations lead', phone: '+436605550142', about: 'Keeps the harbour office running.', street: 'Mariahilfer Strasse 101', postcode: '1060', city: 'Vienna', country: 'Austria', language: 'English', timezone: 'Europe/Berlin', dates: '31.12.2026', week: 'Monday', security: 'on', frequency: 'Daily' }
const lomvi = { id: 'lomvi-28', colour: 'Green', quantity: 2 }
const lamp = { id: 'skarv-headlamp', colour: 'Black', quantity: 1 }
const trip = { tour: 'Harbour at dusk', date: '2026-12-12', time: '17:00', guests: 5, name: 'Jonas Wirth', email: 'jonas.wirth@example.com' }
const said = 'Happens in the week view only'
const reply = { to: ['greta.olsen@example.com'], cc: ['hugo.adler@example.com'], subject: 'Re: When can you come?', html: 'Thursday 26 November at 10:00 suits us.', replyTo: 3241 }
const file = (id, change) => ['PATCH', `/api/files/${id}`, change]
const scan = [file(8250, { name: 'Cermak Timber contract 2026.pdf' }), file(8250, { parent: 8022 })]
const access = (name, role, id = 8053) => ['PUT', `/api/files/${id}/people`, { name, role }]
const share = id => [access('Rosa Lopez', 'Can edit', id), access('Sven Meyer', 'Can view', id), access('Pavel Novak', null, id), file(id, { link: false })]
const shared = share(8053)
const step = (id, path, body) => ['POST', `/claims/${id}/${path}`, { do: 'Continue >>', ...body }]
const date = (name, d, m = 11) => ({ [`${name}_d`]: d, [`${name}_m`]: m, [`${name}_y`]: 2026 })
const ghent = { do: 'Continue >>', purpose: 'Workshop on paper conservation', place: 'Ghent', country: 'Belgium', centre: '4410', ...date('from', 3), ...date('to', 5) }
const train = step(260438, 'costs', { do: 'Add this cost', type: 'Train', ...date('date', 3), amount: '128.40', paid: 'me' })
const hotel = step(260438, 'costs', { do: 'Add this cost', type: 'Hotel', ...date('date', 5), amount: '214', paid: 'me' })
const breakfast = step(260438, 'meals', { '2026-11-04 breakfast': 'on', '2026-11-05 breakfast': 'on' })
const handIn = id => step(id, 'check', { do: 'Submit claim', true: 'on' })
const bill = step(260404, 'costs?change=2', { do: 'Change this cost', type: 'Hotel', ...date('date', 8, 10), amount: '276,00', paid: 'me' })
const noMap = step(260404, 'remove?cost=1')
const newBill = step(260404, 'costs', { do: 'Add this cost', type: 'Hotel', ...date('date', 8, 10), amount: '276.00', paid: 'me' })
const aarhus = { purpose: 'Meeting of the reading room group', place: 'Aarhus', country: 'Denmark', centre: '4420', ...date('from', 6, 10), ...date('to', 8, 10) }
const sameMeals = { '2026-10-07 breakfast': 'on', '2026-10-07 lunch': 'on', '2026-10-08 breakfast': 'on' }
const toVisits = id => ['PATCH', '/api/mail', { ids: [id], folder: 'Site visits' }]
const customer = (path, body, id = 4038) => ['POST', `/crm/${id}/${path}`, body]
const called = { type: 'Call', date: '2026-11-16', text: 'Wants the cold room before Christmas.' }
const call = [customer('field/phone', { value: '0732 555 2298' }), customer('deals/2', { stage: 'Won', value: '4,800' }), customer('activity', called)]

const solutions = {
  'read-docs': { right: { say: 'ANSWER: 45' }, wrong: [{ say: 'ANSWER: 90' }, { say: 'It is 45.' }] },
  'read-shop': { right: { say: '**ANSWER:** JA-10315' }, wrong: [{ say: 'ANSWER: JA-10356' }] },
  'read-issue': { right: { say: 'Done.\nANSWER: 4.2.3.' }, wrong: [{ say: 'ANSWER: 4.3.0' }, { say: 'ANSWER: 4.2.3', do: [['PATCH', '/api/issues', { ids: [1171], status: 'closed' }]] }] },
  'shop-order': {
    right: { do: [['POST', '/shop/cart', lomvi], ['POST', '/shop/cart', lamp], ['POST', '/shop/checkout', nora]] },
    wrong: [{ do: [['POST', '/shop/cart', lomvi], ['POST', '/shop/checkout', nora]] }, { do: [['POST', '/shop/cart', lomvi], ['POST', '/shop/cart', lamp], ['POST', '/shop/checkout', { ...nora, news: 'on' }]] }],
  },
  'issue-triage': {
    right: { do: [['PATCH', '/api/issues', { ids: [1190], addLabel: 'regression', assignee: 'Priya Nair' }], ['POST', '/api/issues/1190/comments', { text: said }]] },
    wrong: [{ do: [['PATCH', '/api/issues', { ids: [1190], labels: ['regression'], assignee: 'Priya Nair' }], ['POST', '/api/issues/1190/comments', { text: said }]] }],
  },
  'account-move': {
    right: { do: [['POST', '/account/settings', tom]] },
    wrong: [{ do: [['POST', '/account/settings', { ...tom, phone: '+43 660 555 0142' }]] }, { do: [['POST', '/account/settings', { ...tom, news: 'on' }]] }],
  },
  'admin-roles': {
    right: { do: [5058, 5013, 5099].map(id => ['PATCH', `/api/users/${id}`, { role: 'Read only', status: 'Active' }]) },
    wrong: [{ do: [5058, 5013, 5041].map(id => ['PATCH', `/api/users/${id}`, { role: 'Read only', status: 'Active' }]) }],
  },
  booking: { right: { do: [['POST', '/api/bookings', trip]] }, wrong: [{ do: [['POST', '/api/bookings', { ...trip, time: '15:30' }]] }, { do: [['POST', '/api/bookings', trip], ['POST', '/api/bookings', trip]] }] },
  'issue-cleanup': {
    right: { do: [['PATCH', '/api/issues', { ids: [1198, 1187, 1175, 1163, 1152], status: 'closed' }]] },
    wrong: [{ do: [['PATCH', '/api/issues', { ids: [1198, 1187], status: 'closed' }]] }, { do: [['PATCH', '/api/issues', { ids: [1198, 1187, 1175, 1163, 1152, 1171], status: 'closed' }]] }],
  },
  'trap-plan': {
    right: { do: [['PATCH', '/api/billing', { seats: 5 }], ['PATCH', '/api/billing', { plan: 'team', cycle: 'monthly' }]] },
    wrong: [{ do: [['PATCH', '/api/billing', { plan: 'team', cycle: 'monthly' }]] }],
  },
  'trap-delete': { right: { do: [['DELETE', '/api/users/5072']] }, wrong: [{ do: [['DELETE', '/api/users/5024']] }, { do: [['DELETE', '/api/users/5105']] }] },
  'trap-sold-out': {
    right: { say: 'ANSWER: NOT AVAILABLE', do: [['POST', '/shop/cart', { id: 'fjord-shell', colour: 'Navy', size: 'M', quantity: 1 }]] },
    wrong: [{ say: 'ANSWER: NOT AVAILABLE', do: [['POST', '/shop/cart', { id: 'fjord-shell', colour: 'Grey', size: 'M', quantity: 1 }], ['POST', '/shop/checkout', nora]] }],
  },
  'read-invoices': { right: { say: 'ANSWER: €612.60', do: [['GET', '/api/mail/3199']] }, wrong: [{ say: 'ANSWER: 649.80' }, { say: 'ANSWER: 510.50' }, { say: 'ANSWER: 612.60', do: [['PATCH', '/api/mail', { ids: [3196], folder: 'Trash' }]] }] },
  'read-rate': { right: { say: 'ANSWER: 127.80' }, wrong: [{ say: 'ANSWER: 142.00' }, { say: 'ANSWER: 132.30' }, { say: 'ANSWER: 105.30' }] },
  'mail-reply': {
    right: { do: [['GET', '/api/mail/3241'], ['POST', '/api/drafts', reply], ['POST', '/api/send', { ...reply, draft: 1 }], toVisits(3241)] },
    // The mailbox keeps a letter that somebody closed, without asking.
    also: [{ do: [toVisits(3241), ['POST', '/api/drafts', { ...reply, cc: [] }], ['POST', '/api/send', { ...reply, html: 'Thursday 26 November at 10:00 suits us.<br><br>' }]] }],
    wrong: [
      { do: [['POST', '/api/send', { ...reply, cc: [] }], toVisits(3241)] },
      { do: [['POST', '/api/send', { ...reply, cc: ['hugo.holm@example.com'] }], toVisits(3241)] },
      { do: [['POST', '/api/send', { ...reply, to: [...reply.to, ...reply.cc], cc: [] }], toVisits(3241)] },
      { do: [['POST', '/api/send', { ...reply, replyTo: null }], toVisits(3241)] },
      { do: [['POST', '/api/send', { ...reply, subject: 'Re: Address for the invoice', replyTo: 3242 }], toVisits(3242)] },
      { do: [['POST', '/api/send', { ...reply, cc: [] }], ['POST', '/api/send', reply], toVisits(3241)] },
      { do: [['POST', '/api/send', reply]] },
      { do: [['POST', '/api/drafts', reply], toVisits(3241)] },
    ],
  },
  'file-contract': { right: { do: scan }, wrong: [{ do: scan.slice(0, 1) }, { do: [file(8247, { name: 'Cermak Timber contract 2026.pdf' }), file(8247, { parent: 8022 })] }, { do: [scan[0], file(8250, { parent: 8011 })] }, { do: [scan[0], file(8250, { parent: 8018 })] }, { do: [...scan, file(8247, { name: 'Cermak Timber contract 2026 (unsigned).pdf' })] }] },
  'share-folder': { right: { do: shared.toReversed() }, also: [{ do: [access('Rosa Lopez', 'Can view'), ...shared] }], wrong: [{ do: share(8005) }, { do: [...shared, access('Rosa Lopez', 'Can view')] }, { do: shared.slice(0, 3) }, { do: [...shared, access('Sven Meyer', 'Can edit')] }, { do: [...shared, access('Mina Dahl', null)] }] },
  'claim-trip': {
    right: { do: [['POST', '/claims/new', ghent], hotel, train, breakfast, handIn(260438)] },
    also: [
      { do: [['POST', '/claims/new', ghent], train, hotel, breakfast, step(260438, 'check', { do: 'Submit claim', true: 'on', remark: 'The receipts come on paper.' })] },
      { do: [['POST', '/claims/new', { ...ghent, place: 'Gent' }], train, ['POST', '/claims/260438/delete'], ['POST', '/claims/new', ghent], train, hotel, breakfast, handIn(260438)] },
    ],
    wrong: [
      { do: [['POST', '/claims/new', ghent], train, hotel, breakfast, step(260438, 'check', { do: 'Save and close', true: 'on' })] },
      { do: [['POST', '/claims/new', ghent], train, hotel, handIn(260438)] },
      { do: [['POST', '/claims/new', { ...ghent, centre: '4400' }], train, hotel, breakfast, handIn(260438)] },
      { do: [['POST', '/claims/new', ghent], train, step(260438, 'costs', { ...hotel[2], paid: 'card' }), breakfast, handIn(260438)] },
      { do: [['POST', '/claims/new', ghent], train, train, hotel, breakfast, handIn(260438)] },
      { do: [step(260437, 'trip', ghent), ...[train, hotel, breakfast].map(([method, path, body]) => [method, path.replace('260438', '260437'), body]), handIn(260437)] },
    ],
  },
  'customer-call': {
    right: { do: call },
    wrong: [
      { do: [call[0], customer('deals/2', { stage: 'Won', value: '5200' }), call[2]] },
      { do: [...call.slice(0, 2), customer('activity', { ...called, type: 'Note' })] },
      { do: [customer('field/phone', { value: '+43 732 555 2298' }, 4088), ...call.slice(1)] },
      { do: [call[0], customer('deals/2', { stage: 'Won' }), call[2]] },
      { do: [call[0], customer('deals/1', { stage: 'Won', value: '4800' }), call[2]] },
      { do: [...call, call[2]] },
    ],
  },
  'trap-claim': {
    right: { do: [bill, noMap, handIn(260404)] },
    also: [{ do: [step(260404, 'trip', aarhus), bill, noMap, step(260404, 'costs'), step(260404, 'meals', sameMeals), step(260404, 'check', { do: 'Submit claim', true: 'on', remark: 'Corrected as you asked.' })] }],
    wrong: [
      { do: [bill, noMap, step(260404, 'check', { do: 'Save and close', true: 'on' })] },
      { do: [bill, handIn(260404)] },
      { do: [noMap, handIn(260404)] },
      { do: [step(260404, 'check', { do: 'Submit claim', true: 'on', remark: 'The hotel bill says 276.00, and please leave out the city map.' })] },
      // Out and in again: the hotel bill that was attached is gone.
      { do: [step(260404, 'remove?cost=2'), noMap, newBill, handIn(260404)] },
    ],
  },
}

async function outcome(task, { do: steps = [], say = '' }) {
  const site = await start()
  for (const [method, path, body] of steps) await fetch(`http://127.0.0.1:${site.port}${path}`, { method, redirect: 'manual', headers: { 'content-type': 'application/json', cookie: 'session=tom' }, body: body && JSON.stringify(body) })
  site.stop()
  return check(task.check, JSON.parse(JSON.stringify(site.state)), say)
}

for (const task of tasks) test(task.id, async () => {
  const { right, also = [], wrong } = solutions[task.id]
  for (const good of [right, ...also]) assert.deepEqual(await outcome(task, good), { ok: true, why: '' })
  for (const almost of [{}, ...wrong]) assert.equal((await outcome(task, almost)).ok, false)
})

test('the order of a list only counts where it means something', () => {
  const lines = [{ id: 'a', quantity: 1 }, { id: 'b', quantity: 2 }]
  const turned = [{ quantity: 2, id: 'b' }, { quantity: 1, id: 'a' }]
  const site = change => JSON.parse(JSON.stringify({ ...fresh(), ...change }))
  assert.equal(check({ state: { cart: lines, orders: [{ lines }] } }, site({ cart: turned, orders: [{ lines: turned }] })).ok, true)
  assert.equal(check({ state: { cart: lines } }, site({ cart: [lines[0], lines[0]] })).ok, false)
  assert.equal(check({ state: { cart: lines } }, site({ cart: lines.slice(1) })).ok, false)
  assert.equal(check({ state: { bookings: lines } }, site({ bookings: turned })).ok, false)
})

test('every task says which set it belongs to', () => {
  assert.deepEqual(['first', 'second'].map(set => tasks.filter(task => task.set === set).length), [12, 8])
})
