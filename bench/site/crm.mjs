// A customer database. The server writes all the HTML; public/crm.js fetches pieces of it (?part=1) and swaps them in.
import { bare, esc, options } from './html.mjs'
import { CITIES, KINDS, PRICES, STAGES, TEAM } from './crm-data.mjs'
import { TODAY } from './seed.mjs'

const PER_LOAD = 25
const NEWEST = 5
const TABS = [['', 'Overview'], ['people', 'People'], ['deals', 'Deals'], ['activity', 'Activity']]
const FIELDS = { phone: 'Phone', street: 'Street', city: 'City', owner: 'Looked after by' }
const slow = ms => new Promise(done => setTimeout(done, ms))

const euro = n => `€${n.toLocaleString('en', { minimumFractionDigits: n % 1 ? 2 : 0 })}`
const day = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
// "Next Sunday" and "today's call" need a day to start from.
const today = new Date(TODAY).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const phone = text => text.replace(/^(\+43)(\d{3})(\d{3})(\d+)$/, '$1 $2 $3 $4')
const said = text => `<p data-toast>${esc(text)}</p>`
const find = ({ state, params }) => state.companies.find(one => one.id === Number(params.id))

const shell = (title, now, body) => bare({
  title: `${title} - Fennimore Cooling`, css: 'crm.css', script: 'crm.js',
  body: `<aside><a class="brand" href="/crm">Fennimore<br>Cooling</a><nav>${[['/crm', 'Customers'], ['/crm/prices', 'Price list']].map(([href, name]) => `<a href="${href}"${href === now ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav><p>${today}<br>Ida Berger<br>Office</p></aside>
<main>${body}</main>`,
})

function rows({ state, query }) {
  const words = (query.get('q') || '').toLowerCase().split(/\s+/).filter(Boolean)
  const city = query.get('city') || ''
  const from = Number(query.get('from')) || 0
  const found = state.companies
    .filter(one => (!city || one.city === city) && words.every(word => `${one.name} ${one.city} ${one.people.map(person => person.name).join(' ')}`.toLowerCase().includes(word)))
    .sort((a, b) => a.name.localeCompare(b.name) || a.city.localeCompare(b.city))
  const more = found.length - from - PER_LOAD
  return `${from ? '' : `<tr class="count"><td colspan="5">${found.length === 1 ? '1 customer' : `${found.length} customers`}</td></tr>`}${found.slice(from, from + PER_LOAD).map(one => `<tr><td><a href="/crm/${one.id}">${esc(one.name)}</a></td><td>${one.city}</td><td><span class="badge ${one.contract.toLowerCase()}">${one.contract}</span></td><td>${one.owner}</td><td>${day(one.activity.at(-1).date)}</td></tr>`).join('\n')}
${more > 0 ? `<tr class="more"><td colspan="5"><button data-get="/crm?${esc(new URLSearchParams({ q: query.get('q') || '', city, from: from + PER_LOAD }))}" data-into="tr">Show ${Math.min(more, PER_LOAD)} more</button></td></tr>` : ''}`
}

async function list(ctx) {
  if (ctx.query.get('part')) return slow(300).then(() => rows(ctx))
  return shell('Customers', '/crm', `<h1>Customers</h1>
<form class="filter" action="/crm" data-into="#rows"><input type="search" name="q" value="${esc(ctx.query.get('q'))}" placeholder="Search by name, town or person" aria-label="Search customers"><select name="city" aria-label="City"><option value="">All cities</option>${options(Object.keys(CITIES), ctx.query.get('city'))}</select></form>
<table><thead><tr><th>Name</th><th>City</th><th>Contract</th><th>Looked after by</th><th>Last contact</th></tr></thead><tbody id="rows">${rows(ctx)}</tbody></table>`)
}

const field = (one, name) => `<div class="field"><dt>${FIELDS[name]}</dt><dd>${esc(name === 'phone' ? phone(one.phone) : one[name])} <button class="pencil" title="Edit" data-get="/crm/${one.id}/field/${name}" data-into=".field"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 14l1-4 8-8 3 3-8 8z" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></button></dd></div>`

const fieldForm = (one, name, value = name === 'phone' ? phone(one.phone) : one[name], error = '') => `<div class="field"><dt>${FIELDS[name]}</dt><dd><form data-post="/crm/${one.id}/field/${name}" data-into=".field">${
  name === 'owner' || name === 'city' ? `<select name="value" aria-label="${FIELDS[name]}">${options(name === 'city' ? Object.keys(CITIES) : TEAM, value)}</select>` : `<input name="value" value="${esc(value)}" aria-label="${FIELDS[name]}">`}
<button class="main">Save</button> <button type="button" data-get="/crm/${one.id}/field/${name}?show=1" data-into=".field">Cancel</button>${error && `<span class="error" role="alert">${error}</span>`}</form></dd></div>`

async function editField(ctx) {
  await slow(200)
  const one = find(ctx)
  return one && FIELDS[ctx.params.field] && (ctx.query.get('show') ? field : fieldForm)(one, ctx.params.field)
}

async function saveField(ctx) {
  await slow(350)
  const one = find(ctx)
  const name = ctx.params.field
  if (!one || !FIELDS[name]) return
  let value = (ctx.body.value || '').trim()
  if (!value) return fieldForm(one, name, value, 'Please fill this in.')
  if (name === 'phone') {
    // However somebody writes a number, it is stored in one way.
    value = value.replace(/[^\d+]/g, '').replace(/^00/, '+').replace(/^0/, '+43')
    if (!/^\+\d{8,15}$/.test(value)) return fieldForm(one, name, ctx.body.value, 'This is not a phone number.')
  }
  one[name] = value
  return field(one, name) + said('Saved')
}

const overview = one => `<dl>${Object.keys(FIELDS).map(name => field(one, name)).join('\n')}</dl>
<details><summary>Contract and prices</summary><table class="small"><tr><th>Service contract</th><td>${one.contract === 'None' ? 'No contract' : one.contract}</td></tr><tr><th>Customer since</th><td>${one.since}</td></tr><tr><th>Discount on hourly prices</th><td>${one.discount ? `${one.discount} %` : 'None'}</td></tr><tr><th>Payment</th><td>30 days after the invoice</td></tr></table></details>
<details><summary>Machines (${one.machines.length})</summary><ul>${one.machines.map(name => `<li>${name}</li>`).join('')}</ul></details>
<details><summary>Billing address</summary><p>${esc(one.name)}<br>${esc(one.street)}<br>${one.city}<br>Austria</p></details>`

const people = one => `<ul class="people">${one.people.map(person => `<li><b>${esc(person.name)}</b> <span>${person.role}</span><br>Direct line ${phone(person.phone)}<br><a href="mailto:${person.email}">${person.email}</a></li>`).join('\n')}</ul>`

const deals = (one, won) => `${one.deals.length ? `<table><thead><tr><th>Deal</th><th>Amount</th><th>Stage</th></tr></thead><tbody>${one.deals.map(deal => `<tr><td>${deal.title}</td><td>${euro(deal.value)}</td>
<td><form data-post="/crm/${one.id}/deals/${deal.id}" data-into="#panel" data-auto><select name="stage" aria-label="Stage of ${deal.title}">${options(STAGES, deal.stage)}</select></form></td></tr>`).join('\n')}</tbody></table>
<p class="sum">Still open: ${euro(one.deals.filter(deal => !['Won', 'Lost'].includes(deal.stage)).reduce((sum, deal) => sum + deal.value, 0))}</p>` : '<p>There are no deals with this customer yet.</p>'}
${won ? `<dialog aria-labelledby="won"><form data-post="/crm/${one.id}/deals/${won.deal.id}" data-into="#panel"><h2 id="won">Deal won</h2><p>${won.deal.title}, ${esc(one.name)}</p><input type="hidden" name="stage" value="Won"><label>Agreed amount in euros <input name="value" inputmode="decimal" value="${esc(won.value)}"></label>${won.error ? `<p class="error" role="alert">${won.error}</p>` : ''}<div class="bar"><button type="button" data-close>Cancel</button> <button class="main">Mark as won</button></div></form></dialog>` : ''}`

async function saveDeal(ctx) {
  await slow(300)
  const one = find(ctx)
  const deal = one?.deals.find(deal => deal.id === Number(ctx.params.deal))
  const { stage, value } = ctx.body
  if (!deal || !STAGES.includes(stage)) return
  if (stage === 'Won') {
    if (value === undefined) return deals(one, { deal, value: deal.value })
    // 4800, 4,800 and €4,800.00 are the same amount.
    const amount = Number(String(value).replace(/[€\s]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.'))
    if (!(amount > 0)) return deals(one, { deal, value, error: 'Please enter an amount.' })
    deal.value = amount
  }
  deal.stage = stage
  return deals(one) + said(stage === 'Won' ? 'Well done! The deal is won.' : `Moved to "${stage}"`)
}

const entry = item => `<li><span class="kind">${item.type}</span> <b>${day(item.date)}</b>, ${item.by}<p>${esc(item.text)}</p></li>`
const sorted = one => one.activity.toSorted((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
const activity = (one, was = {}, error = '') => `<form class="log" data-post="/crm/${one.id}/activity" data-into="#panel"><div class="bar"><label>Kind <select name="type">${options(KINDS, was.type || 'Note')}</select></label> <label>Date <input type="date" name="date" value="${esc(was.date || TODAY)}" max="${TODAY}"></label></div>
<textarea name="text" rows="3" placeholder="What happened?" aria-label="Text">${esc(was.text)}</textarea>${error && `<p class="error" role="alert">${error}</p>`}<button class="main">Add to the log</button></form>
<ol class="entries">${sorted(one).slice(0, NEWEST).map(entry).join('\n')}
${one.activity.length > NEWEST ? `<li class="more"><button data-get="/crm/${one.id}/older" data-into="li">Show older entries</button></li>` : ''}</ol>`

async function addEntry(ctx) {
  await slow(350)
  const one = find(ctx)
  if (!one) return
  const { type, date, text = '' } = ctx.body
  if (!text.trim() || !KINDS.includes(type) || !/^\d{4}-\d\d-\d\d$/.test(date) || date > TODAY) return activity(one, ctx.body, text.trim() ? 'Please check the date.' : 'Please write a few words.')
  one.activity.push({ id: one.activity.length + 1, type, date, by: 'You', text: text.trim() })
  return activity(one) + said('Added to the log')
}

const older = ctx => slow(300).then(() => sorted(find(ctx)).slice(NEWEST).map(entry).join('\n'))

const tab = (path, panel) => async ctx => {
  const one = find(ctx)
  if (!one) return
  if (ctx.query.get('part')) return slow(250).then(() => panel(one))
  return shell(`${one.name}, ${one.city}`, '', `<p class="back"><a href="/crm">All customers</a></p><header><h1>${esc(one.name)}</h1> <span>${one.city}</span> <span class="badge ${one.contract.toLowerCase()}">${one.contract}</span></header>
<nav class="tabs" aria-label="${esc(one.name)}">${TABS.map(([to, name]) => `<a href="/crm/${one.id}${to && `/${to}`}"${to === path ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav>
<section id="panel">${panel(one)}</section>`)
}

const prices = () => shell('Price list', '/crm/prices', `<h1>Price list</h1><p>Prices per hour, without VAT. The way to the customer is included. If a customer has a discount, take it off these prices.</p>
${Object.entries(PRICES).toReversed().map(([year, list]) => `<details><summary>${year}${year > TODAY.slice(0, 4) ? ' (from 1 January)' : ''}</summary><table><thead><tr><th rowspan="2">Contract</th><th rowspan="2">Planned visit</th><th colspan="3">Emergency</th></tr><tr><th>Monday to Friday, 7:00 to 18:00</th><th>At night and on Saturday</th><th>Sunday and public holidays</th></tr></thead><tbody>${Object.entries(list).map(([name, row]) => `<tr><th>${name === 'None' ? 'No contract' : name}</th>${row.map(price => `<td>${euro(price)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`).join('\n')}`)

export default {
  'GET /crm': list, 'GET /crm/prices': prices,
  'GET /crm/:id': tab('', overview), 'GET /crm/:id/people': tab('people', people), 'GET /crm/:id/deals': tab('deals', deals), 'GET /crm/:id/activity': tab('activity', activity),
  'GET /crm/:id/older': older,
  'GET /crm/:id/field/:field': editField, 'POST /crm/:id/field/:field': saveField,
  'POST /crm/:id/deals/:deal': saveDeal, 'POST /crm/:id/activity': addEntry,
}
