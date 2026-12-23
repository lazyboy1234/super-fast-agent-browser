// The drive is made of custom elements. Each one keeps its markup and its styles in a shadow root of its own.
import { api, esc, toast } from './tool.js'

const sheet = text => { const css = new CSSStyleSheet(); css.replaceSync(text); return css }
const BASE = sheet(`
  :host { display: block } * { box-sizing: border-box } [hidden] { display: none !important }
  button, input { font: inherit; color: inherit }
  button { cursor: pointer; border: 1px solid #cfc6bb; background: #fff; border-radius: 6px; padding: 6px 14px }
  button:hover { background: #f4efe8 } button:disabled { opacity: .5; cursor: default }
  .main { background: #a3461f; border-color: #a3461f; color: #fff } .main:hover { background: #8c3b19 }
  input { border: 1px solid #cfc6bb; border-radius: 6px; padding: 7px 10px; background: #fff }
  h2 { font-size: 18px; margin: 0 0 14px } p { margin: 0 0 8px } a { color: inherit }
  .plain { border: 0; background: none; padding: 4px 6px } .error { color: #b3261e } small { color: #857a6e }
  dialog { border: 0; border-radius: 12px; padding: 24px; width: 520px; box-shadow: 0 14px 60px #0005; color: inherit; overflow: visible }
  dialog::backdrop { background: #2b262266 } .foot { display: flex; gap: 10px; justify-content: flex-end; align-items: center; margin-top: 20px }`)

class Part extends HTMLElement {
  constructor() {
    super()
    this.attachShadow({ mode: 'open' }).adoptedStyleSheets = [BASE, ...this.constructor.look ? [this.constructor.look] : []]
  }
  $(selector) { return this.shadowRoot.querySelector(selector) }
  $$(selector) { return [...this.shadowRoot.querySelectorAll(selector)] }
  draw(html) { this.shadowRoot.innerHTML = html }
  tell(name, detail) { this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true })) }
}
const make = (name, values) => Object.assign(document.createElement(name), values)
const date = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const size = kb => !kb ? '' : kb < 1000 ? `${kb} KB` : `${(kb / 1000).toFixed(1)} MB`

// A button that opens a short list of choices.
class DriveMenu extends Part {
  static look = sheet(`:host { position: relative; display: inline-block } div { position: absolute; right: 0; top: calc(100% + 4px); z-index: 7; background: #fff; border-radius: 8px; box-shadow: 0 8px 30px #0003; padding: 6px; min-width: 170px }
    div button { display: block; width: 100%; text-align: left; border: 0; white-space: nowrap } .dots { border: 0; background: none; font-weight: 700; padding: 4px 10px }`)
  connectedCallback() {
    this.draw(`<button type="button" class="${this.text ? '' : 'dots'}" aria-haspopup="menu" aria-expanded="false"${this.hint ? ` title="${esc(this.hint)}"` : ''}>${this.text ? `${esc(this.text)} ▾` : '⋮'}</button><div role="menu" hidden>${this.items.map(item => `<button type="button" role="menuitem">${item}</button>`).join('')}</div>`)
    const list = this.$('div')
    const open = on => { list.hidden = !on; this.$('button').setAttribute('aria-expanded', on) }
    this.$('button').onclick = () => open(list.hidden)
    for (const item of this.$$('[role=menuitem]')) item.onclick = () => { open(false); this.pick(item.textContent) }
    this.away = event => { if (!event.composedPath().includes(this)) open(false) }
    document.addEventListener('click', this.away)
  }
  disconnectedCallback() { document.removeEventListener('click', this.away) }
}

class DriveRow extends Part {
  static look = sheet(`.row { display: grid; grid-template-columns: 26px 1fr 130px 120px 70px 40px; gap: 10px; align-items: center; padding: 5px 14px; border-bottom: 1px solid #ece6de }
    .row:hover { background: #f4efe8 } :host([open]) .row { background: #f6e6dc } .name { border: 0; background: none; padding: 4px 0; text-align: left; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
    .icon { width: 26px; height: 26px; border-radius: 4px; font-size: 8px; display: grid; place-items: center; color: #fff; background: #8a8178; text-transform: uppercase } .folder { background: #d99a3d; height: 18px; border-radius: 3px 8px 3px 3px }
    .pdf { background: #b8433a } .docx { background: #3a68b8 } .xlsx { background: #2f8a55 } .jpg, .png, .svg { background: #7a54a8 } form { display: flex; gap: 6px; align-items: center; grid-column: 2 / 6 } form input { flex: 1 }`)
  connectedCallback() {
    const one = this.file
    const title = one.type === 'folder' ? `<a class="name" href="/files/${one.id}">${esc(one.name)}</a>` : `<button type="button" class="name">${esc(one.name)}</button>`
    this.setAttribute('role', 'listitem')
    this.draw(`<div class="row"><span class="icon ${one.type}">${one.type === 'folder' ? '' : one.type}</span><span>${title}${one.shared ? ' <small>shared</small>' : ''}${this.found ? `<br><small>in ${esc(one.where)}</small>` : ''}</span><small>${date(one.changed)}</small><small>${esc(one.by)}</small><small>${size(one.size)}</small><span class="more"></span></div>`)
    this.$('button.name')?.addEventListener('click', () => this.tell('details', one))
    this.$('.more').append(make('drive-menu', {
      hint: 'More', items: ['Details', 'Rename', 'Move to...', 'Share', 'Delete'],
      pick: item => item === 'Rename' ? this.rename() : this.tell({ Details: 'details', 'Move to...': 'move', Share: 'share', Delete: 'remove' }[item], one),
    }))
  }
  rename() {
    const cell = this.$('.name').parentElement
    const form = make('form', { innerHTML: '<input aria-label="New name"><button title="Save">✓</button><button type="button" title="Cancel">✕</button><span class="error" role="alert"></span>' })
    const [input, , cancel] = form.children
    for (const other of [...cell.parentElement.children].slice(2, 5)) other.hidden = true
    cell.replaceWith(form)
    input.value = this.file.name
    input.focus()
    input.setSelectionRange(0, this.file.type === 'folder' ? -1 : this.file.name.lastIndexOf('.'))
    cancel.onclick = () => this.connectedCallback()
    input.onkeydown = event => { if (event.key === 'Escape') this.connectedCallback() }
    form.onsubmit = async event => {
      event.preventDefault()
      const { ok, error } = await api(`/api/files/${this.file.id}`, 'PATCH', { name: input.value })
      if (!ok) return form.lastChild.textContent = error
      toast('Renamed')
      this.tell('changed')
    }
  }
}

class DriveDetails extends Part {
  static look = sheet(`:host { width: 330px; background: #fff; border-left: 1px solid #ece6de; padding: 18px 20px; overflow: auto } .top { display: flex; justify-content: space-between; align-items: start; gap: 8px } h2 { overflow-wrap: anywhere; font-size: 16px }
    .page { border: 1px solid #ddd5ca; box-shadow: 0 3px 12px #0001; padding: 20px 18px; min-height: 250px; margin-bottom: 16px; font: 13px/1.5 Georgia, serif } .page p:first-child { font-size: 16px; font-weight: 700 } .photo { height: 180px; border-radius: 6px; margin-bottom: 16px }
    dl { display: grid; grid-template-columns: 80px 1fr; gap: 6px; margin: 0; font-size: 14px } dt { color: #857a6e } dd { margin: 0 }`)
  async show(id) {
    this.hidden = false
    this.draw('<p>Loading...</p>')
    const { file, error } = await api(`/api/files/${id}`)
    if (!file) return this.draw(`<p>${error}</p>`)
    const preview = file.page ? `<div class="page">${file.page.map(line => `<p>${esc(line)}</p>`).join('')}</div>`
      : ['jpg', 'png'].includes(file.type) ? `<div class="photo" style="background: linear-gradient(${file.id * 40 % 360}deg, hsl(${file.id * 67 % 360} 40% 70%), hsl(${file.id * 31 % 360} 45% 45%))"></div>` : file.type === 'folder' ? '' : '<p><small>There is no preview for this kind of file.</small></p>'
    this.draw(`<div class="top"><h2>${esc(file.name)}</h2><button type="button" class="plain" title="Close">✕</button></div>${preview}
<dl><dt>Where</dt><dd>${file.where.map(step => esc(step.name)).join(' / ') || 'All files'}</dd>${file.size ? `<dt>Size</dt><dd>${size(file.size)}</dd>` : ''}<dt>Changed</dt><dd>${date(file.changed)} by ${esc(file.by)}</dd><dt>Access</dt><dd>${file.people.map(one => `${esc(one.name)} (${one.role.toLowerCase()})`).join('<br>')}${file.link ? '<br>Anybody with the link' : ''}</dd></dl>`)
    this.$('[title=Close]').onclick = () => this.tell('close')
  }
}

class DriveMove extends Part {
  static look = sheet(`ul { list-style: none; margin: 0; padding-left: 20px } .tree { height: 290px; overflow: auto; border: 1px solid #e3dbd0; border-radius: 8px; padding: 8px 10px } .tree > ul { padding: 0 }
    li > button { border: 0; background: none; padding: 4px 8px } .twist { width: 26px; padding: 4px 0 } [aria-pressed=true] { background: #f6e6dc; font-weight: 600 } i { display: inline-block; width: 26px }`)
  connectedCallback() {
    this.draw(`<dialog aria-label="Move"><h2>Move "${esc(this.file.name)}"</h2><div class="tree"></div><p class="error" role="alert"></p><div class="foot"><button type="button" id="no">Cancel</button><button type="button" id="yes" class="main" disabled>Move here</button></div></dialog>`)
    this.grow(this.$('.tree'), 0)
    this.$('dialog').onclose = () => this.remove()
    this.$('#no').onclick = () => this.$('dialog').close()
    this.$('#yes').onclick = async () => {
      const { ok, error } = await api(`/api/files/${this.file.id}`, 'PATCH', { parent: this.target.id })
      if (!ok) return this.$('.error').textContent = error
      toast(`Moved to ${this.target.name}`)
      this.tell('changed')
      this.$('dialog').close()
    }
    this.$('dialog').showModal()
  }
  // The branches of the tree are loaded when somebody opens them.
  async grow(into, parent) {
    const { folders } = await api(`/api/folders?parent=${parent}`)
    const list = into.appendChild(document.createElement('ul'))
    for (const folder of folders) {
      const item = list.appendChild(make('li', { innerHTML: `${folder.more ? '<button type="button" class="twist" aria-expanded="false" title="Open">▸</button>' : '<i></i>'}<button type="button" aria-pressed="false">${esc(folder.name)}</button>` }))
      const twist = item.querySelector('.twist')
      if (twist) twist.onclick = async () => {
        const on = twist.getAttribute('aria-expanded') === 'false'
        twist.setAttribute('aria-expanded', on)
        twist.textContent = on ? '▾' : '▸'
        if (on && !item.querySelector('ul')) await this.grow(item, folder.id)
        else if (item.querySelector('ul')) item.querySelector('ul').hidden = !on
      }
      item.querySelector('[aria-pressed]').onclick = event => {
        this.target = folder
        for (const other of this.$$('[aria-pressed]')) other.setAttribute('aria-pressed', other === event.currentTarget)
        this.$('#yes').disabled = false
      }
    }
  }
}

// Text field that asks the server who could be meant.
class PersonField extends Part {
  static look = sheet(`:host { position: relative; flex: 1 } input { width: 100% } ul { position: absolute; z-index: 8; left: 0; right: 0; top: calc(100% + 4px); list-style: none; margin: 0; padding: 6px; background: #fff; border-radius: 8px; box-shadow: 0 8px 30px #0003 } li { padding: 6px 10px; border-radius: 6px; cursor: pointer } li:hover { background: #f6e6dc } label { display: block }`)
  connectedCallback() {
    this.draw('<label>Add people <input type="text" placeholder="Name or e-mail" autocomplete="off"></label><ul role="listbox" hidden></ul>')
    const input = this.$('input'), list = this.$('ul')
    let wait, asked = 0
    const take = one => { this.person = one; input.value = one.name; list.hidden = true }
    input.oninput = () => {
      this.person = null
      list.hidden = true
      clearTimeout(wait)
      const mine = ++asked
      wait = setTimeout(async () => {
        const q = input.value.trim()
        const { people } = q.length < 2 ? { people: [] } : await api(`/api/people?${new URLSearchParams({ q })}`)
        if (mine !== asked) return
        list.hidden = !people.length
        list.innerHTML = people.map(one => `<li role="option"><b>${esc(one.name)}</b> <small>${esc(one.email)}</small></li>`).join('')
        for (const [i, item] of [...list.children].entries()) item.onclick = () => take(people[i])
        this.first = people[0]
      }, 250)
    }
    input.onkeydown = event => { if (event.key === 'Enter' && !list.hidden) { event.preventDefault(); take(this.first) } }
  }
  clear() { this.person = null; this.$('input').value = '' }
}

class DriveShare extends Part {
  static look = sheet(`.add { display: flex; gap: 8px; align-items: end } ul { list-style: none; margin: 8px 0 18px; padding: 0 } li { display: flex; align-items: center; gap: 12px; padding: 7px 0 } li > div { flex: 1; line-height: 1.25 } li small { display: block }
    .face { width: 34px; height: 34px; border-radius: 50%; background: #d8c3a5; display: grid; place-items: center; font-size: 13px; font-weight: 600 } h3 { font-size: 15px; margin: 18px 0 0 } .link h3 { margin: 0 } .link { display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #ece6de; padding-top: 14px } .sure { background: #fbeae6; border-radius: 8px; padding: 8px 12px }`)
  connectedCallback() {
    this.draw(`<dialog aria-label="Share"><h2>Share "${esc(this.file.name)}"</h2><div class="add"><person-field></person-field><span id="role"></span><button type="button" id="add">Add</button></div><p class="error" role="alert"></p>
<h3>Who has access</h3><ul></ul><div class="link"><h3>Link</h3><span></span></div><div class="foot"><span role="status"></span><button type="button" class="main" id="done">Done</button></div></dialog>`)
    this.choose('Can view')
    this.$('#done').onclick = () => this.$('dialog').close()
    this.$('dialog').onclose = () => { this.tell('changed'); this.remove() }
    this.$('#add').onclick = async () => {
      const field = this.$('person-field')
      if (!field.person) return this.$('.error').textContent = 'Please choose a person from the list.'
      const { name } = field.person
      field.clear()
      await this.save({ name, role: this.role }, `${name} was added`)
      this.choose('Can view')
    }
    this.load().then(() => this.$('dialog').showModal())
  }
  choose(role) {
    this.role = role
    this.$('#role').replaceChildren(make('drive-menu', { text: role, items: ['Can view', 'Can comment', 'Can edit'], pick: item => this.choose(item) }))
  }
  async save(change, said) {
    const { ok, error } = await api(`/api/files/${this.file.id}${'name' in change ? '/people' : ''}`, 'name' in change ? 'PUT' : 'PATCH', change)
    this.$('.error').textContent = error || ''
    await this.load()
    if (ok) this.$('[role=status]').textContent = said
  }
  async load() {
    const { file } = await api(`/api/files/${this.file.id}`)
    this.$('ul').replaceChildren(...file.people.map(one => {
      const item = make('li', { innerHTML: `<span class="face">${one.name.split(' ').map(word => word[0]).join('')}</span><div>${esc(one.name)}<small>${esc(one.email)}</small></div>` })
      if (one.role === 'Owner') item.append('Owner')
      else item.append(make('drive-menu', {
        text: one.role, items: ['Can view', 'Can comment', 'Can edit', 'Remove access'],
        pick: role => role === 'Remove access' ? this.ask(item, one) : this.save({ name: one.name, role }, 'Access changed'),
      }))
      return item
    }))
    this.$('.link span').replaceChildren(make('drive-menu', { text: file.link ? 'Anybody with the link can view' : 'Only the people above', items: ['Only the people above', 'Anybody with the link can view'], pick: item => this.save({ link: item.startsWith('Any') }, 'Link access changed') }))
  }
  ask(item, one) {
    item.className = 'sure'
    item.innerHTML = `<div>Take away access from ${esc(one.name)}?</div><button type="button">Keep</button><button type="button" class="main">Remove</button>`
    const [, keep, remove] = item.children
    keep.onclick = () => this.load()
    remove.onclick = () => this.save({ name: one.name, role: null }, `${one.name} was removed`)
  }
}

class DriveApp extends Part {
  static look = sheet(`:host { display: grid; grid-template: 60px 1fr / 1fr auto; height: 100vh } header { grid-column: 1 / 3; display: flex; align-items: center; gap: 24px; padding: 0 24px; background: #2b2622; color: #fff } header a { text-decoration: none; font-weight: 700; font-size: 18px } header form { flex: 1; max-width: 460px } header input { width: 100%; border: 0; color: #2b2622 } header span { margin-left: auto }
    main { padding: 20px 24px; overflow: auto } .bar { display: flex; align-items: center; gap: 12px; margin-bottom: 14px } nav { flex: 1; font-size: 18px } nav a { text-decoration: none; color: #a3461f } .head { display: grid; grid-template-columns: 26px 1fr 130px 120px 70px 40px; gap: 10px; padding: 6px 14px; color: #857a6e; font-size: 13px; border-bottom: 1px solid #cfc6bb } #more { display: block; margin: 16px auto }`)
  connectedCallback() {
    this.draw(`<header><a href="/files">Harbor Files</a><form role="search"><input type="search" name="q" placeholder="Search file names" aria-label="Search file names"></form><span>Lindholt Interiors</span></header>
<main><div class="bar"><nav aria-label="Folder"></nav><button type="button" id="new">New folder</button></div><div class="head"><span></span><span>Name</span><span>Changed</span><span>By</span><span>Size</span></div><div role="list" id="rows"></div><button type="button" id="more" hidden>Show more</button></main><drive-details hidden></drive-details>`)
    this.$('form').onsubmit = event => { event.preventDefault(); this.go(`/files?${new URLSearchParams({ q: this.$('input').value.trim() })}`) }
    this.$('#new').onclick = () => this.ask({ title: 'New folder', field: 'Name of the folder', yes: 'Create' }, async name => {
      const reply = await api('/api/files', 'POST', { name, parent: this.parent })
      if (reply.ok) this.list()
      return reply.error
    })
    this.$('#more').onclick = () => this.add()
    this.shadowRoot.addEventListener('click', event => {
      const link = event.composedPath().find(node => node.href)
      if (!link || event.metaKey || event.ctrlKey) return
      event.preventDefault()
      this.go(link.getAttribute('href'))
    })
    const panel = this.$('drive-details')
    this.addEventListener('close', () => { panel.hidden = true })
    this.addEventListener('changed', () => { panel.hidden = true; this.list() })
    this.addEventListener('details', event => {
      for (const row of this.$$('drive-row')) row.toggleAttribute('open', row.file.id === event.detail.id)
      panel.show(event.detail.id)
    })
    this.addEventListener('move', event => this.shadowRoot.append(make('drive-move', { file: event.detail })))
    this.addEventListener('share', event => this.shadowRoot.append(make('drive-share', { file: event.detail })))
    this.addEventListener('remove', ({ detail: file }) => this.ask({ title: `Delete "${file.name}"?`, text: 'The administrator can bring deleted things back for 30 days.', yes: 'Delete' }, async () => {
      await api(`/api/files/${file.id}`, 'DELETE')
      toast(`${file.name} was deleted`)
      panel.hidden = true
      this.list()
    }))
    onpopstate = () => this.list()
    this.list()
  }
  go(url) {
    history.pushState({}, '', url)
    this.$('drive-details').hidden = true
    this.list()
  }
  async list() {
    const at = location.href
    const q = new URLSearchParams(location.search).get('q') || ''
    this.parent = Number(location.pathname.split('/')[2]) || 0
    this.fetchFrom = from => api(`/api/files?${new URLSearchParams({ q, parent: this.parent, from })}`)
    const reply = await this.fetchFrom(0)
    if (at !== location.href) return
    const { path = [], error } = reply
    document.title = `${path.at(-1)?.name || 'All files'} | Harbor Files`
    this.$('input').value = q
    this.$('nav').innerHTML = error || (q ? `Results for "${esc(q)}"` : [{ id: '', name: 'All files' }, ...path].map((step, i) => i === path.length ? `<b>${esc(step.name)}</b>` : `<a href="/files/${step.id}">${esc(step.name)}</a> / `).join(''))
    this.$('#rows').replaceChildren()
    this.add(reply)
  }
  async add(reply) {
    const rows = this.$('#rows')
    const { items = [], total = 0 } = reply || await this.fetchFrom(rows.children.length)
    rows.append(...items.map(file => make('drive-row', { file, found: Boolean(new URLSearchParams(location.search).get('q')) })))
    this.$('#more').hidden = rows.children.length >= total
    if (!total) rows.innerHTML = '<p style="padding: 20px">There is nothing here.</p>'
  }
  // The only kind of question this page asks: a title, maybe a field, two buttons.
  ask({ title, text = '', field, yes }, act) {
    const box = make('dialog', { innerHTML: `<form><h2>${esc(title)}</h2><p>${text}</p>${field ? `<label>${field} <input name="answer"></label>` : ''}<p class="error" role="alert"></p><div class="foot"><button type="button">Cancel</button><button class="main">${yes}</button></div></form>` })
    this.shadowRoot.append(box)
    box.onclose = () => box.remove()
    box.querySelector('[type=button]').onclick = () => box.close()
    box.querySelector('form').onsubmit = async event => {
      event.preventDefault()
      const error = await act(event.target.answer?.value)
      if (error) box.querySelector('.error').textContent = error
      else box.close()
    }
    box.showModal()
  }
}

for (const [name, part] of Object.entries({ 'drive-menu': DriveMenu, 'drive-row': DriveRow, 'drive-details': DriveDetails, 'drive-move': DriveMove, 'person-field': PersonField, 'drive-share': DriveShare, 'drive-app': DriveApp })) customElements.define(name, part)
