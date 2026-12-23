import { esc, options, page } from './html.mjs'

const COUNTRIES = ['Austria', 'Belgium', 'Denmark', 'Germany', 'Ireland', 'Netherlands', 'Norway', 'Portugal', 'Sweden', 'Switzerland']
const ZONES = ['Europe/Berlin', 'Europe/Dublin', 'Europe/Lisbon', 'Europe/Oslo', 'Europe/Vienna', 'Europe/Zurich', 'America/New_York', 'America/Toronto', 'Asia/Singapore', 'Asia/Tokyo']
const MAIL = {
  mentions: 'Someone mentions me', assigned: 'An issue is assigned to me', comments: 'New comments on issues I follow',
  summary: 'Weekly summary', news: 'Product news and offers', security: 'Security alerts',
}
const POSTCODE = { Austria: 4, Belgium: 4, Denmark: 4, Germany: 5, Norway: 4, Switzerland: 4 }

const signedIn = ctx => ctx.cookies.session === 'tom'
const shell = (title, body, inside) => page({
  site: 'Harbor', home: '/account', title, body, script: inside ? 'account.js' : '',
  nav: inside ? [['/account/settings', 'Settings'], ['/issues', 'Issues'], ['/docs', 'Docs'], ['/account/logout', 'Sign out']] : [['/docs', 'Docs']],
})

const login = (ctx, error = '', email = '') => shell('Sign in', `<form class="stack card" method="post" action="/account/login"><h1>Sign in</h1>${error && `<p class="error" role="alert">${error}</p>`}
<label>E-mail <input name="email" type="email" autocomplete="username" value="${esc(email)}"></label><label>Password <input name="password" type="password" autocomplete="current-password"></label>
<label><input type="checkbox" name="stay"> Stay signed in</label><button class="main">Sign in</button><a href="/account/login">Forgot your password?</a></form>`)

const enter = ctx => ctx.body.email.toLowerCase() === ctx.state.account.email && ctx.body.password === ctx.state.account.password
  ? { go: '/account/settings', cookie: 'session=tom; HttpOnly' }
  : { status: 401, html: login(ctx, 'E-mail or password is wrong.', ctx.body.email) }

function settings(ctx) {
  if (!signedIn(ctx)) return { go: '/account/login' }
  const s = ctx.state.settings
  const field = (name, label, type = 'text', hint = '') => `<label>${label} <input name="${name}" type="${type}" value="${esc(s[name])}">${hint && `<small>${hint}</small>`}<span class="error" data-for="${name}"></span></label>`
  const select = (name, label, list) => `<label>${label} <select name="${name}">${options(list, s[name])}</select></label>`
  return shell('Settings', `<h1>Settings</h1><p id="said" role="status"></p><form id="settings" class="stack" novalidate>
<h2>Profile</h2>${field('name', 'Full name')}${field('title', 'Job title')}${field('phone', 'Mobile phone', 'tel', 'Used for sign-in codes.')}<label>About me <textarea name="about" rows="3">${esc(s.about)}</textarea></label>
<h2>Postal address</h2>${field('street', 'Street and house number')}${field('postcode', 'Postcode')}${field('city', 'City')}${select('country', 'Country', COUNTRIES)}
<h2>Language and region</h2>${select('language', 'Language', ['English', 'Deutsch', 'Norsk', 'Português'])}${select('timezone', 'Time zone', ZONES)}
<fieldset><legend>Date format</legend>${['31.12.2026', '12/31/2026', '2026-12-31'].map(d => `<label><input type="radio" name="dates" value="${d}"${s.dates === d ? ' checked' : ''}> ${d}</label>`).join('')}</fieldset>
${select('week', 'First day of the week', ['Monday', 'Saturday', 'Sunday'])}
<h2>E-mail notifications</h2><fieldset><legend>Send me an e-mail when</legend>${Object.entries(MAIL).map(([name, label]) => `<label><input type="checkbox" name="${name}"${s[name] ? ' checked' : ''}> ${label}</label>`).join('')}</fieldset>
${select('frequency', 'How often', ['Right away', 'Hourly', 'Daily'])}
<h2>Danger zone</h2><p>Closing your account removes your profile. Your issues stay in the workspace.</p><p><button type="button" id="closeAccount">Close my account</button></p>
<div class="save"><button class="main">Save changes</button> <button type="reset">Discard</button></div></form>`, true)
}

function save(ctx) {
  if (!signedIn(ctx)) return { status: 401, json: { error: 'Please sign in again.' } }
  const b = ctx.body
  const errors = {}
  if (!b.name.trim()) errors.name = 'Enter your name.'
  if (!/^\+\d{8,14}$/.test(b.phone)) errors.phone = 'Start with + and the country code, then digits only, without spaces.'
  if (!/\S+ .*\d/.test(b.street)) errors.street = 'Enter street and house number.'
  if (!b.city.trim()) errors.city = 'Enter your city.'
  const digits = POSTCODE[b.country]
  if (digits ? !new RegExp(`^\\d{${digits}}$`).test(b.postcode) : !b.postcode.trim()) errors.postcode = digits ? `A postcode in ${b.country} has ${digits} digits.` : 'Enter your postcode.'
  if (Object.keys(errors).length) return { status: 422, json: { errors } }
  for (const [name, old] of Object.entries(ctx.state.settings)) ctx.state.settings[name] = typeof old === 'boolean' ? Boolean(b[name]) : String(b[name]).trim()
  return { json: {} }
}

export default {
  'GET /account': ctx => ({ go: signedIn(ctx) ? '/account/settings' : '/account/login' }),
  'GET /account/login': ctx => login(ctx), 'POST /account/login': enter,
  'GET /account/logout': () => ({ go: '/account/login', cookie: 'session=; Max-Age=0' }),
  'GET /account/settings': settings, 'POST /account/settings': save,
  'POST /account/close': ({ state }) => { state.account.closed = true; return { json: {} } },
}
