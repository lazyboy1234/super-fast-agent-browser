import { page } from './html.mjs'
import { LABELS, PEOPLE } from './data.mjs'

const PER_PAGE = 25
const slow = () => new Promise(done => setTimeout(done, 120))

const app = () => page({
  site: 'Harbor Issues', home: '/issues', title: 'Issues', script: 'issues.js', className: 'issues',
  nav: [['/issues', 'Issues'], ['/docs', 'Docs'], ['/admin', 'Admin'], ['/billing', 'Billing']],
  body: '<div id="app"><p>Loading...</p></div>',
})

async function list({ state, query }) {
  await slow()
  const text = (query.get('q') || '').toLowerCase()
  const labels = query.getAll('label')
  const found = state.issues.filter(issue =>
    (query.get('status') === 'all' || issue.status === (query.get('status') || 'open'))
    && issue.title.toLowerCase().includes(text)
    && labels.every(label => issue.labels.includes(label))
    && (!query.get('assignee') || (issue.assignee || 'nobody') === query.get('assignee')))
  const at = Number(query.get('page')) || 1
  const count = status => state.issues.filter(issue => issue.status === status).length
  return {
    json: {
      labels: LABELS, people: PEOPLE, open: count('open'), closed: count('closed'),
      total: found.length, page: at, pages: Math.max(1, Math.ceil(found.length / PER_PAGE)),
      issues: found.slice((at - 1) * PER_PAGE, at * PER_PAGE).map(({ body, comments, ...issue }) => ({ ...issue, comments: comments.length })),
    },
  }
}

const one = async ({ state, params }) => {
  await slow()
  const issue = state.issues.find(i => i.id === Number(params.id))
  return issue ? { json: { issue, labels: LABELS, people: PEOPLE } } : { status: 404, json: { error: 'There is no issue with this number.' } }
}

async function change({ state, body }) {
  await slow()
  for (const issue of state.issues.filter(i => body.ids.includes(i.id))) {
    if (body.status) issue.status = body.status
    if ('assignee' in body) issue.assignee = body.assignee || null
    if (body.addLabel) issue.labels = LABELS.filter(l => l === body.addLabel || issue.labels.includes(l))
    if (body.labels) issue.labels = LABELS.filter(l => body.labels.includes(l))
  }
  return { json: {} }
}

async function comment({ state, params, body }) {
  await slow()
  if (!body.text.trim()) return { status: 422, json: { error: 'Write something first.' } }
  state.issues.find(i => i.id === Number(params.id)).comments.push({ author: 'You', text: body.text.trim() })
  return { json: {} }
}

export default {
  'GET /issues': app, 'GET /issues/:id': app,
  'GET /api/issues': list, 'GET /api/issues/:id': one, 'PATCH /api/issues': change, 'POST /api/issues/:id/comments': comment,
}
