export const $ = (selector, root = document) => root.querySelector(selector)
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)]
export const esc = text => String(text ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

export async function api(path, method = 'GET', body) {
  const reply = await fetch(path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
  return { ok: reply.ok, ...await reply.json() }
}

let timer
export function toast(text) {
  const box = $('#toast') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'toast' }))
  box.setAttribute('role', 'status')
  box.textContent = text
  clearTimeout(timer)
  timer = setTimeout(() => box.remove(), 4000)
}
