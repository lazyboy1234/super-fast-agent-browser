// Travel claims the way an office portal from 2008 does them: every click is a page from the server, forms sit in tables, no script.
import { esc, options } from './html.mjs'
import { TODAY } from './seed.mjs'
import { CENTRES, COUNTRIES, ME, TYPES } from './claims-data.mjs'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MEALS = { breakfast: 7, lunch: 14, dinner: 14 }
const PER_DAY = 35
const STATUS = { Draft: 'Draft, not submitted', Returned: 'Returned to you', 'In review': 'With the finance office', Paid: 'Paid' }
const STEPS = [['trip', 'Trip'], ['costs', 'Costs'], ['meals', 'Free meals'], ['check', 'Check and submit']]
const SAID = { saved: 'has been saved.', added: 'The cost was added.', changed: 'The cost was changed.', removed: 'The cost was removed.', deleted: 'The draft was deleted.' }

const number = one => `TR-${String(one.id).slice(0, 2)}-${String(one.id).slice(2)}`
const euro = n => `&euro; ${n.toFixed(2)}`
const day = iso => iso.split('-').reverse().join('.')
const days = one => { const list = []; for (let at = Date.parse(one.from); at <= Date.parse(one.to); at += 86400000) list.push(new Date(at).toISOString().slice(0, 10)); return list }
const mine = one => one.costs.filter(cost => cost.paid === 'me').reduce((sum, cost) => sum + cost.amount, 0)
const allowance = one => days(one).length * PER_DAY - one.meals.reduce((sum, meal) => sum + MEALS[meal.split(' ')[1]], 0)
const open = one => ['Draft', 'Returned'].includes(one.status)
const find = ({ state, params }) => state.claims.find(one => one.id === Number(params.id))

const shell = (title, body) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(title)} - Staff Services</title>
<link rel="stylesheet" href="/public/claims.css">
</head>
<body>
<table class="frame" cellspacing="0" role="presentation"><tr><td colspan="2" class="banner">Brackwater College <span>Staff Services</span></td></tr>
<tr><td class="side"><b>Travel</b><a href="/claims">My claims</a><a href="/claims/new">New claim</a><a href="/claims/rules">Travel rules</a><p>Signed in as<br>${ME.name}<br>Staff no. ${ME.number}</p></td>
<td class="content"><h1>${esc(title)}</h1>
${body}</td></tr></table>
<script src="/public/hello.js"></script>
</body>
</html>`

const row = (label, field, help = '') => `<tr><td class="label">${label}</td><td>${field}${help && ` <span class="help">${help}</span>`}</td></tr>`
// The three lists of a date and the grid of the meals have no labels, as so often. Every other field has one.
const asked = (id, label, field, help) => row(`<label for="${id}">${label}</label>`, field.replace(/^<\w+/, `$& id="${id}"`), help)
const said = text => text ? `<p class="said">${text}</p>` : ''
const wrong = list => list.length ? `<div class="wrong"><b>Please correct the following:</b><ul>${list.map(text => `<li>${text}</li>`).join('')}</ul></div>` : ''
const radio = (name, value, label, now) => `<label><input type="radio" name="${name}" value="${value}"${now === value ? ' checked' : ''}> ${label}</label>`
// The first button of a form is the one that Enter presses, so "Continue" comes first here and the styles put it on the right.
const buttons = (back, next = 'Continue &gt;&gt;') => `<div class="buttons"><input type="submit" name="do" value="${next}"><input type="submit" name="do" value="Save and close">${back ? '<input type="submit" name="do" value="&lt;&lt; Back">' : ''}</div>`

const dateField = (name, iso) => {
  const [y, m, d] = iso ? iso.split('-').map(Number) : []
  return `<select name="${name}_d">${options([['', 'Day'], ...Array.from({ length: 31 }, (_, i) => i + 1)], d ?? '')}</select> <select name="${name}_m">${options([['', 'Month'], ...MONTHS.map((month, i) => [i + 1, month])], m ?? '')}</select> <select name="${name}_y">${options([['', 'Year'], 2025, 2026, 2027], y ?? '')}</select>`
}
function dateOf(body, name) {
  const [y, m, d] = ['y', 'm', 'd'].map(part => Number(body[`${name}_${part}`]))
  const date = new Date(Date.UTC(y, m - 1, d))
  return y && m && d && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : ''
}

const head = (one, step) => `<table class="steps" cellspacing="0"><tr>${STEPS.map(([path, name], i) => `<td${path === step ? ' class="now"' : ''}>${i + 1}. ${one && path !== step ? `<a href="/claims/${one.id}/${path}">${name}</a>` : name}</td>`).join('')}</tr></table>
${one ? `<p>Claim <b>${number(one)}</b>, status: <b>${STATUS[one.status]}</b></p>${one.note && one.status === 'Returned' ? `<div class="note"><b>Message from the finance office:</b> ${esc(one.note)}</div>` : ''}` : ''}`

function list({ state, query }) {
  const year = query.get('year') || '2026'
  const found = state.claims.filter(one => year === 'all' || one.from.startsWith(year)).sort((a, b) => b.id - a.id)
  const about = query.get('claim') ? `Claim ${esc(query.get('claim'))} ` : ''
  return shell('My claims', `${said(SAID[query.get('said')] && about + SAID[query.get('said')])}<form action="/claims"><label>Year <select name="year">${options([['2026', '2026'], ['2025', '2025'], ['all', 'All years']], year)}</select></label> <input type="submit" value="Show"></form>
<table class="data" cellspacing="0"><tr><th>Number</th><th>Trip</th><th>From</th><th>To</th><th>Amount</th><th>Status</th><th></th></tr>
${found.map(one => `<tr><td class="number">${number(one)}</td><td>${esc(one.place)}, ${one.country}</td><td>${day(one.from)}</td><td>${day(one.to)}</td><td class="money">${euro(mine(one) + allowance(one))}</td><td${one.status === 'Returned' ? ' class="red"' : ''}>${STATUS[one.status]}</td>
<td><a href="/claims/${one.id}">View</a>${open(one) ? ` <a href="/claims/${one.id}/trip">Edit</a>` : ''}${one.status === 'Draft' ? ` <a href="/claims/${one.id}/delete">Delete</a>` : ''}</td></tr>`).join('\n')}</table>
<p><a href="/claims/new">Start a new claim</a></p>`)
}

// After every step: on to the next one, back, or out to the list.
function onward(one, body, step) {
  const at = STEPS.findIndex(([path]) => path === step)
  if (body.do === 'Save and close') return { go: `/claims?said=saved&claim=${number(one)}` }
  return { go: `/claims/${one.id}/${STEPS[at + (/Back/.test(body.do) ? -1 : 1)][0]}` }
}
// Only drafts and returned claims can be changed.
const edit = step => ctx => {
  const one = find(ctx)
  if (one) return open(one) ? step(ctx, one) : { go: `/claims/${one.id}` }
}

function trip(one, was, errors = []) {
  return shell(one ? 'Edit claim' : 'New claim', `${head(one, 'trip')}${wrong(errors)}<form method="post"><table class="form" cellspacing="0">
${asked('purpose', 'Purpose of the trip', `<input type="text" name="purpose" size="48" value="${esc(was.purpose)}">`)}
${asked('place', 'Town', `<input type="text" name="place" size="30" value="${esc(was.place)}">`)}
${asked('country', 'Country', `<select name="country">${options([['', '-- please choose --'], ...COUNTRIES], was.country || '')}</select>`)}
${row('First day', dateField('from', was.from))}${row('Last day', dateField('to', was.to))}
${asked('centre', 'Cost centre', `<select name="centre">${options([['', '-- please choose --'], ...Object.entries(CENTRES).map(([no, name]) => [no, `${no} ${name}`])], was.centre || '')}</select>`, 'Ask your head of unit if you are not sure.')}
</table>${buttons(false)}</form>`)
}

function saveTrip({ state, body }, one) {
  const { purpose = '', place = '', country = '', centre = '' } = body
  const was = { purpose, place, country, centre, from: dateOf(body, 'from'), to: dateOf(body, 'to') }
  const errors = [
    !purpose && 'Purpose of the trip is missing.', !place && 'Town is missing.', !COUNTRIES.includes(country) && 'Country is missing.', !was.from && 'First day is not a date.', !was.to && 'Last day is not a date.',
    was.from && was.to && was.from > was.to && 'The last day is before the first day.', !CENTRES[centre] && 'Cost centre is missing.',
  ].filter(Boolean)
  if (errors.length) return { status: 422, html: trip(one, was, errors) }
  if (!one) state.claims.push(one = { id: Math.max(...state.claims.map(other => other.id)) + 1, status: 'Draft', costs: [], meals: [], remark: '', note: '' })
  Object.assign(one, was, { meals: one.meals.filter(meal => days(was).includes(meal.split(' ')[0])) })
  return onward(one, body, 'trip')
}

const costTable = (one, links) => `<table class="data" cellspacing="0"><tr><th>Date</th><th>Kind</th><th>Paid by</th><th>Receipt</th><th>Amount</th>${links ? '<th></th>' : ''}</tr>
${one.costs.map((cost, i) => `<tr><td>${day(cost.date)}</td><td>${cost.type}${cost.text ? `: ${esc(cost.text)}` : ''}</td><td>${cost.paid === 'me' ? 'Me' : 'College card'}</td><td>${esc(cost.receipt) || '-'}</td><td class="money">${euro(cost.amount)}</td>${links ? `<td><a href="/claims/${one.id}/costs?change=${i}">Change</a> <a href="/claims/${one.id}/remove?cost=${i}">Remove</a></td>` : ''}</tr>`).join('\n') || `<tr><td colspan="${links ? 6 : 5}">No costs yet.</td></tr>`}</table>`

function costs({ query }, one, was, errors = []) {
  const at = query.get('change')
  // A new cost starts with the month of the trip, so only the day is missing.
  const cost = was || (at === null ? { date: `${one.from.slice(0, 8)}00` } : { ...one.costs[at], amount: one.costs[at]?.amount.toFixed(2) })
  return shell('Edit claim', `${head(one, 'costs')}${said(SAID[query.get('said')])}${wrong(errors)}${costTable(one, true)}
<form method="post" enctype="multipart/form-data"><h2>${at === null ? 'Add a cost' : 'Change a cost'}</h2><table class="form" cellspacing="0">
${asked('type', 'Kind of cost', `<select name="type">${options([['', '-- please choose --'], ...TYPES], cost.type || '')}</select>`)}
${asked('text', 'What was it?', `<input type="text" name="text" size="30" value="${esc(cost.text)}">`, 'Only for "Other".')}
${row('Date', dateField('date', cost.date))}
${asked('amount', 'Amount in euros', `<input type="text" name="amount" size="10" value="${esc(cost.amount)}">`)}
${row('Paid by', `${radio('paid', 'me', 'Me', cost.paid)} &nbsp; ${radio('paid', 'card', 'College card', cost.paid)}`)}
${asked('receipt', 'Receipt', '<input type="file" name="receipt">', one.costs[at]?.receipt ? `Now: ${esc(one.costs[at].receipt)}` : 'Or bring the paper to the finance office.')}
</table><p><input type="submit" name="do" value="${at === null ? 'Add this cost' : 'Change this cost'}">${at === null ? '' : ` <a href="/claims/${one.id}/costs">Cancel</a>`}</p>
${buttons(true)}</form>`)
}

function saveCost(ctx, one) {
  const { body, query } = ctx
  const at = query.get('change')
  const { type = '', text = '', amount = '', paid = '', receipt } = body
  const was = { type, text, amount, paid, date: dateOf(body, 'date') }
  const value = Number(amount.replace(/[€\s]/g, '').replace(',', '.'))
  if (!/this cost/.test(body.do)) {
    const old = one.costs[at]
    const waiting = old ? value !== old.amount || type !== old.type || text !== old.text || was.date !== old.date || paid !== old.paid : type || amount
    if (!waiting) return onward(one, body, 'costs')
    return { status: 422, html: costs(ctx, one, was, [old ? 'You have changed a cost but not saved it. Press "Change this cost", or cancel.' : 'You have filled in a cost but not added it. Press "Add this cost", or empty the fields.']) }
  }
  const errors = [
    !TYPES.includes(type) && 'Kind of cost is missing.', type === 'Other' && !text && 'Please say what it was.', !was.date && 'Date is not a date.',
    was.date && !days(one).includes(was.date) && `The date is outside the trip (${day(one.from)} to ${day(one.to)}).`, !(value > 0) && 'Amount is not a number.', !['me', 'card'].includes(paid) && 'Please choose who paid.',
  ].filter(Boolean)
  if (errors.length) return { status: 422, html: costs(ctx, one, was, errors) }
  const cost = { type, text: type === 'Other' ? text : '', receipt: receipt || (at === null ? '' : one.costs[at].receipt), date: was.date, amount: Math.round(value * 100) / 100, paid }
  if (at === null) one.costs.push(cost)
  else one.costs[at] = cost
  return { go: `/claims/${one.id}/costs?said=${at === null ? 'added' : 'changed'}` }
}

const sure = (title, text, yes, back) => shell(title, `<p>${text}</p><form method="post"><input type="submit" value="${yes}"> &nbsp; <a href="${back}">No, go back</a></form>`)
const askRemove = ({ query }, one) => {
  const cost = one.costs[query.get('cost')]
  return cost && sure('Remove a cost', `Do you want to remove this cost: ${cost.type}${cost.text ? ` (${esc(cost.text)})` : ''}, ${day(cost.date)}, ${euro(cost.amount)}?`, 'Yes, remove it', `/claims/${one.id}/costs`)
}
const remove = ({ query }, one) => { one.costs.splice(query.get('cost'), 1); return { go: `/claims/${one.id}/costs?said=removed` } }

const meals = (ctx, one) => shell('Edit claim', `${head(one, 'meals')}<p>Tick the meals that you did not have to pay for, for example a breakfast that was part of the hotel price. We take them off your daily allowance.</p>
<form method="post"><table class="data" cellspacing="0"><tr><th>Day</th>${Object.keys(MEALS).map(meal => `<th>${meal[0].toUpperCase()}${meal.slice(1)}</th>`).join('')}</tr>
${days(one).map(date => `<tr><td>${day(date)}</td>${Object.keys(MEALS).map(meal => `<td><input type="checkbox" name="${date} ${meal}"${one.meals.includes(`${date} ${meal}`) ? ' checked' : ''}></td>`).join('')}</tr>`).join('\n')}</table>${buttons(true)}</form>`)

function saveMeals({ body }, one) {
  one.meals = days(one).flatMap(date => Object.keys(MEALS).map(meal => `${date} ${meal}`)).filter(meal => body[meal])
  return onward(one, body, 'meals')
}

const summary = one => `<table class="form" cellspacing="0">${row('Purpose', esc(one.purpose))}${row('Trip', `${esc(one.place)}, ${one.country}, ${day(one.from)} to ${day(one.to)}`)}${row('Cost centre', `${one.centre} ${CENTRES[one.centre]}`)}${row('Free meals', one.meals.map(meal => `${day(meal.split(' ')[0])} ${meal.split(' ')[1]}`).join(', ') || 'None')}</table>
${costTable(one)}<table class="form" cellspacing="0">${row('Costs you paid', euro(mine(one)))}${row('Daily allowance', euro(allowance(one)))}${row('<b>We pay you</b>', `<b>${euro(mine(one) + allowance(one))}</b>`)}</table>`

const review = (ctx, one, errors = []) => shell('Edit claim', `${head(one, 'check')}${wrong(errors)}${summary(one)}<form method="post"><p><label>Remarks for the finance office (you can leave this empty)<br><textarea name="remark" cols="60" rows="3">${esc(one.remark)}</textarea></label></p>
<p><label><input type="checkbox" name="true"> I have made this trip for the college and everything above is true.</label></p>${buttons(true, 'Submit claim')}</form>`)

function submit(ctx, one) {
  const { body } = ctx
  one.remark = body.remark || ''
  if (body.do !== 'Submit claim') return onward(one, body, 'check')
  const errors = [!body.true && 'Please confirm that everything is true.', one.from > TODAY && 'This trip has not taken place yet.'].filter(Boolean)
  if (errors.length) return { status: 422, html: review(ctx, one, errors) }
  one.status = 'In review'
  return { go: `/claims/${one.id}?done=1` }
}

const view = ctx => {
  const one = find(ctx)
  return one && shell(`Claim ${number(one)}`, `${ctx.query.get('done') ? said(`Thank you. The claim ${number(one)} was submitted on ${day(TODAY)}. You will hear from the finance office within ten working days.`) : ''}<p>Status: <b>${STATUS[one.status]}</b></p>
${one.note && one.status === 'Returned' ? `<div class="note"><b>Message from the finance office:</b> ${esc(one.note)}</div>` : ''}${summary(one)}${one.remark ? `<p>Your remarks: ${esc(one.remark)}</p>` : ''}<p>${open(one) ? `<a href="/claims/${one.id}/trip">Edit this claim</a> &nbsp; ` : ''}<a href="/claims">Back to my claims</a></p>`)
}

const rules = () => shell('Travel rules', `<h2>What we pay</h2><p>Train in second class, the bus, a taxi if there is no other way, and a hotel up to &euro; 140.00 a night. Entrance fees, maps and presents are private.</p>
<h2>Daily allowance</h2><p>You get ${euro(PER_DAY)} for each day of the trip. For free meals we take off ${euro(MEALS.breakfast)} (breakfast) or ${euro(MEALS.lunch)} (lunch, dinner).</p>
<h2>Receipts</h2><p>Add a copy to each cost or bring the paper to room 114. Claims have to be handed in within three months.</p>`)

const pages = {
  'GET /claims': list, 'GET /claims/rules': rules,
  'GET /claims/new': () => trip(null, {}), 'POST /claims/new': ctx => saveTrip(ctx),
  'GET /claims/:id': view,
  'GET /claims/:id/trip': edit((ctx, one) => trip(one, one)), 'POST /claims/:id/trip': edit(saveTrip),
  'GET /claims/:id/costs': edit((ctx, one) => costs(ctx, one)), 'POST /claims/:id/costs': edit(saveCost),
  'GET /claims/:id/remove': edit(askRemove), 'POST /claims/:id/remove': edit(remove),
  'GET /claims/:id/meals': edit(meals), 'POST /claims/:id/meals': edit(saveMeals),
  'GET /claims/:id/check': edit((ctx, one) => review(ctx, one)), 'POST /claims/:id/check': edit(submit),
  'GET /claims/:id/delete': edit((ctx, one) => sure('Delete a draft', `Do you want to delete the draft ${number(one)} (${esc(one.place)})?`, 'Yes, delete it', '/claims')),
  'POST /claims/:id/delete': edit(({ state }, one) => { if (one.status === 'Draft') state.claims.splice(state.claims.indexOf(one), 1); return { go: '/claims?said=deleted' } }),
}

// Every page takes its time, a click on "Continue" is two of them.
export default Object.fromEntries(Object.entries(pages).map(([path, page]) => [path, async ctx => { await new Promise(done => setTimeout(done, 180)); return page(ctx) }]))
