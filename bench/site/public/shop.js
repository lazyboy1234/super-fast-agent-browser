const $ = selector => document.querySelector(selector)

for (const button of document.querySelectorAll('[data-consent]')) button.onclick = () => {
  document.cookie = `consent=${button.dataset.consent}; path=/`
  $('.cookies').remove()
}

for (const heart of document.querySelectorAll('.heart')) heart.onclick = () => {
  const on = heart.getAttribute('aria-pressed') === 'false'
  heart.setAttribute('aria-pressed', on)
  heart.textContent = on ? 'Saved' : 'Save for later'
}

$('#buy')?.addEventListener('submit', async event => {
  event.preventDefault()
  const form = event.target
  const reply = await fetch('/shop/cart', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: form.dataset.id, ...Object.fromEntries(new FormData(form)) }),
  })
  const { error, said, count } = await reply.json()
  $('#said').textContent = error || said
  $('#said').className = error ? 'error' : ''
  if (!error) $('#count').textContent = count
})
