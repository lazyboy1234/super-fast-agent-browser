// Turns a saved terminal session into an animated SVG.
//   node docs/make-demo.mjs [docs/demo.txt] [docs/demo.svg]
// In the text file a line that starts with "$ " is typed, and so is a heredoc after it. The rest is output.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = name => fileURLToPath(new URL(name, import.meta.url))
const [from = here('demo.txt'), to = here('demo.svg')] = process.argv.slice(2)

const COLUMNS = 64, CHAR = 12, LINE = 29, PAD = 26
const KEY = 0.022, THINK = 0.7, NEXT = 0.16, HOLD = 6
const INK = '#f0f3f6', SOFT = '#9aa4af', YELLOW = '#ffd60a', BACK = '#14171a', EDGE = '#30363d'

const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function wrap(text) {
  const rows = []
  text = text.replace(/(\(\d+) (\w+\))$/, '$1\u00a0$2') // a size stays on one line
  while (text.length > COLUMNS) {
    const space = text.lastIndexOf(' ', COLUMNS)
    const at = space > COLUMNS / 2 ? space : COLUMNS
    rows.push(text.slice(0, at))
    text = '    ' + text.slice(at).trimStart()
  }
  return [...rows, text]
}

function parse(source) {
  const rows = []
  let end = null
  for (const line of source.trimEnd().split('\n')) {
    const command = line.startsWith('$ ')
    const typed = command || end !== null
    if (command) end = line.match(/<<-?\s*'?(\w+)'?/)?.[1] ?? null
    else if (line === end) end = null
    for (const text of wrap(line)) rows.push({ text, typed })
  }
  return rows
}

function paint({ text, typed }) {
  if (typed && text.startsWith('$ ')) return `<tspan fill="${YELLOW}">$</tspan>${escape(text.slice(1))}`
  return escape(text).replace(/@\d+/g, handle => `<tspan fill="${YELLOW}">${handle}</tspan>`)
}

const rows = parse(readFileSync(from, 'utf8'))
let clock = 0.6
for (const [i, row] of rows.entries()) {
  if (!row.typed) clock += rows[i - 1]?.typed ? THINK : NEXT
  row.start = clock
  if (row.typed) clock += row.text.length * KEY + 0.12
  row.end = clock
}
const total = clock + HOLD
const at = seconds => `${(seconds / total * 100).toFixed(2)}%`

const width = COLUMNS * CHAR + PAD * 2
const height = rows.length * LINE + PAD * 2 - 6
const css = [], body = []

rows.forEach((row, i) => {
  if (!row.text) return
  const y = PAD + 18 + i * LINE, long = row.text.length * CHAR
  css.push(`@keyframes r${i}{0%,${at(row.start)}{opacity:0}${at(row.start + 0.01)},to{opacity:1}}`)
  body.push(`<text class="show" style="animation-name:r${i}" x="${PAD}" y="${y}" textLength="${long}" fill="${row.typed ? INK : SOFT}">${paint(row)}</text>`)
  if (!row.typed) return
  const steps = `animation-timing-function:steps(${row.text.length})`
  css.push(`@keyframes c${i}{0%{transform:none}${at(row.start)}{transform:none;${steps}}${at(row.end)},to{transform:scaleX(0)}}`)
  body.push(`<rect class="cover" style="animation-name:c${i};transform-origin:${PAD + long}px 0" x="${PAD}" y="${y - 20}" width="${long}" height="${LINE - 2}"/>`)
})

writeFileSync(to, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="t">
<title id="t">A terminal session: ${escape(rows.filter(r => r.typed).map(r => r.text).join('; '))}</title>
<style>
text{font:20px ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;white-space:pre}
.show,.cover{animation:${total.toFixed(2)}s linear infinite}
.cover{fill:${BACK};transform:scaleX(0)}
${css.join('\n')}
@media (prefers-reduced-motion:reduce){.show,.cover{animation:none}}
</style>
<rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="9.5" fill="${BACK}" stroke="${EDGE}"/>
${body.join('\n')}
</svg>
`)
console.log(`${to}: ${rows.length} lines, ${total.toFixed(1)} s`)
