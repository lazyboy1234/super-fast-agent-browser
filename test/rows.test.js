// Lists that change at random, drawn the ways that real pages draw them. A number never means another row.
// It may stop to work, but hardly ever while its own row is still there and says the same.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { startSite } from './site.js'

const LISTS = +process.env.LISTS || 80, FROM = +process.env.FROM || 0
const HOME = process.env.AGENT_BROWSER_HOME = mkdtempSync(join(tmpdir(), 'agent_browser-test-'))
const { launch } = await import('../src/chrome.js')
const { Browser } = await import('../src/browser.js')
const { Handles } = await import('../src/handles.js')
const { changes, compare, snapshot } = await import('../src/report.js')

// What a row says, made from a number that is used only once.
const word = n => 'BDFGKLMNPRST'[n % 12] + 'aeiou'[n % 5] + 'lmnrst'[n % 6] + 'aeiou'[(n * 3 + 1) % 5] + 'ndrsk'[(n / 12 | 0) % 5]
const SAYS = {
  name: (n, state) => [word(n), 'Vienna', state],
  order: (n, state) => [`Order ${1040 + n}`, state],
  bare: (n, state) => [String(1040 + n), state],
  time: n => [`${8 + (n >> 2)}:${['00', '15', '30', '45'][n & 3]}`, 'Dr. Miller'],
  price: n => ['Tea', `${(2.5 + n / 2).toFixed(2)} €`],
  count: n => ['Tea', `${n + 2} items`],
  room: (n, state) => [`Room ${n + 3}`, state],
  odd: (n, state) => [`${word(n)}’s “No. ${n + 2}½”…`, `(${n % 3}:${n + 1}) *${state}*:`, `${n % 4} m² × ${n + 5} Nov`]
}
const STATES = ['Paid', 'Open', 'Late', '3 left', '4 left']
const tools = r => r.names.map(name => `<button>${name}</button>`).join(' ') + (r.tools ? ' <button>Pin</button>' : '')
const LOOKS = {
  table: r => `<tr>${r.says.map(text => `<td>${text}</td>`).join('')}<td>${tools(r)}</td></tr>`,
  card: r => `<div class=card><h3>${r.says[0]}</h3>${r.says.slice(1).map(text => `<p>${text}</p>`).join('')}<p>${tools(r)}</p></div>`,
  top: r => `<div class=card><p>${tools(r)}</p><h3>${r.says[0]}</h3>${r.says.slice(1).map(text => `<p>${text}</p>`).join('')}</div>`,
  item: r => `<li>${r.says.join(', ')} ${tools(r)}</li>`,
  link: r => `<li><a href="#${r.id}">${r.says[0]}</a> ${r.says.slice(1).join(' ')} ${tools(r)}</li>`,
  flat: r => `<h3>${r.says[0]}</h3><p>${r.says.slice(1).join(', ') || '-'}</p><p>${tools(r)}</p>`,
  plain: r => `${r.says.map(text => `<p>${text}</p>`).join('')}<p>${tools(r)}</p>`
}
const PAGE = `<style>.card { border: 1px solid; margin: 4px }</style><h1>List</h1><main id=main></main><script>
  const kept = new Map(), parse = html => { const t = document.createElement('template'); t.innerHTML = html; return [...t.content.children] }
  // Writes what the new element says into the old one, as pages do that go by the place in the list.
  function write(old, now) {
    for (const { name, value } of now.attributes) old.setAttribute(name, value)
    const all = [...now.childNodes]
    all.forEach((node, i) => { const was = old.childNodes[i]; if (!was) old.append(node); else if (was.nodeName !== node.nodeName) was.replaceWith(node); else if (node.nodeType === 3) was.data = node.data; else write(was, node) })
    while (old.childNodes.length > all.length) old.lastChild.remove()
  }
  function draw(tag, rows, way) {
    let list = main.querySelector('#list')
    if (!list) { main.innerHTML = tag === 'table' ? '<table><tbody id=list></tbody></table>' : '<' + tag + ' id=list></' + tag + '>'; list = main.querySelector('#list') }
    const made = rows.map(([id, html]) => { const all = parse(tag === 'table' ? '<table><tbody>' + html + '</tbody></table>' : html); return [id, tag === 'table' ? [...all[0].querySelectorAll('tr')] : all] })
    for (const [id, all] of made) for (const el of all) el.dataset.row = id
    if (way === 'place') { const now = document.createElement('div'); now.append(...made.flatMap(([, all]) => all)); return write(list, now) }
    if (way === 'anew') return list.replaceChildren(...made.flatMap(([, all]) => all))
    list.replaceChildren(...made.flatMap(([id, all]) => { const old = kept.get(id); if (old) all.forEach((el, i) => write(old[i], el)); else kept.set(id, all); return kept.get(id) }))
  }</script>`

function dice(seed) {
  let a = seed * 0x9E3779B1 | 0
  const next = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32 }
  const under = n => Math.floor(next() * n)
  return { under, pick: list => list[under(list.length)] }
}

test(`${LISTS} lists that change at random`, async t => {
  const site = await startSite(), browser = await new Browser(await launch({ profile: 'random' }), { size: [1280, 720] }).start()
  const wrong = [], needless = [], sum = { kept: 0, gone: 0, refused: 0 }

  async function check(tab, seed) {
    const { under, pick } = dice(seed + 1), kind = pick(Object.keys(SAYS)), look = pick(Object.keys(LOOKS)), names = pick([['Open'], ['Add', 'Delete'], ['Open']]), pin = under(3) === 0
    const tag = look === 'table' ? 'table' : /item|link/.test(look) ? 'ul' : 'div', where = `list ${seed} (${kind}, ${look})`
    let used = 0, rows = [], tells = [], known = null
    const fresh = () => { const n = used++; return { id: `r${n}`, n, state: pick(STATES), names } }
    const says = r => SAYS[kind](r.n, r.state)
    const draw = async way => { const { error, value } = await tab.js(`draw(${JSON.stringify(tag)}, ${JSON.stringify(rows.map(r => [r.id, LOOKS[look]({ ...r, says: says(r) })]))}, '${way}')`); assert.equal(error, undefined, `${where}: ${error} ${value}`) }
    const handles = new Handles(), told = new Map()

    await tab.goto(site.page(PAGE))
    for (let i = 3 + under(5); i--;) rows.push(fresh())
    if (pin) pick(rows).tools = true
    await draw('anew')
    const history = ['start']
    for (let round = 0; round < 7; round++) {
      const view = await tab.view(), controls = [...view.controls.values()].filter(c => c.kind === 'button'), world = tab.worlds.get(tab.main)
      const { result } = await tab.send('Runtime.callFunctionOn', { functionDeclaration: 'function (ids) { return ids.map(id => ab.el(id).closest("[data-row]").dataset.row) }', arguments: [{ value: controls.map(c => c.id) }], executionContextId: world.contextId, returnByValue: true })
      const rowOf = new Map(controls.map((c, i) => [c.key, rows.find(r => r.id === result.value[i])])), textOf = r => says(r).join(' | ')
      const number = c => { const n = handles.number(c, view, tab), row = rowOf.get(c.key); if (row) told.set(n, { row, text: textOf(row), name: c.name, twins: rows.filter(r => textOf(r) === textOf(row)).length }); return n }
      handles.adopt(view, tab)

      for (const [n, was] of told) {
        const c = handles.at(n, view), row = c && rowOf.get(c.key), fault = (all, what) => all.push(`${where}, round ${round}: @${n} ${was.name} of "${was.text}" ${what}\n  ${history.join(', ')}\n  ${view.lines.map(l => l.text.replace(/[\uE000-\uE004]/g, '')).join('\n  ')}`)
        const same = rows.filter(r => textOf(r) === was.text), there = rows.includes(was.row) && textOf(was.row) === was.text && (was.name !== 'Pin' || was.row.tools)
        if (c) {
          if (c.name !== was.name || (row !== was.row && textOf(row) !== was.text)) fault(wrong, `means "${textOf(row)}" now`)
          else sum.kept++
        } else if (there && same.length === 1 && was.twins === 1) fault(needless, 'was refused, and it is still there')
        else sum[there ? 'refused' : 'gone']++
      }

      // The agent looks at the whole page, or is told what is new, or knows nothing of it.
      const tell = round ? pick(['all', 'news', 'news', 'nothing']) : 'all', now = snapshot(view)
      if (tell === 'all') controls.forEach(number)
      if (tell === 'news') changes(compare(known, now), known, now, view, number, Infinity)
      if (tell !== 'nothing') { handles.told(view, tab); known = now }
      history.push(tell)

      const what = pick(['in', 'in', 'out', 'out', 'mix', 'state', 'pin', 'none']), way = pick(['place', 'place', 'anew', 'own']), at = under(rows.length)
      if (what === 'in') rows.splice(under(rows.length + 1), 0, fresh())
      if (what === 'out' && rows.length > 1) rows.splice(at, 1)
      if (what === 'mix') rows.push(...rows.splice(0, at))
      if (what === 'state') rows[at].state = pick(STATES)
      if (pin && (what === 'pin' || !rows.some(r => r.tools))) { rows.forEach(r => { r.tools = false }); rows[under(rows.length)].tools = true }
      history.push(`${what} ${way}`)
      await draw(way)
    }
  }

  try {
    const seeds = Array.from({ length: LISTS }, (_, i) => FROM + i)
    await Promise.all([1, 2, 3, 4].map(async n => {
      const tab = await browser.open('agent ' + n)
      while (seeds.length) await check(tab, seeds.shift())
    }))
  } finally {
    await browser.close()
    site.close()
    rmSync(HOME, { recursive: true, force: true, maxRetries: 5 })
  }
  t.diagnostic(`${sum.kept} numbers used, ${sum.gone} whose row had gone or changed, ${sum.refused} among twins, ${needless.length} refused for nothing`)
  const show = all => all.slice(0, +process.env.SHOW || 12).join('\n')
  assert.equal(wrong.length, 0, `${wrong.length} faults\n${show(wrong)}`)
  assert.ok(needless.length * 1000 <= sum.kept, `${needless.length} faults, refused for nothing\n${show(needless)}`)
})
