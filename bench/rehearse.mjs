// A free trial of the whole setup: a pretend model that puts a green backpack in the cart with every tool.
import { createServer } from 'node:http'

const PAGE = 'URL/shop/p/lomvi-28'
const sh = command => ['Bash', { command }]
const pw = (name, input) => [`mcp__playwright__browser_${name}`, input]
const dt = (name, input) => [`mcp__chrome-devtools__${name}`, { pageId: 1, ...input }]

const STEPS = {
  'super-fast-agent-browser': [sh(`superfast <<'E'\nopen ${PAGE}\ncheck Green\nclick "Add to cart"\nE`)],
  'vercel-agent-browser': [sh(`agent-browser open ${PAGE}`), sh('agent-browser snapshot -i'), sh('agent-browser find label Green check; agent-browser find role button click --name "Add to cart"')],
  'playwright-cli': [sh(`playwright-cli open ${PAGE}`), sh(`playwright-cli click "getByLabel('Green')"; playwright-cli click "getByRole('button', { name: 'Add to cart' })"`)],
  'playwright-mcp': [pw('navigate', { url: PAGE }), sh('grep -h Add .playwright-mcp/*.yml'), pw('click', { element: 'Green', target: 'input[value=Green]' }), pw('click', { element: 'Add to cart', target: '#buy button' })],
  'chrome-devtools-mcp': [dt('navigate_page', { type: 'url', url: PAGE }), dt('take_snapshot', {}), dt('click', { uid: '1_39' }), dt('click', { uid: '1_43' })],
  'browser-harness': [sh(`browser-harness <<'PY'
new_tab("${PAGE}")
wait_for_load()
for css in ["input[value=Green]", "#buy button"]:
    click_at_xy(*js("(() => { const r = document.querySelector('%s').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()" % css))
wait(0.5)
print(js("document.querySelector('#said').textContent"))
PY`)],
  'chrome-devtools-axi': [sh(`chrome-devtools-axi open ${PAGE}`), sh('chrome-devtools-axi click @g1:1_39; chrome-devtools-axi click @g2:1_43')],
}

export async function rehearsal() {
  const server = createServer(async (req, res) => {
    let text = ''
    for await (const part of req) text += part
    if (!/\/v1\/messages(\?|$)/.test(req.url)) return res.writeHead(404, { 'content-type': 'application/json' }).end('{"type":"error","error":{"type":"not_found_error","message":"rehearsal"}}')
    const { system, messages } = JSON.parse(text)
    const about = JSON.stringify([system, messages])
    const arm = /PRACTICE (\S+?)[\\"\s]/.exec(about)[1]
    const url = /Start at (http:\/\/[\d.:]+)/.exec(about)[1]
    const at = messages.filter(m => m.role === 'assistant').length
    const step = STEPS[arm][at]
    const block = step
      ? [{ type: 'tool_use', id: `toolu_${at}`, name: step[0], input: {} }, { type: 'input_json_delta', partial_json: JSON.stringify(step[1]).replaceAll('URL/', `${url}/`) }]
      : [{ type: 'text', text: '' }, { type: 'text_delta', text: 'ANSWER: done' }]
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    for (const [type, data] of [
      ['message_start', { message: { id: `msg_${at}`, type: 'message', role: 'assistant', model: 'rehearsal', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 1 } } }],
      ['content_block_start', { index: 0, content_block: block[0] }], ['content_block_delta', { index: 0, delta: block[1] }], ['content_block_stop', { index: 0 }],
      ['message_delta', { delta: { stop_reason: step ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } }], ['message_stop', {}],
    ]) res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
    res.end()
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  const line = { id: 'lomvi-28', colour: 'Green', size: '', price: 112.95, quantity: 1 }
  return {
    url: `http://127.0.0.1:${server.address().port}`, stop: () => server.close(),
    task: { id: 'rehearsal', kind: 'rehearsal', start: '/shop', task: 'PRACTICE', check: { state: { cart: [line] } } },
  }
}
