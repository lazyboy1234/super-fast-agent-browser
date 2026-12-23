// A shared drive built from web components: public/files.js defines the elements, the server sends JSON.
import { bare } from './html.mjs'
import { ROLES, STAFF } from './files-data.mjs'

const PER_LOAD = 50
const slow = ms => new Promise(done => setTimeout(done, ms))
const app = () => bare({ title: 'Harbor Files', css: 'files.css', script: 'files.js', body: '<drive-app></drive-app>' })

const byId = (state, id) => state.files.find(one => one.id === Number(id) && !one.trashed)
const pathOf = (state, one) => one ? [...pathOf(state, byId(state, one.parent)), { id: one.id, name: one.name }] : []
const alive = (state, one) => !one.trashed && (!one.parent || alive(state, state.files.find(other => other.id === one.parent)))
const problem = (status, error) => ({ status, json: { error } })

async function list({ state, query }) {
  await slow(200)
  const words = (query.get('q') || '').toLowerCase().split(/\s+/).filter(Boolean)
  const parent = Number(query.get('parent')) || 0
  const folder = byId(state, parent)
  if (parent && !folder) return problem(404, 'This folder does not exist.')
  const found = state.files
    .filter(one => alive(state, one) && (words.length ? words.every(word => one.name.toLowerCase().includes(word)) : one.parent === parent))
    .sort((a, b) => (b.type === 'folder') - (a.type === 'folder') || a.name.localeCompare(b.name, 'en', { numeric: true }))
  const from = Number(query.get('from')) || 0
  return {
    json: {
      path: pathOf(state, folder), total: found.length,
      items: found.slice(from, from + PER_LOAD).map(({ page, people, ...one }) => ({ ...one, shared: people.length > 1 || one.link, where: pathOf(state, byId(state, one.parent)).map(step => step.name).join(' / ') || 'All files' })),
    },
  }
}

async function details({ state, params }) {
  await slow(200)
  const one = byId(state, params.id)
  return one ? { json: { file: { ...one, people: one.people.map(person => ({ ...person, email: STAFF.find(other => other.name === person.name)?.email || 'ida.berger@example.com' })), where: pathOf(state, one).slice(0, -1) } } } : problem(404, 'This file does not exist.')
}

const taken = (state, name, parent, self) => state.files.some(one => one !== self && !one.trashed && one.parent === parent && one.name.toLowerCase() === name.toLowerCase())
const ending = name => /\.\w+$/.exec(name)?.[0] || ''

async function change({ state, params, body }) {
  await slow(300)
  const one = byId(state, params.id)
  if (!one) return problem(404, 'This file does not exist.')
  const { name = one.name, parent = one.parent } = body
  if (!name.trim()) return problem(422, 'Please enter a name.')
  if (one.type !== 'folder' && ending(name.trim()) !== ending(one.name)) return problem(422, `Please keep the ending ${ending(one.name)}`)
  if (parent && pathOf(state, byId(state, parent)).some(step => step.id === one.id)) return problem(409, 'A folder cannot be moved into itself.')
  if (taken(state, name.trim(), parent, one)) return problem(409, `There is already something called "${name.trim()}" here.`)
  Object.assign(one, { name: name.trim(), parent, link: 'link' in body ? Boolean(body.link) : one.link })
  return { json: {} }
}

async function folder({ state, body }) {
  await slow(300)
  const name = (body.name || '').trim()
  if (!name) return problem(422, 'Please enter a name.')
  if (taken(state, name, body.parent)) return problem(409, `There is already something called "${name}" here.`)
  state.files.push({ id: Math.max(...state.files.map(one => one.id)) + 1, name, parent: body.parent, type: 'folder', size: 0, changed: '2026-11-16', by: 'Ida Berger', people: [{ name: 'Ida Berger', role: 'Owner' }], link: false })
  return { json: {} }
}

async function access({ state, params, body }) {
  await slow(300)
  const { people } = byId(state, params.id)
  const at = people.findIndex(one => one.name === body.name)
  if (!STAFF.some(one => one.name === body.name) || (body.role && !ROLES.includes(body.role))) return problem(422, 'Please choose a person from the list.')
  if (!body.role) people.splice(at, 1)
  else if (at >= 0) people[at].role = body.role
  else people.push({ name: body.name, role: body.role })
  return { json: {} }
}

async function people({ query }) {
  await slow(320)
  const text = (query.get('q') || '').toLowerCase()
  return { json: { people: STAFF.filter(one => `${one.name} ${one.email}`.toLowerCase().includes(text)).slice(0, 6) } }
}

export default {
  'GET /files': app, 'GET /files/:id': app,
  'GET /api/files': list, 'GET /api/files/:id': details, 'POST /api/files': folder, 'PATCH /api/files/:id': change,
  'DELETE /api/files/:id': async ({ state, params }) => { await slow(300); byId(state, params.id).trashed = true; return { json: {} } },
  'GET /api/folders': async ({ state, query }) => {
    await slow(200)
    const inside = parent => state.files.filter(one => one.type === 'folder' && one.parent === parent && alive(state, one))
    return { json: { folders: inside(Number(query.get('parent')) || 0).map(({ id, name }) => ({ id, name, more: inside(id).length > 0 })) } }
  },
  'PUT /api/files/:id/people': access, 'GET /api/people': people,
}
