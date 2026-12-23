import { page } from './html.mjs'
import { OFFICES, ROLES } from './data.mjs'

const PER_PAGE = 20
const slow = () => new Promise(done => setTimeout(done, 120))

const app = () => page({
  site: 'Harbor Admin', home: '/admin', title: 'Users', script: 'admin.js', className: 'admin',
  nav: [['/admin', 'Users'], ['/billing', 'Billing'], ['/issues', 'Issues'], ['/docs', 'Docs']],
  body: `<h1>Users</h1><div class="bar"><input id="search" type="search" placeholder="Name or e-mail" aria-label="Search users"><label>Office <select id="office"><option value="">All offices</option>${OFFICES.map(o => `<option>${o}</option>`).join('')}</select></label></div>
<div id="list"><p>Loading...</p></div>
<dialog id="edit"><form method="dialog" class="stack"><h2></h2><label>Role <select name="role">${ROLES.map(r => `<option>${r}</option>`).join('')}</select></label><label>Status <select name="status"><option>Active</option><option>Suspended</option></select></label><div class="bar"><button value="cancel">Cancel</button><button value="save" class="main">Save</button></div></form></dialog>`,
})

async function list({ state, query }) {
  await slow()
  const text = (query.get('q') || '').toLowerCase()
  const key = query.get('sort') || 'name'
  const sign = query.get('down') ? -1 : 1
  const found = state.users
    .filter(u => `${u.name} ${u.email}`.toLowerCase().includes(text) && (!query.get('office') || u.office === query.get('office')))
    .sort((a, b) => sign * (typeof a[key] === 'number' ? a[key] - b[key] : a[key].localeCompare(b[key]) || a.id - b.id))
  const pages = Math.max(1, Math.ceil(found.length / PER_PAGE))
  const at = Math.min(pages, Number(query.get('page')) || 1)
  return { json: { users: found.slice((at - 1) * PER_PAGE, at * PER_PAGE), total: found.length, page: at, pages } }
}

const user = ({ state, params }) => state.users.find(u => u.id === Number(params.id))

export default {
  'GET /admin': app, 'GET /api/users': list,
  'PATCH /api/users/:id': async ctx => { await slow(); Object.assign(user(ctx), { role: ctx.body.role, status: ctx.body.status }); return { json: {} } },
  'DELETE /api/users/:id': async ctx => { await slow(); ctx.state.users.splice(ctx.state.users.indexOf(user(ctx)), 1); return { json: {} } },
}
