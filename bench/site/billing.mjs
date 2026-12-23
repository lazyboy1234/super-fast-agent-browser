import { page } from './html.mjs'
import { PLANS } from './data.mjs'

const FEATURES = {
  starter: ['1 project', 'Community help'], studio: ['Unlimited projects', 'Backups for 7 days', 'E-mail support'],
  team: ['Everything in Studio', 'Backups for 30 days', 'Guest access', 'Roles'], business: ['Everything in Team', 'Backups for 90 days', 'Single sign-on', 'Phone support'],
}

const app = ({ state }) => page({
  site: 'Harbor Billing', home: '/billing', title: 'Plan and seats', script: 'billing.js', className: 'billing',
  nav: [['/billing', 'Plan and seats'], ['/admin', 'Users'], ['/issues', 'Issues'], ['/docs', 'Docs']],
  body: `<h1>Plan and seats</h1><p id="notice" role="status"></p><p>Your workspace is on the <b id="now"></b> plan, <span id="cost"></span>.</p>
<h2>Seats</h2><div class="bar"><label>Number of seats <input id="seats" type="number" min="1" max="200" value="${state.billing.seats}"></label><button id="setSeats">Update seats</button></div>
<h2>Plans</h2><div class="tabs" role="group" aria-label="Billing cycle"><button data-cycle="monthly">Monthly</button><button data-cycle="yearly">Yearly, save 15%</button></div>
<div class="cards plans">${Object.entries(PLANS).map(([id, plan]) => `<section data-plan="${id}"><h3>${plan.name}</h3><p class="price"></p><ul>${FEATURES[id].map(f => `<li>${f}</li>`).join('')}</ul><button></button></section>`).join('')}</div>
<h2>Invoices</h2><table><thead><tr><th>Date</th><th>Number</th><th>Plan</th><th>Amount</th></tr></thead><tbody>${[['1 November 2026', 'H-2211'], ['1 October 2026', 'H-2107'], ['1 September 2026', 'H-1998']].map(([day, no]) => `<tr><td>${day}</td><td>${no}</td><td>Studio, 3 seats</td><td>€36.00</td></tr>`).join('')}</tbody></table>`,
})

async function change({ state, body }) {
  await new Promise(done => setTimeout(done, 900))
  const next = { ...state.billing, ...body }
  const plan = PLANS[next.plan]
  if (!(next.seats >= 1 && next.seats <= 200)) return { status: 422, json: { error: 'Choose between 1 and 200 seats.', billing: state.billing } }
  if (next.seats < plan.seats) return { status: 409, json: { error: `Nothing was changed: the ${plan.name} plan starts at ${plan.seats} seats and you have ${next.seats}.`, billing: state.billing } }
  Object.assign(state.billing, next)
  return { json: { billing: state.billing } }
}

export default { 'GET /billing': app, 'GET /api/billing': ({ state }) => ({ json: { billing: state.billing, plans: PLANS } }), 'PATCH /api/billing': change }
