// A web page made from a number, as no person would write it. The same number gives the same page.
//   node test/random.js 17        prints page 17
import { fileURLToPath } from 'node:url'

const LOOKS = ['display: flex; flex-wrap: wrap; gap: 9px', 'display: grid; grid-template-columns: 1fr 1fr', 'display: inline-block', 'display: contents', 'float: left', 'cursor: pointer', 'columns: 2',
  'height: 60px; overflow: auto', 'direction: rtl', 'padding: 4px 9px; border: 1px solid', 'transform: scale(.8)', 'content-visibility: auto', 'opacity: .5', 'zoom: 1.3', 'width: 90px']
const HIDERS = ['<div style="display: none">|</div>', '<div hidden>|</div>', '<dialog>|</dialog>', '<div style="visibility: hidden; height: 30px">|</div>', '<div style="height: 0; overflow: hidden">|</div>', '<template>|</template>',
  '<div style="content-visibility: hidden">|</div>']
const SPOKEN = ['<div style="position: absolute; left: -9999px">|</div>', '<div style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)">|</div>']
const NOTES = '<script>top.used ??= []; addEventListener("click", e => { const it = e.composedPath().find(n => n.dataset?.n); if (it) top.used.push(it.dataset.n); if (it?.href) e.preventDefault() })</script>'

// Words that can be seen look like w12z, words that can not like h12z, and words for screen readers like s12z.
// Every control has one of them in its name.
export function randomPage(seed) {
  let s = Math.imul(seed + 1, 2654435761) >>> 0, n = 0, form = false, clickable = false
  const random = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const upTo = most => Math.floor(random() * most), pick = list => list[upTo(list.length)]
  const seen = [], hidden = [], controls = []
  const SORTS = { w: seen, h: hidden, s: [] }

  const word = sort => { const w = `${sort}${++n}z`; SORTS[sort].push(w); return w }
  // Like a link, a box to click goes by its words, and by a picture only when it has none.
  const picture = sort => { const w = word(sort); if (clickable && sort === 'w') seen.pop(); return w }
  const text = sort => Array.from({ length: 1 + upTo(4) }, () => word(sort)).join(' ')
  const control = (kind, make) => sort => { const w = word(sort); if (sort === 'w') controls.push({ kind, name: w }); return make(w, `data-n=${w}`) }
  const leaves = [
    text, text, text, sort => `<p>${text(sort)}</p>`, sort => `<h${1 + n % 4}>${text(sort)}</h${1 + n % 4}>`, sort => `<img alt="${picture(sort)}" width=60 height=30 src="data:,">`,
    control('link', (w, id) => `<a href="/note.html?${w}" ${id}>${w}</a>`), control('link', (w, id) => `<a href="/note.html?${w}" ${id}><div>${w}</div></a>`),
    control('button', (w, id) => `<button type=button ${id}>${w}</button>`), control('button', (w, id) => `<button type=button aria-label=${w} ${id}><svg width=20 height=20><circle cx=10 cy=10 r=9 /></svg></button>`),
    control('text', (w, id) => `<input aria-label=${w} ${id}>`), control('text', (w, id) => `<label>${w} <input ${id}></label>`), control('text', (w, id) => `<label for=${w}>${w}</label><textarea id=${w} ${id}></textarea>`),
    control('select', (w, id) => `<select aria-label=${w} ${id}><option>One<option>Two</select>`),
    control('check', (w, id) => `<label><input type=checkbox ${id}> ${w}</label>`), control('check', (w, id) => `<input type=checkbox id=${w} ${id} style="position: absolute; opacity: 0"><label for=${w} ${id}>${w}</label>`),
    control('radio', (w, id) => `<input type=radio name=r id=${w} ${id}><label for=${w}>${w}</label>`),
  ]
  const styled = inside => {
    const look = pick(LOOKS), before = clickable
    clickable ||= look === 'cursor: pointer'
    const box = `<div style="${look}">${inside()}</div>`
    clickable = before
    return box
  }
  const boxes = [
    inside => `<div>${inside()}</div>`, styled, styled, inside => `<span>${text('w')}</span>`,
    inside => `<ul>${`<li>${inside()}</li><li>${inside()}</li>`}</ul>`, inside => `<table><tr><td>${inside()}</td><td>${inside()}</td></tr></table>`, inside => `<${pick(['section', 'main', 'nav', 'aside', 'header', 'footer', 'blockquote'])}>${inside()}`,
    inside => `<details open><summary>${text('w')}</summary>${inside()}</details>`, inside => `<fieldset><legend>${text('w')}</legend>${inside()}</fieldset>`,
    inside => `<x-box><template shadowrootmode=open><p>${text('w')}</p><slot></slot></template>${inside()}</x-box>`,
    inside => `<iframe width=500 height=200 srcdoc="${(NOTES + inside()).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"></iframe>`,
    inside => { if (form) return inside(); form = true; const out = `<form>${inside()}</form>`; form = false; return out },
    () => pick(HIDERS).replace('|', some('h')), () => pick(SPOKEN).replace('|', some('s')), () => `<details><summary>${text('w')}</summary>${some('h')}</details>`,
  ]
  const some = (sort, depth = 9) => Array.from({ length: 1 + upTo(4) }, () => depth < 4 && random() < .5 ? pick(boxes)(() => some('w', depth + 1)) : pick(leaves)(sort)).join(' ')

  const html = `<title>Page ${seed}</title>${NOTES}${Array.from({ length: 5 }, () => some('w', 0)).join('\n')}`
  return { html, seen, hidden, controls }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log('<!doctype html>' + randomPage(+process.argv[2] || 0).html)
