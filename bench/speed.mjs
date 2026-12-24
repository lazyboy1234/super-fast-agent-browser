// How fast is the tool itself? No model here: the same three steps, sent by a script, with the browser already open.
//   node bench/speed.mjs FOLDER [--repeats 20] [--arms a,b] [--out FILE]
// Every tool gets its best case. It is told exactly what to click, so it never has to look first, unless it only takes
// ids from its own page dump. A tool with a command line gets everything in one shell call. The shop's server says
// whether the backpack really is in the cart. Needs Linux and FOLDER/rivals, see setup.sh.
import { execFile, spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { parseArgs } from 'node:util'
import { ARMS } from './arms.mjs'

const { values: o, positionals: [folder] } = parseArgs({ allowPositionals: true, options: {
  repeats: { type: 'string', default: '20' }, arms: { type: 'string', default: Object.keys(ARMS).join() }, out: { type: 'string' },
} })
const BOX = join(import.meta.dirname, 'box.mjs')
const run = (file, args, input) => new Promise((done, failed) => {
  const child = execFile(file, args, { maxBuffer: 64e6, timeout: 60000 }, (error, stdout, stderr) => error ? failed(new Error(`${error.message}\n${stdout}${stderr}`)) : done(stdout))
  child.stdin.end(input)
})
const id = (text, line) => { const found = line.exec(text); if (!found) throw new Error(`no ${line} in\n${text.slice(0, 3000)}`); return found[1] }

const FLOWS = {
  'super-fast-agent-browser': (page, { sh }) => sh(`superfast <<'E'\nopen ${page}\ncheck Green\nclick "Add to cart"\nE`),
  'vercel-agent-browser': (page, { sh }) => sh(`agent-browser open ${page} && agent-browser find label Green check && agent-browser find role button click --name "Add to cart"`),
  'playwright-cli': (page, { sh }) => sh(`playwright-cli open ${page} && playwright-cli click "getByLabel('Green')" && playwright-cli click "getByRole('button', { name: 'Add to cart' })"`),
  'playwright-mcp': async (page, { tool }) => {
    await tool('browser_navigate', { url: page })
    await tool('browser_click', { element: 'Green', target: 'input[value=Green]' })
    await tool('browser_click', { element: 'Add to cart', target: '#buy button' })
  },
  'chrome-devtools-mcp': async (page, { tool }) => {
    await tool('navigate_page', { pageId: 1, type: 'url', url: page })
    const seen = await tool('take_snapshot', { pageId: 1 })
    await tool('click', { pageId: 1, uid: id(seen, /uid=(\S+) radio " ?Green"/) })
    await tool('click', { pageId: 1, uid: id(seen, /uid=(\S+) button "Add to cart"/) })
  },
  'browser-harness': (page, { sh }) => sh(`browser-harness <<'PY'
goto_url("${page}")
wait_for_load()
for css in ["input[value=Green]", "#buy button"]:
    click_at_xy(*js("(() => { const r = document.querySelector('%s').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()" % css))
PY`),
  'chrome-devtools-axi': async (page, { sh }) => {
    const seen = await sh(`chrome-devtools-axi open ${page}`)
    const next = await sh(`chrome-devtools-axi click @${id(seen, /uid=(\S+) radio " ?Green"/)}`)
    await sh(`chrome-devtools-axi click @${id(next, /uid=(\S+) button "Add to cart"/)}`)
  },
}

function server(path) {
  const child = spawn(path, { stdio: ['pipe', 'pipe', 'ignore'] }), waiting = new Map()
  let last = 0
  createInterface(child.stdout).on('line', line => { const reply = JSON.parse(line); waiting.get(reply.id)?.(reply) })
  const say = message => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
  const ask = (method, params) => new Promise(done => { waiting.set(++last, done); say({ id: last, method, params }) })
  return {
    ready: ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'bench', version: '1' } }).then(() => say({ method: 'notifications/initialized' })),
    end: () => child.kill(),
    async tool(name, input) {
      const { result, error } = await ask('tools/call', { name, arguments: input })
      const text = (result?.content ?? []).map(c => c.text ?? '').join('\n')
      if (error || result.isError) throw new Error(`${name}: ${error?.message ?? text}`)
      return text
    },
  }
}

const middle = list => { const s = list.toSorted((a, b) => a - b), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2 }
const arms = o.arms.split(','), sides = new Map(), times = Object.fromEntries(arms.map(name => [name, []]))
try {
  for (const name of arms) {
    const side = JSON.parse(await run('node', [BOX, 'start', resolve(folder), name, `speed-${name}`]))
    sides.set(name, side)
    const mcp = ARMS[name].mcp && server(join(side.run, 'mcp'))
    await mcp?.ready
    const { key } = JSON.parse(readFileSync(join(side.run, 'run.json')))
    Object.assign(side, { mcp, how: { sh: command => run(join(side.run, 'shell'), [], command), tool: mcp?.tool },
      cart: async () => JSON.stringify((await (await fetch(`${side.url}/_state`, { headers: { 'x-key': key } })).json()).state.cart) })
  }
  // The first round starts the browser and is not counted. The order changes, so nobody always goes first.
  for (let round = 0; round <= +o.repeats; round++)
    for (const name of arms.map((_, i) => arms[(i + round) % arms.length])) {
      const side = sides.get(name), before = await side.cart(), start = performance.now()
      const said = await FLOWS[name](`${side.url}/shop/p/lomvi-28`, side.how)
      const took = performance.now() - start
      let after = before
      for (let i = 0; i < 40 && after === before; i++) { after = await side.cart(); if (after === before) await new Promise(done => setTimeout(done, 50)) }
      if (after === before || !after.includes('Green')) throw new Error(`${name}: nothing new in the cart: ${after}\n${said}`)
      if (round) times[name].push(Math.round(took))
    }
} finally {
  for (const [name, side] of sides) { side.mcp?.end(); await run('node', [BOX, 'stop', resolve(folder), `speed-${name}`]).catch(e => console.error(e.message)) }
}
const rows = arms.map(name => ({ name, version: ARMS[name].version, median: Math.round(middle(times[name])), fastest: Math.min(...times[name]), slowest: Math.max(...times[name]), times: times[name] })).sort((a, b) => a.median - b.median)
for (const r of rows) console.log(`${r.name} ${r.version}: median ${r.median} ms, ${r.fastest} to ${r.slowest}`)
if (o.out) writeFileSync(o.out, `${JSON.stringify({ at: new Date().toISOString().slice(0, 10), steps: 'open a product, choose Green, add it to the cart', repeats: +o.repeats, tools: rows }, null, 1)}\n`)
