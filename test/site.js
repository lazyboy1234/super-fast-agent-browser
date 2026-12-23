// A small web site for the tests. It remembers what really reached the server,
// so a test never has to believe what the browser tool says about itself.
//   node test/site.js        serve it by hand and print its two addresses
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css' }
export const PASSWORD = 'pa$$ "word" 1'
const page = (title, text) => `<!doctype html><meta charset=utf-8><title>${title}</title><h1>${title}</h1><p>${text}</p>`
const links = names => names.split(' ').map(name => `<a href=/${name.toLowerCase()}>${name}</a>`).join(' ')
const shop = body => `<header><a href=/list.html>Shop</a> <nav>${links('Lamps Chairs Tables Rugs Clocks Shelves Beds Curtains Plants Tools Mirrors Sofas Desks Stools Baskets Candles Vases Blankets Cushions Hooks')}</nav></header>${body}
  <footer>${links('About Jobs Press Terms Privacy Imprint Contact Shipping Questions Returns Stores Newsletter Repairs Gifts Partners Magazine Careers Investors Accessibility')}</footer>`

export async function startSite() {
  const state = { saved: [], refused: [], visits: [], sessions: new Set() }, pages = []
  const reply = async (request, response) => {
    const url = new URL(request.url, 'http://x'), [, first, name] = url.pathname.split('/')
    const send = (status, type, body, headers = {}) => response.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', ...headers }).end(body)
    const json = (body, status = 200) => send(status, 'application/json', JSON.stringify(body), { 'access-control-allow-origin': '*' })
    const html = (title, text, status = 200, headers) => send(status, 'text/html', page(title, text), headers)
    const member = /member=(\w+)/.exec(request.headers.cookie || '')?.[1]
    if (first !== 'favicon.ico') state.visits.push({ path: url.pathname, method: request.method, agent: request.headers['user-agent'], hints: request.headers['sec-ch-ua'] })

    if (request.method === 'POST') {
      const { data, files } = await read(request)
      if (first === 'save') {
        state.saved.push({ name, data, files })
        return /html/.test(request.headers.accept) ? html('Saved', `Thank you, ${name} was saved.`) : json({ ok: true, name })
      }
      if (first === 'refuse') { state.refused.push({ name, data }); return json({ error: 'Out of stock' }, 409) }
      if (first === 'login') {
        if (data.email !== 'ada@example.com' || data.password !== PASSWORD) return html('Log in', 'Wrong e-mail or password.', 401)
        const id = Math.random().toString(36).slice(2)
        state.sessions.add(id)
        return send(303, 'text/plain', '', { location: '/account', 'set-cookie': `member=${id}; Path=/; HttpOnly` })
      }
      if (first === 'broken') return json({ error: 'The database is away' }, 500)
      if (first === 'slow') {
        state.saved.push({ name: 'slow', data })
        return setTimeout(() => json({ ok: true }), +name)
      }
      return html('Not found', 'Nothing here.', 404)
    }

    switch (first) {
      case '': return html('Test site', 'Home.')
      case 'account': return state.sessions.has(member) ? file('account.html') : send(302, 'text/plain', '', { location: '/login.html' })
      case 'product': return send(200, 'text/html', shop(page(`Lamp ${name}`, `Lamp ${name} gives a warm light.`) + '<p>Made in a small shop near the harbour, by people who like lamps. It comes with a cable of two metres.</p>'.repeat(15)))
      case 'long': return send(200, 'text/html', page('Long', Array.from({ length: 3000 }, (_, i) => `<p>Line ${i + 1} of a page that is very long`).join('')))
      case 'robot': return html('Just a moment...', 'Verify you are human')
      case 'state': return json({ ...state, sessions: state.sessions.size })
      case 'empty': return response.writeHead(204).end()
      case 'redirect': return send(302, 'text/plain', '', { location: '/article.html' })
      case 'secret': return html('Secret', 'Members only.', 401, { 'www-authenticate': 'Basic realm="Secret"' })
      case 'broken': return html('Server error', 'Something broke.', 500)
      case 'hang': return
      case 'cut': return response.writeHead(200, { 'content-type': 'application/zip', 'content-length': 90000, 'content-disposition': 'attachment; filename="cut.zip"' }).write('PK', () => setTimeout(() => response.destroy(), 200))
      case 'p': return send(200, 'text/html', `<!doctype html><meta charset=utf-8>${pages[name].replaceAll('{{other}}', other.url)}`)
      case 'wait': return setTimeout(() => json({ waited: +name }), +name)
      case 'late': return setTimeout(() => html('Late page', 'This page took its time.'), +name)
      case 'orders.csv':
      case 'report.csv': return send(200, 'text/csv', 'city,sales\nOslo,12\nLima,34\n', { 'content-disposition': `attachment; filename="${first}"` })
      case 'items': {
        const from = +url.searchParams.get('from') || 0
        return setTimeout(() => json(Array.from({ length: from < 60 ? 20 : 0 }, (_, i) => `Item ${from + i + 1}`)), 60)
      }
      case 'search': {
        const asked = (url.searchParams.get('q') || '').toLowerCase()
        return setTimeout(() => json(['Vienna', 'Venice', 'Valencia', 'Oslo', 'Lima', 'Lisbon'].filter(c => c.toLowerCase().startsWith(asked))), 80)
      }
    }
    file(first === 'spa' ? 'spa.html' : url.pathname.slice(1))

    function file(path) {
      try {
        const text = readFileSync(new URL('./pages/' + path, import.meta.url), 'utf8')
        send(200, TYPES[path.split('.').pop()] || 'text/plain', text.replaceAll('{{other}}', other.url))
      } catch { html('Not found', 'Nothing here.', 404) }
    }
  }

  const listen = async host => {
    const server = createServer((request, response) => reply(request, response).catch(error => response.writeHead(500).end(String(error))))
    await new Promise(done => server.listen(0, '127.0.0.1', done))
    return { server, url: `http://${host}:${server.address().port}` }
  }
  // Two names for this machine are two sites to a browser, so frames between them get their own process.
  const main = await listen('127.0.0.1'), other = await listen('localhost')
  return {
    url: main.url, other: other.url, state,
    saved: name => state.saved.filter(s => s.name === name).map(s => s.data),
    page: html => `${main.url}/p/${pages.push(html) - 1}`,
    close: () => [main, other].forEach(({ server }) => { server.close(); server.closeAllConnections() }),
  }
}

async function read(request) {
  const parts = []
  for await (const part of request) parts.push(part)
  const body = Buffer.concat(parts), type = request.headers['content-type'] || ''
  if (/json/.test(type)) return { data: JSON.parse(body) }
  if (!/form/.test(type)) return { data: body.toString() }
  const data = {}, files = []
  for (const [key, value] of await new Response(body, { headers: { 'content-type': type } }).formData()) {
    if (typeof value === 'string') data[key] = value
    else files.push({ field: key, name: value.name, text: await value.text() })
  }
  return { data, files }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const site = await startSite()
  console.log(`${site.url}\n${site.other}   (another site, for frames)`)
}
