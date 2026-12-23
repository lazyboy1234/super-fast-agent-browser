import { $, $$, api, esc } from './tool.js'

const form = $('#book')
const list = $('.list')
const calendar = $('.calendar')
const chosen = { tour: '', date: '', time: '', guests: 2 }
let month = new Date(`${form.dataset.today.slice(0, 7)}-01T00:00:00Z`)

const iso = date => date.toISOString().slice(0, 10)
const long = date => new Date(date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

function open(pop, on = pop.hidden) {
  list.hidden = calendar.hidden = true
  pop.hidden = !on
  $('#tour').setAttribute('aria-expanded', !list.hidden)
}

$('#tour').onclick = () => open(list)
for (const item of list.children) item.onclick = () => {
  chosen.tour = $('#tour').textContent = item.textContent
  open(list, false)
  drawTimes()
}

function drawCalendar() {
  const start = (month.getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate()
  const cell = n => {
    const day = iso(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), n)))
    const off = day <= form.dataset.today || new Date(day).getUTCDay() === 1 || day.endsWith('-12-25')
    return `<td><button type="button" data-day="${day}"${off ? ' disabled' : ''}${day === chosen.date ? ' aria-pressed="true"' : ''}>${n}</button></td>`
  }
  const cells = [...Array(start).fill('<td></td>'), ...Array.from({ length: days }, (_, i) => cell(i + 1))]
  calendar.innerHTML = `<div class="bar"><button type="button" data-turn="-1" aria-label="Previous month">‹</button><b>${month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</b><button type="button" data-turn="1" aria-label="Next month">›</button></div>
<table><thead><tr>${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: Math.ceil(cells.length / 7) }, (_, w) => `<tr>${cells.slice(w * 7, w * 7 + 7).join('')}</tr>`).join('')}</tbody></table>`
  for (const button of $$('[data-turn]', calendar)) button.onclick = () => {
    month = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + Number(button.dataset.turn), 1))
    drawCalendar()
  }
  for (const button of $$('[data-day]', calendar)) button.onclick = () => {
    chosen.date = button.dataset.day
    $('#date').value = long(chosen.date)
    open(calendar, false)
    drawTimes()
  }
}

$('#date').onclick = () => { drawCalendar(); open(calendar) }

async function drawTimes() {
  chosen.time = ''
  if (!chosen.tour || !chosen.date) return
  const { times, price } = await api(`/api/times?${new URLSearchParams({ tour: chosen.tour, date: chosen.date })}`)
  chosen.price = price
  $('#times').innerHTML = times.map(t => `<button type="button" aria-pressed="false">${t}</button>`).join('')
  for (const button of $$('#times button')) button.onclick = () => {
    chosen.time = button.textContent
    for (const other of $$('#times button')) other.setAttribute('aria-pressed', other === button)
  }
  drawTotal()
}

function drawTotal() {
  $('#guests').textContent = chosen.guests
  $('#total').textContent = chosen.price ? `Total: €${chosen.price * chosen.guests}` : ''
}
for (const button of $$('[data-guests]')) button.onclick = () => {
  chosen.guests = Math.min(8, Math.max(1, chosen.guests + Number(button.dataset.guests)))
  drawTotal()
}

form.onsubmit = async event => {
  event.preventDefault()
  const { ok, error, number } = await api('/api/bookings', 'POST', { ...chosen, name: form.elements.name.value, email: form.elements.email.value })
  if (!ok) return $('.error').textContent = error
  form.outerHTML = `<h2>You are booked</h2><p>Booking number <b>${number}</b>: ${esc(chosen.tour)}, ${long(chosen.date)}, ${chosen.time}, ${chosen.guests} guests.</p>`
}
