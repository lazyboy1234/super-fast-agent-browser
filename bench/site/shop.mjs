import { esc, money, options, page } from './html.mjs'

const CATEGORIES = ['Jackets', 'Tents', 'Backpacks', 'Footwear', 'Cooking', 'Lighting']
const COUNTRIES = ['Austria', 'Belgium', 'Denmark', 'Germany', 'Ireland', 'Netherlands', 'Norway', 'Portugal', 'Sweden', 'Switzerland']
const SORTS = [['popular', 'Most popular'], ['price-up', 'Price, low to high'], ['price-down', 'Price, high to low'], ['rating', 'Best rated']]
const DELIVERY = { standard: ['Standard, 3 to 5 days', 4.9], express: ['Express, next working day', 12.9], pickup: ['Pick up in the Oslo store', 0] }
const PER_PAGE = 24

const gone = p => p.soldOut.length === p.colours.length
const count = state => state.cart.reduce((n, line) => n + line.quantity, 0)
const total = lines => lines.reduce((n, line) => n + line.price * line.quantity, 0)
const picture = p => `<img src="/shop/image/${p.id}" alt="" width="220" height="160">`

const shell = (ctx, title, body) => page({
  site: 'Fell & Fjord', home: '/shop', title, script: 'shop.js', className: 'shop',
  nav: [...CATEGORIES.map(c => [`/shop?category=${c}`, c]), ['/shop/help', 'Help']],
  aside: `<form class="search" action="/shop" role="search"><input name="q" type="search" placeholder="Search products" aria-label="Search products" value="${esc(ctx.query.get('q'))}"><button>Search</button></form>
<a class="cart" href="/shop/cart">Cart (<span id="count">${count(ctx.state)}</span>)</a>`,
  body: body + (ctx.cookies.consent ? '' : `<div class="cookies" role="region" aria-label="Cookies"><p>We use cookies to run the shop and, if you agree, to measure how it is used.</p>
<button type="button" data-consent="necessary">Only necessary</button> <button type="button" data-consent="all" class="main">Accept all</button></div>`),
  foot: `<div class="columns"><div><h2>Service</h2><a href="/shop/help">Delivery and returns</a><a href="/shop/help">Size guide</a><a href="/shop/help">Repairs</a><a href="/shop/help">Contact</a></div>
<div><h2>Company</h2><a href="/shop/help">About us</a><a href="/shop/help">Jobs</a><a href="/shop/help">Stores</a><a href="/shop/help">Imprint</a></div>
<div><h2>Newsletter</h2><form action="/shop/help"><input type="email" aria-label="E-mail for the newsletter" placeholder="Your e-mail"><button>Subscribe</button></form></div></div><p>© 2026 Fell & Fjord. All prices include VAT.</p>`,
})

function find(products, query) {
  const has = name => query.getAll(name)
  const words = (query.get('q') || '').toLowerCase().split(/\s+/).filter(Boolean)
  const list = products.filter(p =>
    words.every(w => `${p.name} ${p.brand} ${p.category} ${p.code}`.toLowerCase().includes(w))
    && (!has('category').filter(Boolean).length || has('category').includes(p.category))
    && (!has('brand').length || has('brand').includes(p.brand))
    && (!query.get('waterproof') || p.waterproof)
    && (!query.get('stock') || !gone(p))
    && p.rating >= Number(query.get('rating') || 0)
    && (!query.get('max') || p.price <= Number(query.get('max'))))
  const by = { 'price-up': (a, b) => a.price - b.price, 'price-down': (a, b) => b.price - a.price, rating: (a, b) => b.rating - a.rating }
  return list.sort(by[query.get('sort')] || ((a, b) => b.reviews - a.reviews))
}

function list(ctx) {
  const { state, query } = ctx
  const all = find([...state.products], query)
  const pages = Math.max(1, Math.ceil(all.length / PER_PAGE))
  const at = Math.min(pages, Math.max(1, Number(query.get('page')) || 1))
  const link = n => { const q = new URLSearchParams(query); q.set('page', n); return `/shop?${esc(q)}` }
  const tick = (name, value, label) => `<label><input type="checkbox" name="${name}" value="${esc(value)}"${query.getAll(name).includes(value) ? ' checked' : ''}> ${esc(label)}</label>`
  const title = query.get('q') ? `Results for "${query.get('q')}"` : query.getAll('category').filter(Boolean).join(', ') || 'All products'
  return shell(ctx, title, `<h1>${esc(title)}</h1><div class="split">
<form class="filters" action="/shop"><h2>Filter</h2>${query.get('q') ? `<input type="hidden" name="q" value="${esc(query.get('q'))}">` : ''}
<fieldset><legend>Category</legend>${CATEGORIES.map(c => tick('category', c, c)).join('')}</fieldset>
<fieldset><legend>Brand</legend>${[...new Set(state.products.map(p => p.brand))].sort().map(b => tick('brand', b, b)).join('')}</fieldset>
<fieldset><legend>Features</legend>${tick('waterproof', '1', 'Waterproof')}${tick('stock', '1', 'In stock only')}</fieldset>
<label>Customer rating <select name="rating">${options([['', 'Any'], ['3.5', '3.5 and up'], ['4', '4.0 and up'], ['4.5', '4.5 and up']], query.get('rating') || '')}</select></label>
<label>Highest price <input name="max" type="number" min="0" value="${esc(query.get('max'))}"></label>
<label>Sort by <select name="sort">${options(SORTS, query.get('sort') || 'popular')}</select></label>
<button class="main">Apply filters</button> <a href="/shop">Clear all</a></form>
<section aria-label="Products"><p>${all.length} products</p><ul class="cards">${all.slice((at - 1) * PER_PAGE, at * PER_PAGE).map(p => `<li>${picture(p)}
<h3><a href="/shop/p/${p.id}">${esc(p.name)}</a></h3><p>${esc(p.brand)}</p><p class="stars">★ ${p.rating.toFixed(1)} (${p.reviews})</p><p><b>${money(p.price)}</b>${gone(p) ? ' <span class="badge">Sold out</span>' : ''}${p.waterproof ? ' <span class="badge soft">Waterproof</span>' : ''}</p>
<button type="button" class="heart" aria-pressed="false">Save for later</button></li>`).join('')}</ul>
${pages > 1 ? `<nav class="pages" aria-label="Pages">${at > 1 ? `<a href="${link(at - 1)}">Previous</a>` : ''}${Array.from({ length: pages }, (_, i) => i + 1 === at ? `<b aria-current="page">${at}</b>` : `<a href="${link(i + 1)}">${i + 1}</a>`).join('')}${at < pages ? `<a href="${link(at + 1)}">Next</a>` : ''}</nav>` : ''}</section></div>`)
}

function product(ctx) {
  const p = ctx.state.products.find(one => one.id === ctx.params.id)
  if (!p) return
  const similar = ctx.state.products.filter(one => one.category === p.category && one !== p).slice(0, 4)
  return shell(ctx, p.name, `<p class="crumbs"><a href="/shop">Shop</a> / <a href="/shop?category=${p.category}">${p.category}</a> / ${esc(p.name)}</p>
<div class="split product">${picture(p)}<div><h1>${esc(p.name)}</h1><p>${esc(p.brand)} · ★ ${p.rating.toFixed(1)} (${p.reviews} reviews)</p><p class="price">${money(p.price)}</p>
<form id="buy" data-id="${p.id}"><fieldset><legend>Colour</legend>${p.colours.map(c => `<label><input type="radio" name="colour" value="${c}"${p.soldOut.includes(c) ? ' disabled' : ''}> ${c}${p.soldOut.includes(c) ? ' (sold out)' : ''}</label>`).join('')}</fieldset>
${p.sizes.length ? `<label>Size <select name="size">${options([['', 'Choose a size'], ...p.sizes], '')}</select></label>` : ''}
<label>Quantity <input name="quantity" type="number" min="1" max="9" value="1"></label>
<button class="main"${gone(p) ? ' disabled' : ''}>${gone(p) ? 'Sold out' : 'Add to cart'}</button><p id="said" role="status"></p></form>
<h2>Details</h2><dl><dt>Product code</dt><dd>${p.code}</dd><dt>Weight</dt><dd>${p.weight} g</dd><dt>Waterproof</dt><dd>${p.waterproof ? 'Yes' : 'No'}</dd></dl></div></div>
<h2>What customers say</h2>${['Does what it should, and looks good after a season outside.', 'Runs a little large. Delivery took two days.', 'Bought it for a week in the north, it held up well in wind and rain.'].map((text, i) => `<blockquote><p>${text}</p><footer>${['Ingrid', 'Marco', 'Yara'][i]}, ${5 - i % 2} of 5 stars</footer></blockquote>`).join('')}
<h2>Similar products</h2><ul class="cards">${similar.map(one => `<li>${picture(one)}<h3><a href="/shop/p/${one.id}">${esc(one.name)}</a></h3><p><b>${money(one.price)}</b></p></li>`).join('')}</ul>`)
}

function add({ state, body }) {
  const p = state.products.find(one => one.id === body.id)
  const quantity = Number(body.quantity)
  if (!p.colours.includes(body.colour)) return { status: 422, json: { error: 'Please choose a colour.' } }
  if (p.sizes.length && !p.sizes.includes(body.size)) return { status: 422, json: { error: 'Please choose a size.' } }
  if (p.soldOut.includes(body.colour)) return { status: 409, json: { error: `${p.name} in ${body.colour} is sold out.` } }
  if (!(quantity >= 1 && quantity <= 9)) return { status: 422, json: { error: 'You can order 1 to 9 pieces.' } }
  const line = { id: p.id, colour: body.colour, size: body.size || '', price: p.price }
  const same = state.cart.find(one => one.id === line.id && one.colour === line.colour && one.size === line.size)
  if (same) same.quantity += quantity
  else state.cart.push({ ...line, quantity })
  return { json: { count: count(state), said: `${p.name} is in your cart.` } }
}

const lines = state => state.cart.map(line => ({ ...line, name: state.products.find(p => p.id === line.id).name }))

const cart = ctx => shell(ctx, 'Your cart', `<h1>Your cart</h1>${!ctx.state.cart.length ? '<p>Your cart is empty.</p><p><a href="/shop">Continue shopping</a></p>' : `<table><thead><tr><th>Product</th><th>Colour</th><th>Size</th><th>Quantity</th><th>Price</th><th></th></tr></thead><tbody>${lines(ctx.state).map((line, i) => `<tr><td><a href="/shop/p/${line.id}">${esc(line.name)}</a></td><td>${line.colour}</td><td>${line.size || '-'}</td>
<td><form method="post" action="/shop/cart/${i}"><input name="quantity" type="number" min="1" max="9" value="${line.quantity}" aria-label="Quantity of ${esc(line.name)}"><button>Update</button></form></td>
<td>${money(line.price * line.quantity)}</td><td><form method="post" action="/shop/cart/${i}"><input type="hidden" name="quantity" value="0"><button>Remove</button></form></td></tr>`).join('')}</tbody></table>
<p class="price">Subtotal ${money(total(ctx.state.cart))}</p><p><a class="button main" href="/shop/checkout">Go to checkout</a> <a href="/shop">Continue shopping</a></p>`}`)

function change({ state, params, body }) {
  const quantity = Number(body.quantity)
  if (quantity) state.cart[params.at].quantity = Math.min(9, quantity)
  else state.cart.splice(params.at, 1)
  return { go: '/shop/cart' }
}

const RULES = {
  email: [/^\S+@\S+\.\S+$/, 'Enter a valid e-mail address.'], name: [/\S/, 'Enter your name.'], street: [/\S+ .*\d/, 'Enter street and house number.'],
  postcode: [/^[\dA-Z ]{4,8}$/i, 'Enter a valid postcode.'], city: [/\S/, 'Enter your city.'], country: [/\S/, 'Choose a country.'],
  delivery: [/\S/, 'Choose how we should deliver.'], payment: [/\S/, 'Choose how you want to pay.'], terms: [/on/, 'Please accept the terms to order.'],
}

function checkout(ctx, was = {}, errors = {}) {
  if (!ctx.state.cart.length) return { go: '/shop/cart' }
  const note = name => errors[name] ? `<span class="error">${errors[name]}</span>` : ''
  const field = (name, label, type = 'text') => `<label>${label} <input name="${name}" type="${type}" value="${esc(was[name])}">${note(name)}</label>`
  const choice = (name, value, label) => `<label><input type="radio" name="${name}" value="${value}"${was[name] === value ? ' checked' : ''}> ${label}</label>`
  return shell(ctx, 'Checkout', `<h1>Checkout</h1>${Object.keys(errors).length ? '<p class="error" role="alert">Please check the marked fields.</p>' : ''}
<div class="split"><form class="stack" method="post" action="/shop/checkout" novalidate>
<h2>Contact</h2>${field('email', 'E-mail', 'email')}${field('phone', 'Phone (optional)', 'tel')}
<h2>Delivery address</h2>${field('name', 'Full name')}${field('street', 'Street and house number')}${field('postcode', 'Postcode')}${field('city', 'City')}
<label>Country <select name="country">${options([['', 'Please choose'], ...COUNTRIES], was.country)}</select>${note('country')}</label>
<fieldset><legend>Delivery</legend>${Object.entries(DELIVERY).map(([value, [label, price]]) => choice('delivery', value, `${label} (${price ? money(price) : 'free'})`)).join('')}${note('delivery')}</fieldset>
<fieldset><legend>Payment</legend>${choice('payment', 'invoice', 'Invoice, 14 days')}${choice('payment', 'cash', 'Cash on delivery')}${note('payment')}</fieldset>
<label>Note for the driver <textarea name="note">${esc(was.note)}</textarea></label>
<label><input type="checkbox" name="terms"${was.terms ? ' checked' : ''}> I accept the terms of sale</label>${note('terms')}
<label><input type="checkbox" name="news"${was.news ? ' checked' : ''}> Send me offers by e-mail</label>
<button class="main">Place order</button></form>
<aside><h2>Your order</h2><ul>${lines(ctx.state).map(line => `<li>${line.quantity} × ${esc(line.name)}, ${line.colour}${line.size ? `, ${line.size}` : ''}: ${money(line.price * line.quantity)}</li>`).join('')}</ul><p>Subtotal ${money(total(ctx.state.cart))}</p></aside></div>`)
}

function order(ctx) {
  const { state, body } = ctx
  const errors = Object.fromEntries(Object.entries(RULES).filter(([name, [rule]]) => !rule.test(body[name] || '')).map(([name, [, text]]) => [name, text]))
  if (Object.keys(errors).length) return { status: 422, html: checkout(ctx, body, errors) }
  const number = 70112 + state.orders.length
  const { email, phone = '', name, street, postcode, city, country, delivery, payment, note = '', news } = body
  state.orders.push({
    number, email, phone, name, street, postcode, city, country, delivery, payment, note, news: Boolean(news),
    lines: state.cart.map(({ id, colour, size, quantity }) => ({ id, colour, size, quantity })).sort((a, b) => a.id < b.id ? -1 : 1),
  })
  state.cart.length = 0
  return { go: `/shop/order/${number}` }
}

function thanks(ctx) {
  const done = ctx.state.orders.find(one => one.number === Number(ctx.params.number))
  return done && shell(ctx, 'Thank you', `<h1>Thank you for your order</h1><p>Order number <b>${done.number}</b>. We have sent a confirmation to ${esc(done.email)}.</p>
<p>Delivery to ${esc(done.name)}, ${esc(done.street)}, ${esc(done.postcode)} ${esc(done.city)}, ${esc(done.country)}: ${DELIVERY[done.delivery][0]}.</p><p><a href="/shop">Back to the shop</a></p>`)
}

const help = ctx => shell(ctx, 'Help', `<h1>Help</h1><h2>Delivery</h2><p>Standard delivery takes 3 to 5 working days. Express orders placed before 14:00 leave the same day.</p>
<h2>Returns</h2><p>Send unused things back within 60 days. We pay for the return label.</p><h2>Sold out</h2><p>We do not take back orders. Sold out colours usually come back within a season.</p>`)

const image = ({ state, params }) => {
  const p = state.products.find(one => one.id === params.id)
  const hue = (p.name.length * 47 + p.price) % 360
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 160"><rect width="220" height="160" fill="hsl(${hue} 30% 88%)"/><path d="M20 140 80 50l34 48 22-30 64 72z" fill="hsl(${hue} 35% 45%)"/><circle cx="170" cy="40" r="14" fill="hsl(${hue} 60% 70%)"/></svg>`
}

export default {
  'GET /shop': list, 'GET /shop/p/:id': product, 'GET /shop/cart': cart, 'GET /shop/help': help,
  'POST /shop/cart': add, 'POST /shop/cart/:at': change,
  'GET /shop/checkout': ctx => checkout(ctx), 'POST /shop/checkout': order, 'GET /shop/order/:number': thanks,
  'GET /shop/image/:id': ctx => ({ type: 'image/svg+xml', html: image(ctx) }),
}
