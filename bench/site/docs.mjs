import { readFileSync } from 'node:fs'
import { esc, page } from './html.mjs'

const PAGES = readFileSync(new URL('docs.txt', import.meta.url), 'utf8').split(/^=== /m).slice(1).map(text => {
  const [head, ...rest] = text.split('\n')
  const [slug, title] = head.split(' | ')
  return { slug, title, blocks: rest.join('\n').trim().split(/\n\n+/) }
})

const id = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-')
const inline = text => esc(text).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\[([^\]]+)\]\((\S+?)\)/g, '<a href="/docs/$2">$1</a>')

function block(text) {
  if (text.startsWith('## ')) return `<h2 id="${id(text.slice(3))}">${inline(text.slice(3))}</h2>`
  if (text.startsWith('$ ')) return `<pre><code>${esc(text.replace(/^\$ /gm, ''))}</code></pre>`
  if (text.startsWith('- ')) return `<ul>${text.split('\n').map(line => `<li>${inline(line.slice(2))}</li>`).join('')}</ul>`
  if (text.startsWith('| ')) {
    const [head, ...rows] = text.split('\n').map(line => line.slice(2).split(' | '))
    return `<table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
  }
  return `<p>${inline(text)}</p>`
}

const shell = (title, body, query = '') => page({
  site: 'Harbor Docs', home: '/docs', title, className: 'docs',
  nav: [['/docs', 'Docs'], ['/issues', 'Issues'], ['/account', 'Sign in']],
  aside: `<form class="search" action="/docs/search" role="search"><input name="q" type="search" placeholder="Search the docs" aria-label="Search the docs" value="${esc(query)}"><button>Search</button></form>`,
  body: `<aside><nav aria-label="Documentation">${PAGES.map(p => `<a href="/docs/${p.slug}">${esc(p.title)}</a>`).join('')}</nav></aside><article>${body}</article>`,
})

function read({ params }) {
  const at = PAGES.findIndex(p => p.slug === params.slug)
  if (at < 0) return
  const { title, blocks } = PAGES[at]
  const heads = blocks.filter(b => b.startsWith('## ')).map(b => b.slice(3))
  const next = PAGES[at + 1]
  return shell(title, `<h1>${esc(title)}</h1>${heads.length > 3 ? `<nav aria-label="On this page"><p>On this page</p><ul>${heads.map(h => `<li><a href="#${id(h)}">${esc(h)}</a></li>`).join('')}</ul></nav>` : ''}${blocks.map(block).join('\n')}
${next ? `<p>Next: <a href="/docs/${next.slug}">${esc(next.title)}</a></p>` : ''}<p>Was this page helpful? <button type="button">Yes</button> <button type="button">No</button></p>`)
}

function search({ query }) {
  const text = query.get('q') || ''
  const words = text.toLowerCase().split(/\s+/).filter(w => w.length > 2)
  const hits = PAGES.map(p => {
    const found = p.blocks.filter(b => words.some(w => b.toLowerCase().includes(w)))
    return { ...p, found, score: words.filter(w => `${p.title} ${p.blocks.join(' ')}`.toLowerCase().includes(w)).length * 100 + found.length }
  }).filter(p => p.found.length).sort((a, b) => b.score - a.score)
  return shell('Search', `<h1>Search</h1><p>${hits.length} pages for "${esc(text)}"</p>${hits.map(p => `<h2><a href="/docs/${p.slug}">${esc(p.title)}</a></h2><p>${inline(p.found[0].replace(/^(## |- |\| |\$ )/, '').slice(0, 160))}...</p>`).join('')}`, text)
}

const start = () => shell('Harbor Docs', `<h1>Harbor Docs</h1><p>Harbor keeps projects, issues and files of a team in one workspace. These pages explain how to set it up and how to keep it running.</p>${PAGES.map(p => `<h2><a href="/docs/${p.slug}">${esc(p.title)}</a></h2><p>${inline(p.blocks[0])}</p>`).join('')}`)

export default { 'GET /docs': start, 'GET /docs/search': search, 'GET /docs/:slug': read }
