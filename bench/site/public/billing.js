import { $, $$, api, toast } from './tool.js'

const { billing, plans } = await api('/api/billing')
let saved = billing
let cycle = billing.cycle

function draw(state) {
  const name = plans[state.plan].name
  const cost = plans[state.plan][state.cycle] * state.seats
  $('#now').textContent = name
  $('#cost').textContent = `${state.seats} ${state.seats === 1 ? 'seat' : 'seats'}, €${cost} per month, billed ${state.cycle}`
  $('#seats').value = state.seats
  for (const button of $$('[data-cycle]')) button.setAttribute('aria-pressed', button.dataset.cycle === cycle)
  for (const card of $$('[data-plan]')) {
    const plan = plans[card.dataset.plan]
    const current = card.dataset.plan === state.plan && cycle === state.cycle
    $('.price', card).textContent = plan.monthly ? `€${plan[cycle]} per seat and month` : 'Free'
    $('button', card).textContent = current ? 'Current plan' : `Switch to ${plan.name}`
    $('button', card).disabled = current
  }
}

async function change(next, said) {
  $('#notice').textContent = ''
  draw({ ...saved, ...next })
  toast(said)
  const reply = await api('/api/billing', 'PATCH', next)
  saved = reply.billing
  if (!reply.ok) {
    cycle = saved.cycle
    $('#toast')?.remove()
    $('#notice').textContent = reply.error
    $('#notice').className = 'error'
  }
  draw(saved)
}

for (const button of $$('[data-cycle]')) button.onclick = () => { cycle = button.dataset.cycle; draw(saved) }
for (const card of $$('[data-plan]')) $('button', card).onclick = () => {
  const plan = card.dataset.plan
  change({ plan, cycle }, `You are now on the ${plans[plan].name} plan`)
}
$('#setSeats').onclick = () => {
  const seats = Number($('#seats').value)
  change({ seats }, `You now have ${seats} seats`)
}
draw(saved)
