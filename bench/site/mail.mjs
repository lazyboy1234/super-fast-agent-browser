// A mailbox as a single page app: the server only sends JSON, public/mail.js draws everything.
import { bare } from './html.mjs'
import { CONTACTS, FOLDERS, ME } from './mail-data.mjs'

const PER_LOAD = 40
const slow = ms => new Promise(done => setTimeout(done, ms))
const app = () => bare({ title: 'Heron Mail', css: 'mail.css', script: 'mail.js', body: '<div id="app"><p class="wait">Loading your mail...</p></div>' })

// What was typed bold stays bold in the Sent folder. It says nothing about right or wrong, so it is not part of the state.
const looks = new WeakMap()
const tidy = html => html.replace(/<(?!\/?(b|strong|i|em|ul|li|br|div|p|a)\b)[^>]*>/gi, '')
const textOf = html => html.replace(/<(br|\/p|\/div|\/li)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
  .split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')

const named = email => ({ name: CONTACTS.find(one => one.email === email)?.name || email, email })
const written = state => state.sent.map((one, i) => ({ id: 9001 + i, date: '2026-11-16T09:55', folder: 'Sent', from: ME, to: one.to.map(named), cc: one.cc.map(named), subject: one.subject, text: one.text, html: looks.get(one) }))
const everything = state => [...state.mail, ...written(state)].reverse()
const unread = (state, one) => Boolean(one.unread) && !state.mailSeen.includes(one.id)

async function list({ state, query }) {
  await slow(180)
  const words = (query.get('q') || '').toLowerCase().split(/\s+/).filter(Boolean)
  const found = everything(state).filter(one => words.length
    ? one.folder !== 'Trash' && words.every(word => `${one.from.name} ${one.from.email} ${one.to.map(to => to.name).join(' ')} ${one.subject} ${one.text}`.toLowerCase().includes(word))
    : one.folder === query.get('folder'))
  const until = PER_LOAD + (Number(query.get('from')) || 0)
  return {
    json: {
      total: found.length,
      mails: found.slice(until - PER_LOAD, until).map(({ text, html, ...one }) => ({ ...one, unread: unread(state, one), start: text.replace(/\s+/g, ' ').slice(0, 110) })),
    },
  }
}

const folders = ({ state }) => ({ json: { drafts: state.drafts.length, folders: FOLDERS.map(name => ({ name, unread: state.mail.filter(one => one.folder === name && unread(state, one)).length })) } })

async function open({ state, params }) {
  await slow(150)
  const one = everything(state).find(mail => mail.id === Number(params.id))
  if (!one) return { status: 404, json: { error: 'This mail does not exist.' } }
  if (unread(state, one)) state.mailSeen.push(one.id)
  return { json: { mail: one } }
}

async function change({ state, body }) {
  await slow(200)
  for (const one of state.mail.filter(mail => body.ids.includes(mail.id))) {
    if (FOLDERS.includes(body.folder)) one.folder = body.folder
    if ('starred' in body) one.starred = Boolean(body.starred)
  }
  return { json: {} }
}

async function contacts({ query }) {
  await slow(350)
  const text = (query.get('q') || '').toLowerCase()
  return { json: { people: CONTACTS.filter(one => `${one.name} ${one.email}`.toLowerCase().includes(text)).slice(0, 6) } }
}

const letter = ({ to = [], cc = [], subject = '', html = '', replyTo = null }) => ({ to, cc, subject: subject.trim(), text: textOf(html), replyTo })

async function saveDraft({ state, params, body }) {
  await slow(150)
  const old = state.drafts.find(one => one.id === Number(params.id))
  const draft = old || { id: Math.max(0, ...state.drafts.map(one => one.id)) + 1 }
  Object.assign(draft, letter(body))
  looks.set(draft, tidy(body.html || ''))
  if (!old) state.drafts.push(draft)
  return { json: { id: draft.id } }
}

function dropDraft(state, id) {
  const at = state.drafts.findIndex(one => one.id === Number(id))
  if (at >= 0) state.drafts.splice(at, 1)
}

async function send({ state, body }) {
  await slow(400)
  const one = letter(body)
  const bad = [...one.to, ...one.cc].find(email => !/^[^\s@]+@[^\s@]+\.[a-z]+$/i.test(email))
  if (!one.to.length) return { status: 422, json: { error: 'Please enter at least one recipient.' } }
  if (bad) return { status: 422, json: { error: `${bad} is not an e-mail address.` } }
  dropDraft(state, body.draft)
  looks.set(one, tidy(body.html || ''))
  state.sent.push(one)
  return { json: {} }
}

export default {
  'GET /mail': app, 'GET /mail/:folder': app, 'GET /mail/:folder/:id': app,
  'GET /api/mail': list, 'GET /api/mail-folders': folders, 'GET /api/mail/:id': open, 'PATCH /api/mail': change, 'GET /api/contacts': contacts,
  'GET /api/drafts': ({ state }) => ({ json: { drafts: state.drafts.map(one => ({ ...one, html: looks.get(one), to: one.to.map(named), cc: one.cc.map(named) })) } }),
  'POST /api/drafts': saveDraft, 'PUT /api/drafts/:id': saveDraft,
  'DELETE /api/drafts/:id': async ({ state, params }) => { await slow(120); dropDraft(state, params.id); return { json: {} } },
  'POST /api/send': send,
}
