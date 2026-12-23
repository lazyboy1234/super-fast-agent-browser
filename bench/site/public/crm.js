// The server sends finished pieces of HTML, this file only puts them in their place.
// data-get on a button and data-post on a form say where to ask, data-into says what the answer replaces.
import { $, $$, toast } from './tool.js'

const turns = new WeakMap()

async function swap(target, url, { post, inside } = {}) {
  const turn = (turns.get(target) || 0) + 1
  turns.set(target, turn)
  target.classList.add('busy')
  const address = new URL(url, location)
  address.searchParams.set('part', 1)
  const reply = await fetch(address, post && { method: 'POST', body: new URLSearchParams(new FormData(post)) })
  const piece = document.createElement('template')
  piece.innerHTML = await reply.text()
  // Somebody who types on gets the answer to the last question, not to the one before.
  if (turns.get(target) !== turn) return
  target.classList.remove('busy')
  if (!reply.ok) return toast('Something went wrong. Please load the page again.')
  const said = $('[data-toast]', piece.content)
  if (said) toast(said.textContent)
  said?.remove()
  const first = $('form input, form select', piece.content)
  if (inside) target.replaceChildren(piece.content)
  else target.replaceWith(piece.content)
  $('dialog', target)?.showModal()
  if (!inside && first) first.focus()
}

const place = (from, where) => where.startsWith('#') ? [$(where), { inside: true }] : [from.closest(where), {}]

document.addEventListener('click', event => {
  const button = event.target.closest('[data-get]')
  if (button) return swap(place(button, button.dataset.into)[0], button.dataset.get)
  if (event.target.closest('[data-close]')) return event.target.closest('dialog').close()
  const tab = event.target.closest('.tabs a')
  if (!tab || event.metaKey || event.ctrlKey) return
  event.preventDefault()
  if (tab.pathname !== location.pathname) history.pushState(null, '', tab.href)
  open()
})

function open() {
  for (const tab of $$('.tabs a')) tab.pathname === location.pathname ? tab.setAttribute('aria-current', 'page') : tab.removeAttribute('aria-current')
  swap($('#panel'), location.pathname, { inside: true })
}
if ($('#panel')) window.addEventListener('popstate', open)

document.addEventListener('submit', event => {
  const form = event.target
  if (!form.dataset.post) return
  event.preventDefault()
  const [target, how] = place(form, form.dataset.into)
  for (const button of $$('button', form)) button.disabled = true
  swap(target, form.dataset.post, { ...how, post: form })
})

document.addEventListener('change', event => event.target.form?.matches('[data-auto]') && event.target.form.requestSubmit())

const filter = $('.filter')
let timer
filter?.addEventListener('input', () => {
  clearTimeout(timer)
  timer = setTimeout(() => {
    const url = `/crm?${new URLSearchParams(new FormData(filter))}`
    history.replaceState(null, '', url)
    swap($('#rows'), url, { inside: true })
  }, 300)
})
