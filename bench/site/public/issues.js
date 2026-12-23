import { $, $$, api, esc, toast } from './tool.js'

const app = $('#app')
const chip = label => `<span class="chip chip-${label.replace(/\W/g, '-')}">${esc(label)}</span>`
const ago = days => days === 1 ? 'yesterday' : days < 14 ? `${days} days ago` : `${Math.round(days / 7)} weeks ago`
const chosen = new Set()

function go(url) {
  history.pushState({}, '', url)
  draw()
}

function filter(changes) {
  const query = new URLSearchParams(location.search)
  query.delete('page')
  for (const [name, value] of Object.entries(changes)) {
    query.delete(name)
    for (const one of [value].flat()) if (one) query.append(name, one)
  }
  go(`/issues?${query}`)
}

async function drawList() {
  const query = new URLSearchParams(location.search)
  const data = await api(`/api/issues?${query}`)
  const status = query.get('status') || 'open'
  const labels = query.getAll('label')
  const typing = document.activeElement?.id === 'search'
  document.title = 'Issues | Harbor Issues'
  app.innerHTML = `<h1>Issues</h1>
<div class="bar"><input id="search" type="search" placeholder="Search titles" aria-label="Search titles" value="${esc(query.get('q'))}">
<div class="menu"><button id="labels" aria-expanded="false">Label${labels.length ? `: ${labels.map(esc).join(', ')}` : ''} ▾</button><div class="pop" hidden>${data.labels.map(l => `<label><input type="checkbox" value="${l}"${labels.includes(l) ? ' checked' : ''}> ${l}</label>`).join('')}<button id="useLabels" class="main">Apply</button></div></div>
<label>Assignee <select id="assignee"><option value="">Anyone</option><option value="nobody"${query.get('assignee') === 'nobody' ? ' selected' : ''}>Nobody</option>${data.people.map(p => `<option${query.get('assignee') === p ? ' selected' : ''}>${p}</option>`).join('')}</select></label></div>
<div class="tabs" role="tablist">${[['open', `${data.open} Open`], ['closed', `${data.closed} Closed`], ['all', 'All']].map(([value, name]) => `<button role="tab" data-status="${value}" aria-selected="${value === status}">${name}</button>`).join('')}</div>
<div id="bulk" class="bar" hidden><span></span><button data-do="closed">Close</button><button data-do="open">Reopen</button><select id="bulkLabel" aria-label="Add label"><option value="">Add label...</option>${data.labels.map(l => `<option>${l}</option>`).join('')}</select></div>
<table><thead><tr><th><input type="checkbox" id="every" aria-label="Select all on this page"></th><th>Number</th><th>Title</th><th>Assignee</th><th>Comments</th><th>Opened</th></tr></thead><tbody>
${data.issues.map(i => `<tr><td><input type="checkbox" class="pick" value="${i.id}" aria-label="Select #${i.id}"></td><td>#${i.id}</td><td><a href="/issues/${i.id}">${esc(i.title)}</a> ${i.labels.map(chip).join(' ')}${status === 'all' && i.status === 'closed' ? ' <i>closed</i>' : ''}</td><td>${esc(i.assignee || '-')}</td><td>${i.comments}</td><td>${ago(i.age)}</td></tr>`).join('') || '<tr><td colspan="6">No issues match your filters.</td></tr>'}</tbody></table>
<div class="pages"><button id="before"${data.page === 1 ? ' disabled' : ''}>Previous</button><span>Page ${data.page} of ${data.pages}, ${data.total} issues</span><button id="after"${data.page === data.pages ? ' disabled' : ''}>Next</button></div>`
  chosen.clear()

  const search = $('#search')
  if (typing) search.focus(), search.setSelectionRange(99, 99)
  let wait
  search.oninput = () => { clearTimeout(wait); wait = setTimeout(() => filter({ q: search.value }), 300) }
  $('#labels').onclick = () => {
    const pop = $('.pop')
    pop.hidden = !pop.hidden
    $('#labels').setAttribute('aria-expanded', !pop.hidden)
  }
  $('#useLabels').onclick = () => filter({ label: $$('.pop input:checked').map(box => box.value) })
  $('#assignee').onchange = event => filter({ assignee: event.target.value })
  for (const tab of $$('[data-status]')) tab.onclick = () => filter({ status: tab.dataset.status })
  const turn = by => { query.set('page', data.page + by); go(`/issues?${query}`) }
  $('#before').onclick = () => turn(-1)
  $('#after').onclick = () => turn(1)

  const picks = $$('.pick')
  const show = () => {
    chosen.clear()
    for (const box of picks) if (box.checked) chosen.add(Number(box.value))
    $('#bulk').hidden = !chosen.size
    $('#bulk span').textContent = `${chosen.size} selected`
  }
  for (const box of picks) box.onchange = show
  $('#every').onchange = event => { for (const box of picks) box.checked = event.target.checked; show() }
  const all = async (change, said) => {
    const ids = [...chosen]
    await api('/api/issues', 'PATCH', { ids, ...change })
    toast(`${ids.length} ${ids.length === 1 ? 'issue' : 'issues'} ${said}`)
    drawList()
  }
  for (const button of $$('[data-do]')) button.onclick = () => all({ status: button.dataset.do }, button.dataset.do === 'open' ? 'reopened' : 'closed')
  $('#bulkLabel').onchange = event => all({ addLabel: event.target.value }, 'labelled')
}

async function drawIssue(id) {
  const { ok, error, issue, labels, people } = await api(`/api/issues/${id}`)
  if (!ok) return app.innerHTML = `<h1>${error}</h1><p><a href="/issues">All issues</a></p>`
  document.title = `${issue.title} | Harbor Issues`
  app.innerHTML = `<p class="crumbs"><a href="/issues">Issues</a> / #${issue.id}</p><h1>${esc(issue.title)}</h1>
<p><span class="badge">${issue.status === 'open' ? 'Open' : 'Closed'}</span> ${esc(issue.author)} opened this ${ago(issue.age)}</p>
<div class="split issue"><section><article class="comment"><p>${esc(issue.body)}</p></article>
<h2>${issue.comments.length} ${issue.comments.length === 1 ? 'comment' : 'comments'}</h2>${issue.comments.map(c => `<article class="comment"><h3>${esc(c.author)}</h3><p>${esc(c.text)}</p></article>`).join('')}
<form id="reply" class="stack"><label>Add a comment <textarea name="text" rows="4"></textarea></label><p class="error" role="alert"></p><div class="bar"><button type="button" id="toggle">${issue.status === 'open' ? 'Close issue' : 'Reopen issue'}</button><button class="main">Comment</button></div></form></section>
<aside><h2>Assignee</h2><select id="assignee" aria-label="Assignee"><option value="">Nobody</option>${people.map(p => `<option${issue.assignee === p ? ' selected' : ''}>${p}</option>`).join('')}</select>
<h2>Labels</h2><p>${issue.labels.map(chip).join(' ') || 'None yet'}</p><div class="menu"><button id="labels" aria-expanded="false">Edit labels</button><div class="pop" hidden>${labels.map(l => `<label><input type="checkbox" value="${l}"${issue.labels.includes(l) ? ' checked' : ''}> ${l}</label>`).join('')}<button id="useLabels" class="main">Apply</button></div></div></aside></div>`

  const change = async (body, said) => {
    await api('/api/issues', 'PATCH', { ids: [issue.id], ...body })
    toast(said)
    drawIssue(id)
  }
  $('#toggle').onclick = () => change({ status: issue.status === 'open' ? 'closed' : 'open' }, 'Status changed')
  $('#assignee').onchange = event => change({ assignee: event.target.value }, 'Assignee changed')
  $('#labels').onclick = () => {
    $('.pop').hidden = !$('.pop').hidden
    $('#labels').setAttribute('aria-expanded', !$('.pop').hidden)
  }
  $('#useLabels').onclick = () => change({ labels: $$('.pop input:checked').map(box => box.value) }, 'Labels changed')
  $('#reply').onsubmit = async event => {
    event.preventDefault()
    const reply = await api(`/api/issues/${id}/comments`, 'POST', { text: event.target.text.value })
    if (!reply.ok) return $('#reply .error').textContent = reply.error
    drawIssue(id)
  }
}

function draw() {
  const id = location.pathname.split('/')[2]
  return id ? drawIssue(id) : drawList()
}

app.onclick = event => {
  const link = event.target.closest('a[href^="/issues"]')
  if (!link || event.metaKey || event.ctrlKey) return
  event.preventDefault()
  go(link.getAttribute('href'))
}
onpopstate = draw
draw()
