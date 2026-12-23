import { page } from './html.mjs'
import { TODAY, TOURS } from './data.mjs'

const TIMES = { 'Harbour by morning': ['08:00', '09:30'], 'Harbour at dusk': ['15:30', '17:00', '18:30'], 'Lighthouse walk': ['10:00', '13:00'], 'Old shipyard': ['11:00', '14:00', '16:00'], 'Island hopping': ['09:00'] }
const PRICE = { 'Harbour by morning': 28, 'Harbour at dusk': 34, 'Lighthouse walk': 22, 'Old shipyard': 18, 'Island hopping': 59 }

const closed = day => new Date(day).getUTCDay() === 1 || day <= TODAY || day.endsWith('-12-25')

const about = () => page({
  site: 'Harbour Tours', home: '/booking', title: 'Guided tours', className: 'booking',
  nav: [['/booking', 'Tours'], ['/booking#find', 'How to find us'], ['/booking#groups', 'Groups']],
  body: `<h1>See the harbour with people who work there</h1><p>Our guides are pilots, shipbuilders and one retired lighthouse keeper. Groups stay small, every tour runs in rain or shine, and we are closed on Mondays.</p>
<h2>Book a tour</h2><iframe src="/booking/form" title="Booking form" width="640" height="760"></iframe>
<h2 id="find">How to find us</h2><p>We meet at pier 4, next to the red crane. Tram 6 stops across the street. Please be there ten minutes early.</p>
<h2 id="groups">Groups</h2><p>For more than eight people, write to us and we will find a second guide.</p>`,
})

const form = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Booking form</title><link rel="stylesheet" href="/public/style.css"></head>
<body class="frame"><form id="book" class="stack" data-today="${TODAY}">
<div class="menu"><span id="tourLabel">Tour</span><button type="button" id="tour" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="tourLabel tour">Choose a tour</button>
<ul class="pop list" role="listbox" aria-labelledby="tourLabel" hidden>${TOURS.map(t => `<li role="option" tabindex="-1">${t}</li>`).join('')}</ul></div>
<div class="menu"><label>Date <input id="date" readonly placeholder="Choose a date"></label><div class="pop calendar" hidden></div></div>
<div><span>Start</span><div id="times" class="bar"><small>Choose a tour and a date first.</small></div></div>
<div><span id="guestsLabel">Guests</span><div class="bar" role="group" aria-labelledby="guestsLabel"><button type="button" data-guests="-1" aria-label="One guest less">−</button><output id="guests">2</output><button type="button" data-guests="1" aria-label="One guest more">+</button></div></div>
<label>Your name <input name="name"></label><label>E-mail <input name="email" type="email"></label>
<p id="total"></p><p class="error" role="alert"></p><button class="main">Book now</button></form><script type="module" src="/public/booking.js"></script></body></html>`

const times = ({ query }) => closed(query.get('date')) ? { json: { times: [] } } : { json: { times: TIMES[query.get('tour')], price: PRICE[query.get('tour')] } }

function book({ state, body }) {
  const { tour, date, time, guests, name, email } = body
  const error = !TOURS.includes(tour) ? 'Please choose a tour.'
    : !date || closed(date) ? 'Please choose a date.'
      : !TIMES[tour].includes(time) ? 'Please choose a start time.'
        : !name.trim() ? 'Please enter your name.'
          : !/^\S+@\S+\.\S+$/.test(email.trim()) ? 'Please enter a valid e-mail address.' : ''
  if (error) return { status: 422, json: { error } }
  state.bookings.push({ tour, date, time, guests, name: name.trim(), email: email.trim() })
  return { json: { number: `HT-${3300 + state.bookings.length}` } }
}

export default { 'GET /booking': about, 'GET /booking/form': form, 'GET /api/times': times, 'POST /api/bookings': book }
