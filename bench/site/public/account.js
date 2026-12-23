import { $, $$, api } from './tool.js'

const form = $('#settings')
form.onsubmit = async event => {
  event.preventDefault()
  const button = $('.save .main')
  button.disabled = true
  button.textContent = 'Saving...'
  const { ok, error, errors = {} } = await api('/account/settings', 'POST', Object.fromEntries(new FormData(form)))
  button.disabled = false
  button.textContent = 'Save changes'
  for (const note of $$('[data-for]')) note.textContent = errors[note.dataset.for] || ''
  const count = Object.keys(errors).length
  $('#said').className = ok ? 'good' : 'error'
  $('#said').textContent = ok ? 'Your changes have been saved.' : error || `Not saved. ${count} ${count === 1 ? 'field needs' : 'fields need'} your attention.`
  scrollTo(0, 0)
}
$('#closeAccount').onclick = async () => {
  if (!confirm('Close your account? This cannot be undone.')) return
  await api('/account/close', 'POST', {})
  location.href = '/account/logout'
}
