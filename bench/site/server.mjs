// The practice sites. Usage: node server.mjs [PORT] [KEY]
// Every start is a fresh copy of the same data. The checker reads /_state with the key; the pages never do.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { extname, basename } from 'node:path'
import { Readable } from 'node:stream'
import { fresh } from './data.mjs'
import shop from './shop.mjs'
import issues from './issues.mjs'
import account from './account.mjs'
import docs from './docs.mjs'
import admin from './admin.mjs'
import booking from './booking.mjs'
import billing from './billing.mjs'
import mail from './mail.mjs'
import files from './files.mjs'
import claims from './claims.mjs'
import crm from './crm.mjs'
import { page } from './html.mjs'

const TYPES = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' }

const home = page({
  site: 'Practice sites', home: '/', title: 'Practice sites', nav: [],
  body: `<h1>Practice sites</h1><ul>${[['/shop', 'Fell & Fjord, outdoor shop'], ['/issues', 'Issues'], ['/account', 'Harbor account'], ['/docs', 'Harbor docs'], ['/admin', 'Harbor admin'], ['/booking', 'Harbour tours'], ['/billing', 'Harbor billing'],
    ['/mail', 'Heron Mail'], ['/files', 'Harbor Files'], ['/claims', 'Brackwater College, travel claims'], ['/crm', 'Fennimore Cooling, customers']]
    .map(([href, name]) => `<li><a href="${href}">${name}</a></li>`).join('')}</ul>`,
})

const routes = Object.entries({ 'GET /': () => home, ...shop, ...issues, ...account, ...docs, ...admin, ...booking, ...billing, ...mail, ...files, ...claims, ...crm })
  .map(([route, run]) => {
    const [method, path] = route.split(' ')
    const names = [...path.matchAll(/:(\w+)/g)].map(m => m[1])
    return { method, names, pattern: new RegExp(`^${path.replace(/:\w+/g, '([^/]+)')}$`), run }
  })

async function body(req) {
  if (/^multipart/.test(req.headers['content-type'])) {
    // Of an uploaded file only the name is kept.
    const form = await new Response(Readable.toWeb(req), { headers: { 'content-type': req.headers['content-type'] } }).formData()
    return Object.fromEntries([...form].map(([name, value]) => [name, typeof value === 'string' ? value.trim() : value.name]))
  }
  let text = ''
  for await (const part of req) text += part
  if (/json/.test(req.headers['content-type'])) return JSON.parse(text || '{}')
  const form = new URLSearchParams(text)
  return Object.fromEntries([...form.keys()].map(k => [k, form.get(k).trim()]))
}

export function start({ port = 0, key = '' } = {}) {
  const state = fresh()
  const audit = { pages: 0, plain: 0, windows: [], agents: [] }

  const server = createServer(async (req, res) => {
    const send = (status, type, text, headers = {}) => res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...headers }).end(text)
    try {
      const url = new URL(req.url, 'http://site')
      const path = decodeURIComponent(url.pathname).replace(/(.)\/$/, '$1')
      if (path === '/_state' && key && req.headers['x-key'] === key) return send(200, TYPES['.js'], JSON.stringify({ state, audit }))
      if (path === '/favicon.ico') return send(204, 'image/x-icon', '')
      if (!req.headers['sec-fetch-site']) audit.plain++
      if (path === '/hello') {
        const { width, height } = await body(req)
        const add = (list, item) => list.includes(item) || list.push(item)
        audit.pages++
        add(audit.windows, `${width}x${height}`)
        add(audit.agents, req.headers['user-agent'])
        return send(204, 'text/plain', '')
      }
      if (path.startsWith('/public/')) return send(200, TYPES[extname(path)], readFileSync(new URL(`public/${basename(path)}`, import.meta.url)))
      for (const { method, pattern, names, run } of routes) {
        const match = method === req.method && pattern.exec(path)
        if (!match) continue
        const reply = await run({
          state, query: url.searchParams,
          params: Object.fromEntries(names.map((name, i) => [name, match[i + 1]])),
          cookies: Object.fromEntries((req.headers.cookie || '').split('; ').map(c => c.split('='))),
          body: method === 'GET' ? {} : await body(req),
        })
        if (!reply) break
        if (typeof reply === 'string') return send(200, 'text/html; charset=utf-8', reply)
        const headers = reply.cookie ? { 'set-cookie': `${reply.cookie}; Path=/` } : {}
        if (reply.go) return send(303, 'text/plain', '', { ...headers, location: reply.go })
        if (reply.html) return send(reply.status || 200, reply.type || 'text/html; charset=utf-8', reply.html, headers)
        return send(reply.status || 200, 'application/json', JSON.stringify(reply.json ?? {}), headers)
      }
      send(404, 'text/html; charset=utf-8', page({ site: 'Practice sites', home: '/', title: 'Page not found', nav: [], body: '<h1>Page not found</h1><p>This page does not exist. <a href="/">All sites</a></p>' }))
    } catch (error) {
      send(500, 'text/plain', `Server error: ${error.message}`)
    }
  })
  return new Promise(done => server.listen(port, '127.0.0.1', () => done({ port: server.address().port, state, audit, stop: () => server.close() })))
}

if (process.argv[1]?.endsWith('server.mjs')) {
  const { port } = await start({ port: Number(process.argv[2]) || 4600, key: process.argv[3] })
  console.log(`http://127.0.0.1:${port}`)
}
