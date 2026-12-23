// Pages made at random. What can be seen on them is in the view, what can not is not, and all that the view offers works.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { randomPage } from './random.js'
import { startSite } from './site.js'

const PAGES = +process.env.PAGES || 60, FROM = +process.env.FROM || 0
const HOME = process.env.AGENT_BROWSER_HOME = mkdtempSync(join(tmpdir(), 'agent_browser-test-'))
const { launch } = await import('../src/chrome.js')
const { Browser } = await import('../src/browser.js')

test(`${PAGES} pages made at random`, async t => {
  const site = await startSite(), browser = await new Browser(await launch({ profile: 'random' }), { size: [1280, 720] }).start()
  const wrong = [], sum = { words: 0, controls: 0, covered: 0 }
  const wordsOf = view => new Set(view.lines.map(line => line.text).join('\n').match(/[wh]\d+z/g))

  async function check(tab, seed) {
    const page = randomPage(seed), bad = (what, list) => { if (list.length) wrong.push(`page ${seed}: ${what}: ${list.join(' ')}`) }
    assert.equal((await tab.goto(site.page(page.html))).error, undefined)
    const view = await tab.view(), read = await tab.view({ md: true })
    for (const [name, words] of [['look', wordsOf(view)], ['read', wordsOf(read)]]) {
      bad(`${name} does not have`, page.seen.filter(word => !words.has(word)))
      bad(`${name} has hidden words`, page.hidden.filter(word => words.has(word)))
    }
    bad('offered, but nobody sees', [...view.controls.values()].map(c => c.name).filter(name => /[hs]\d+z/.test(name) && !/w\d+z/.test(name)))
    for (const { kind, name } of page.controls) {
      const control = [...view.controls.values()].find(c => c.kind === kind && c.name.split(' ').includes(name))
      if (!control) { bad(`no ${kind} is called`, [name]); continue }
      const spot = await tab.aim(control)
      if (spot.x === undefined) {
        // On a page like this some lie under others. Then a blind click must not reach them either.
        const [left, top, width, height] = await tab.boxOf(control)
        for (const type of ['mousePressed', 'mouseReleased']) await tab.mouse(type, { x: left + width / 2, y: top + height / 2 }, { button: 'left', clickCount: 1 })
        if (!spot.covered || (await tab.js('used.at(-1)')).value === name) bad(`${kind} ${name} can not be used`, [JSON.stringify(spot)])
        else sum.covered++
        continue
      }
      if (kind === 'select') continue // its list is a window of Chrome's own
      const done = await tab.click(spot, { control }), { value } = await tab.js('used.at(-1)')
      if (done !== true || value !== name) bad(`a click on ${kind} ${name} went to`, [value, JSON.stringify(done)])
    }
    sum.words += page.seen.length
    sum.controls += page.controls.length
  }

  try {
    const seeds = Array.from({ length: PAGES }, (_, i) => FROM + i)
    await Promise.all([1, 2, 3, 4].map(async n => {
      const tab = await browser.open('agent ' + n)
      while (seeds.length) await check(tab, seeds.shift())
    }))
  } finally {
    await browser.close()
    site.close()
    rmSync(HOME, { recursive: true, force: true, maxRetries: 5 })
  }
  t.diagnostic(`${sum.words} words, ${sum.controls} controls, ${sum.covered} of them under something else`)
  assert.equal(wrong.length, 0, `${wrong.length} faults\n${wrong.slice(0, 20).join('\n')}\nSee a page with: node test/random.js NUMBER`)
})
