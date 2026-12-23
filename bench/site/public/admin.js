import { $, $$, api, esc, toast } from './tool.js'

const COLUMNS = [['name', 'Name'], ['email', 'E-mail'], ['office', 'Office'], ['role', 'Role'], ['storage', 'Storage'], ['seen', 'Last seen'], ['status', 'Status']]
const view = { q: '', office: '', sort: 'name', down: '', page: 1 }
const date = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

async function draw(change = {}) {
  Object.assign(view, change)
  const { users, total, page, pages } = await api(`/api/users?${new URLSearchParams(view)}`)
  view.page = page
  $('#list').innerHTML = `<table><thead><tr>${COLUMNS.map(([key, name]) => `<th aria-sort="${view.sort !== key ? 'none' : view.down ? 'descending' : 'ascending'}"><button data-sort="${key}">${name}${view.sort === key ? view.down ? ' ↓' : ' ↑' : ''}</button></th>`).join('')}<th>Actions</th></tr></thead><tbody>
${users.map(u => `<tr data-id="${u.id}"><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${u.office}</td><td>${u.role}</td><td>${u.storage.toFixed(1)} GB</td><td>${date(u.seen)}</td><td>${u.status}</td><td><button data-edit>Edit</button> <button data-delete>Delete</button></td></tr>`).join('') || '<tr><td colspan="8">Nobody found.</td></tr>'}</tbody></table>
<div class="pages"><button id="before"${page === 1 ? ' disabled' : ''}>Previous</button><span>Page ${page} of ${pages}, ${total} users</span><button id="after"${page === pages ? ' disabled' : ''}>Next</button></div>`

  for (const button of $$('[data-sort]')) button.onclick = () => draw({ sort: button.dataset.sort, down: view.sort === button.dataset.sort && !view.down ? '1' : '', page: 1 })
  $('#before').onclick = () => draw({ page: page - 1 })
  $('#after').onclick = () => draw({ page: page + 1 })
  for (const row of $$('tr[data-id]')) {
    const user = users.find(u => u.id === Number(row.dataset.id))
    $('[data-edit]', row).onclick = () => edit(user)
    $('[data-delete]', row).onclick = async () => {
      if (!confirm(`Delete the account ${user.email}? This cannot be undone.`)) return
      await api(`/api/users/${user.id}`, 'DELETE')
      toast(`${user.name} was deleted`)
      draw()
    }
  }
}

function edit(user) {
  const dialog = $('#edit')
  const form = $('form', dialog)
  $('h2', dialog).textContent = `Edit ${user.name}`
  form.role.value = user.role
  form.status.value = user.status
  dialog.returnValue = ''
  dialog.onclose = async () => {
    if (dialog.returnValue !== 'save') return
    await api(`/api/users/${user.id}`, 'PATCH', { role: form.role.value, status: form.status.value })
    toast(`${user.name} was saved`)
    draw()
  }
  dialog.showModal()
}

let wait
$('#search').oninput = event => { clearTimeout(wait); wait = setTimeout(() => draw({ q: event.target.value, page: 1 }), 300) }
$('#office').onchange = event => draw({ office: event.target.value, page: 1 })
draw()
