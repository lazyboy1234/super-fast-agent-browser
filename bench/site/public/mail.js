import { $, $$, api, esc, toast } from './tool.js'

const SHAPES = {
  back: 'M20 12H5m6-7-7 7 7 7', archive: 'M4 5h16v4H4zM6 9v10h12V9m-8 4h4', folder: 'M3 6h7l2 2h9v11H3z', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', star: 'm12 4 2.4 5.2 5.6.6-4.2 3.9 1.2 5.7L12 16.5 7 19.4l1.2-5.7L4 9.8l5.6-.6z',
  close: 'm6 6 12 12M18 6 6 18', bold: 'M8 5h5a3.5 3.5 0 0 1 0 7H8zm0 7h6a3.5 3.5 0 0 1 0 7H8z', italic: 'M11 5h6M7 19h6M14.5 5l-5 14', list: 'M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01',
}
const icon = name => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${SHAPES[name]}"/></svg>`
const button = (name, title) => `<button type="button" class="icon" data-do="${name}" title="${title}">${icon(name)}</button>`
const FOLDERS = ['Inbox', 'Drafts', 'Sent', 'Site visits', 'Suppliers', 'Staff', 'Newsletters', 'Archive', 'Trash']
const pathOf = folder => `/mail/${folder.toLowerCase().replace(' ', '-')}`
const show = (date, options) => new Date(`${date}Z`).toLocaleString('en-GB', { timeZone: 'UTC', ...options })
const short = date => date.startsWith('2026-11-16') ? date.slice(11) : show(date, { day: 'numeric', month: 'short' })
const names = list => list.map(one => esc(one.name)).join(', ')

const app = $('#app')
app.innerHTML = `<header><a class="logo" href="/mail/inbox">Heron Mail</a>
<form id="find" role="search"><input name="q" type="search" placeholder="Search in all mail"><button>Search</button></form><span class="me" title="Ida Berger">IB</span></header>
<nav aria-label="Folders"><button id="compose" class="main">New message</button><ul></ul></nav><main></main>`
const main = $('main')

function go(url) {
  history.pushState({}, '', url)
  draw()
}

let now
async function drawFolders(folder = now) {
  now = folder
  const { folders, drafts } = await api('/api/mail-folders')
  const count = name => name === 'Drafts' ? drafts : folders.find(one => one.name === name)?.unread
  $('nav ul').innerHTML = FOLDERS.map(name => `<li><a href="${pathOf(name)}"${name === now ? ' aria-current="page"' : ''}>${name}${count(name) ? ` <b>${count(name)}</b>` : ''}</a></li>`).join('')
}

// The same three buttons for one open mail and for the ones ticked in a list.
const tools = `${button('archive', 'Archive')}<span class="menu">${button('folder', 'Move to')}<ul role="menu" hidden>${FOLDERS.filter(name => !['Drafts', 'Sent', 'Trash'].includes(name)).map(name => `<li><button type="button" role="menuitem">${name}</button></li>`).join('')}</ul></span>${button('trash', 'Delete')}`
function useTools(root, ids, after) {
  const move = async folder => {
    await api('/api/mail', 'PATCH', { ids: ids(), folder })
    toast(`${ids().length === 1 ? 'Moved' : `${ids().length} mails moved`} to ${folder}`)
    after()
  }
  const menu = $('[role=menu]', root)
  $('[data-do=archive]', root).onclick = () => move('Archive')
  $('[data-do=trash]', root).onclick = () => move('Trash')
  $('[data-do=folder]', root).onclick = event => { event.stopPropagation(); menu.hidden = !menu.hidden }
  for (const item of $$('[role=menuitem]', menu)) item.onclick = () => move(item.textContent)
}
document.addEventListener('click', () => { for (const menu of $$('.menu ul')) menu.hidden = true })

const row = (one, here) => `<li class="${one.unread ? 'unread' : ''}"><input type="checkbox" value="${one.id}"${one.id > 9000 ? ' disabled' : ''}><button type="button" class="star" title="${one.starred ? 'Starred' : 'Not starred'}" data-star="${one.id}">${icon('star')}</button>
<a href="${here}/${one.id}${location.search}"><span class="who">${one.folder === 'Sent' ? `To: ${names(one.to)}` : esc(one.from.name)}</span><span class="what">${esc(one.subject)}<small> ${esc(one.start)}</small></span>${here === '/mail/search' ? `<em>${one.folder}</em>` : ''}<time datetime="${one.date}">${short(one.date)}</time></a></li>`

async function drawList(folder) {
  const q = new URLSearchParams(location.search).get('q') || ''
  const here = folder ? pathOf(folder) : '/mail/search'
  const ask = from => api(`/api/mail?${new URLSearchParams({ folder: folder || '', q: folder ? '' : q, from })}`)
  const at = location.href
  const { mails, total } = await ask(0)
  if (location.href !== at) return
  drawFolders(folder || '')
  document.title = `${folder || 'Search'} | Heron Mail`
  $('#find').q.value = folder ? '' : q
  main.innerHTML = `<div class="tools"><h1>${folder || `Results for "${esc(q)}"`}</h1><span class="chosen" hidden><span></span>${tools}</span><span class="count">${total} ${total === 1 ? 'mail' : 'mails'}</span></div>
<ul class="mails"></ul>${total ? '' : '<p class="empty">Nothing here.</p>'}<button type="button" id="older">Show older mails</button>`
  const list = $('.mails')
  const ids = () => $$('input:checked', list).map(box => Number(box.value))
  const add = more => {
    list.insertAdjacentHTML('beforeend', more.map(one => row(one, here)).join(''))
    $('#older').hidden = list.children.length >= total
  }
  add(mails)
  $('#older').onclick = async () => {
    $('#older').disabled = true
    add((await ask(list.children.length)).mails)
    $('#older').disabled = false
  }
  list.onchange = () => {
    $('.chosen').hidden = !ids().length
    $('.chosen > span').textContent = `${ids().length} selected`
  }
  list.onclick = async event => {
    const star = event.target.closest('[data-star]')
    if (!star) return
    const starred = star.title !== 'Starred'
    star.title = starred ? 'Starred' : 'Not starred'
    await api('/api/mail', 'PATCH', { ids: [Number(star.dataset.star)], starred })
  }
  useTools($('.chosen'), ids, draw)
}

async function drawMail(back, id) {
  const at = location.href
  const { ok, error, mail } = await api(`/api/mail/${id}`)
  if (location.href !== at) return
  if (!ok) return main.innerHTML = `<h1>${error}</h1>`
  document.title = `${mail.subject} | Heron Mail`
  drawFolders(mail.folder)
  const written = mail.folder === 'Sent'
  const sender = written ? mail.to : [mail.from]
  main.innerHTML = `<div class="tools">${button('back', 'Back')}${id > 9000 ? '' : tools}<span class="count">${mail.folder}</span></div>
<article><h1>${esc(mail.subject) || '(no subject)'}</h1><div class="head"><span class="me">${esc(mail.from.name.split(' ').map(word => word[0]).join('').slice(0, 2))}</span><div><b>${esc(mail.from.name)}</b> <small>&lt;${esc(mail.from.email)}&gt;</small>
<small>to ${written ? names(mail.to) : 'me'}${mail.cc?.length ? `, copy to ${names(mail.cc)}` : ''}</small></div><time>${show(mail.date, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</time></div>
<div class="body">${mail.html || mail.text.split('\n').filter(Boolean).map(line => `<p>${esc(line)}</p>`).join('')}</div>
<div class="answer"><button type="button" id="reply">Reply</button> <button type="button" id="forward">Forward</button></div></article>`
  $('[data-do=back]').onclick = () => go(`${back}${location.search}`)
  if ($('[role=menu]', main)) useTools(main, () => [mail.id], () => go(`${back}${location.search}`))
  const plain = subject => subject.replace(/^((re|fwd): )+/i, '')
  $('#reply').onclick = () => compose({ to: sender, subject: `Re: ${plain(mail.subject)}`, replyTo: mail.id, quote: mail })
  $('#forward').onclick = () => compose({ subject: `Fwd: ${plain(mail.subject)}`, html: `<br><br>---- ${esc(mail.from.name)} wrote:${mail.text.split('\n').filter(Boolean).map(line => `<div>${esc(line)}</div>`).join('')}` })
}

async function drawDrafts() {
  const { drafts } = await api('/api/drafts')
  if (location.pathname !== '/mail/drafts') return
  drawFolders('Drafts')
  document.title = 'Drafts | Heron Mail'
  main.innerHTML = `<div class="tools"><h1>Drafts</h1><span class="count">${drafts.length} ${drafts.length === 1 ? 'draft' : 'drafts'}</span></div>
<ul class="mails">${drafts.map(one => `<li><button type="button" class="open" data-draft="${one.id}"><span class="who">${names(one.to) || '(nobody yet)'}</span><span class="what">${esc(one.subject) || '(no subject)'}<small> ${esc(one.text)}</small></span></button></li>`).join('')}</ul>${drafts.length ? '' : '<p class="empty">No drafts.</p>'}`
  for (const item of $$('[data-draft]')) item.onclick = () => compose(drafts.find(one => one.id === Number(item.dataset.draft)))
}

const valid = text => /^[^\s@]+@[^\s@]+\.[a-z]+$/i.test(text)

// A field for recipients: suggestions come from the server, chosen people become little chips.
function recipients(row, chosen, changed) {
  const input = $('input', row)
  const list = $('ul', row)
  let wait, asked = 0, found = [], at = 0
  const draw = () => {
    for (const chip of $$('.chip', row)) chip.remove()
    input.insertAdjacentHTML('beforebegin', chosen.map((one, i) => `<span class="chip">${esc(one.name)}<button type="button" data-drop="${i}" title="Remove">×</button></span>`).join(''))
  }
  const suggest = people => {
    found = people
    at = 0
    list.hidden = !people.length
    input.setAttribute('aria-expanded', Boolean(people.length))
    list.innerHTML = people.map((one, i) => `<li role="option" aria-selected="${i === at}"><b>${esc(one.name)}</b> ${esc(one.email)} <small>${one.about}</small></li>`).join('')
  }
  const take = one => {
    clearTimeout(wait)
    asked++
    if (!chosen.some(other => other.email === one.email)) chosen.push(one)
    input.value = ''
    suggest([])
    draw()
    changed()
  }
  const typed = () => { const email = input.value.trim().replace(/,$/, ''); if (valid(email)) take({ name: email, email }) }
  input.oninput = () => {
    clearTimeout(wait)
    suggest([])
    const mine = ++asked
    wait = setTimeout(async () => {
      const q = input.value.trim()
      const { people } = q.length < 2 ? { people: [] } : await api(`/api/contacts?${new URLSearchParams({ q })}`)
      if (mine === asked) suggest(people.filter(one => !chosen.some(other => other.email === one.email)))
    }, 250)
  }
  input.onkeydown = event => {
    if (event.key.startsWith('Arrow') && found.length) {
      event.preventDefault()
      at = (at + (event.key === 'ArrowUp' ? -1 : 1) + found.length) % found.length
      for (const [i, item] of [...list.children].entries()) item.setAttribute('aria-selected', i === at)
    } else if (['Enter', 'Tab', ','].includes(event.key) && input.value.trim()) {
      if (event.key !== 'Tab') event.preventDefault()
      if (found.length) take(found[at])
      else typed()
    } else if (event.key === 'Escape') suggest([])
    else if (event.key === 'Backspace' && !input.value && chosen.length) { chosen.pop(); draw(); changed() }
  }
  input.onblur = () => { typed(); setTimeout(() => suggest([]), 200) }
  list.onmousedown = event => event.preventDefault()
  list.onclick = event => { const item = event.target.closest('li'); if (item) take(found[[...list.children].indexOf(item)]) }
  row.addEventListener('click', event => {
    const drop = event.target.closest('[data-drop]')
    if (drop) { chosen.splice(drop.dataset.drop, 1); draw(); changed() }
    input.focus()
  })
  draw()
  return { typed, rest: () => input.value.trim(), emails: () => chosen.map(one => one.email) }
}

let composer
async function compose({ id = 0, to = [], cc = [], subject = '', html = '', replyTo = null, quote } = {}) {
  await composer?.close()
  const box = document.body.appendChild(Object.assign(document.createElement('section'), { className: 'composer' }))
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-label', subject || 'New message')
  const field = (name, label, hidden) => `<div class="line" data-field="${name}"${hidden ? ' hidden' : ''}><span>${label}</span><input type="text" aria-label="${label}" role="combobox" aria-expanded="false" autocomplete="off"><ul role="listbox" hidden></ul></div>`
  box.innerHTML = `<div class="bar"><b>${esc(subject) || 'New message'}</b><span class="saved" role="status"></span>${button('close', 'Save and close')}</div>
${field('to', 'To')}${field('cc', 'Cc', !cc.length)}<div class="line"><input name="subject" placeholder="Subject" value="${esc(subject)}">${cc.length ? '' : '<button type="button" id="addCc">Cc</button>'}</div>
<div class="text" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Message">${html}</div>
${quote ? `<details><summary>Quoted mail</summary><blockquote>${esc(quote.from.name)} wrote:<br>${esc(quote.text).replace(/\n+/g, '<br>')}</blockquote></details>` : ''}
<p class="error" role="alert"></p><div class="foot"><button type="button" class="main" id="send">Send</button>${button('bold', 'Bold')}${button('italic', 'Italic')}${button('list', 'Bulleted list')}<span></span>${button('trash', 'Discard draft')}</div>`

  const text = $('.text', box)
  let draft = id, timer, saving = Promise.resolve(), over = false
  const letter = () => ({ to: fields.to.emails(), cc: fields.cc.emails(), subject: $('[name=subject]', box).value, html: text.innerHTML, replyTo })
  const save = () => {
    clearTimeout(timer)
    timer = 0
    saving = saving.then(async () => {
      if (over) return
      $('.saved', box).textContent = 'Saving...'
      draft = (await api(`/api/drafts${draft ? `/${draft}` : ''}`, draft ? 'PUT' : 'POST', letter())).id
      $('.saved', box).textContent = 'Draft saved'
    })
    return saving
  }
  // A draft is kept shortly after the last change, without asking.
  const changed = () => { clearTimeout(timer); timer = setTimeout(save, 900) }
  const fields = Object.fromEntries(Object.entries({ to, cc }).map(([name, list]) => [name, recipients($(`[data-field=${name}]`, box), [...list], changed)]))
  $('[name=subject]', box).oninput = text.oninput = changed

  const leave = said => {
    over = true
    box.remove()
    composer = null
    if (said) toast(said)
    if (['Drafts', 'Sent'].includes(now) && location.pathname.split('/').length < 4) draw()
    else drawFolders()
  }
  composer = { close: async () => { if (timer) await save(); await saving; leave(draft ? 'Saved in Drafts' : '') } }
  $('[data-do=close]', box).onclick = composer.close
  $('.foot [data-do=trash]', box).onclick = async () => {
    clearTimeout(timer)
    await saving
    if (draft) await api(`/api/drafts/${draft}`, 'DELETE')
    leave('Draft discarded')
  }
  $('#addCc', box)?.addEventListener('click', event => {
    event.target.remove()
    $('[data-field=cc]', box).hidden = false
    $('[data-field=cc] input', box).focus()
  })
  for (const [name, command] of [['bold', 'bold'], ['italic', 'italic'], ['list', 'insertUnorderedList']]) {
    const one = $(`[data-do=${name}]`, box)
    one.onmousedown = event => event.preventDefault()
    one.onclick = () => { text.focus(); document.execCommand(command) }
  }
  $('#send', box).onclick = async () => {
    for (const one of Object.values(fields)) one.typed()
    const rest = Object.values(fields).map(one => one.rest()).find(Boolean)
    if (rest) return $('.error', box).textContent = `"${rest}" is not an address. Choose somebody from the list or type the whole address.`
    clearTimeout(timer)
    $('#send', box).disabled = true
    $('#send', box).textContent = 'Sending...'
    await saving
    const { ok, error } = await api('/api/send', 'POST', { ...letter(), draft })
    if (ok) return leave('Message sent')
    $('.error', box).textContent = error
    $('#send', box).disabled = false
    $('#send', box).textContent = 'Send'
  }
  if (to.length) text.focus()
  else $('[data-field=to] input', box).focus()
}

function draw() {
  const [, , place = 'inbox', id] = location.pathname.split('/')
  const folder = FOLDERS.find(name => pathOf(name) === `/mail/${place}`)
  if (id) return drawMail(`/mail/${place}`, Number(id))
  return folder === 'Drafts' ? drawDrafts() : drawList(folder)
}

app.onclick = event => {
  const link = event.target.closest('a[href^="/mail"]')
  if (!link || event.metaKey || event.ctrlKey) return
  event.preventDefault()
  go(link.getAttribute('href'))
}
$('#find').onsubmit = event => {
  event.preventDefault()
  const q = event.target.q.value.trim()
  if (q) go(`/mail/search?${new URLSearchParams({ q })}`)
}
$('#compose').onclick = () => compose()
onpopstate = draw
draw()
