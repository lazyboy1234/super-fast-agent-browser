// Draws the benchmark charts and prints the README table.
//   node docs/make-charts.mjs [bench/results/summary.json] [output folder]
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = name => fileURLToPath(new URL(name, import.meta.url))
const [from = here('../bench/results/summary.json'), folder = here('.')] = process.argv.slice(2)
const { date, model, arms } = JSON.parse(readFileSync(from, 'utf8'))

const OURS = 'super-fast-agent-browser'
const THEMES = {
  light: { ink: '#14171a', soft: '#59636e', grey: '#adb5bd', edge: '#14171a' },
  dark: { ink: '#f0f3f6', soft: '#9198a1', grey: '#59626d', edge: 'none' },
}
const YELLOW = '#ffd60a'
const CHARTS = [
  { file: 'chart-tokens', key: 'tokens_median', title: 'Tokens to finish a task', show: tokens },
  { file: 'chart-seconds', key: 'seconds_median', title: 'Seconds to finish a task', show: seconds },
]
const WIDTH = 560, ROW = 74, TOP = 92, BAR = 26, ROOM = 90

function tokens(n) {
  return n < 1000 ? String(Math.round(n)) : n < 99950 ? `${(n / 1000).toFixed(1)}k` : n < 999500 ? `${Math.round(n / 1000)}k` : `${(n / 1e6).toFixed(2)}M`
}
function seconds(n) { return `${n < 10 ? n.toFixed(1) : Math.round(n)} s` }

const escape = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function draw({ key, title, show }, theme) {
  const rows = arms.filter(a => Number.isFinite(a[key])).sort((a, b) => a[key] - b[key])
  const most = Math.max(...rows.map(a => a[key]))
  const height = TOP + rows.length * ROW + 16
  const bars = rows.map((arm, i) => {
    const ours = arm.name === OURS
    const y = TOP + i * ROW, w = Math.max(6, arm[key] / most * (WIDTH - ROOM)), end = Math.min(4, w)
    const paint = ours ? `fill="${YELLOW}" stroke="${theme.edge}" stroke-width="1.5"` : `fill="${theme.grey}"`
    return `<text x="0" y="${y}" font-size="21" fill="${theme.ink}"${ours ? ' font-weight="700"' : ''}>${escape(arm.name)}<tspan dx="8" font-size="17" font-weight="400" fill="${theme.soft}">${escape(arm.version ?? '')}</tspan></text>
<text x="${WIDTH - 1}" y="${y}" font-size="18" text-anchor="end" fill="${theme.soft}">solved ${arm.solved} of ${arm.runs}</text>
<path d="M1 ${y + 11}h${(w - end).toFixed(1)}q${end} 0 ${end} ${end}v${BAR - 2 * end}q0 ${end} -${end} ${end}h-${(w - end).toFixed(1)}z" ${paint}/>
<text x="${(w + 12).toFixed(1)}" y="${y + 31}" font-size="21" font-weight="${ours ? 700 : 500}" fill="${theme.ink}">${show(arm[key])}</text>`
  })
  const label = `${title}, median, lower is better. ${rows.map(a => `${a.name} ${show(a[key])}, solved ${a.solved} of ${a.runs}`).join('; ')}.`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}" role="img" aria-labelledby="t" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif">
<title id="t">${escape(label)}</title>
<text x="0" y="28" font-size="26" font-weight="700" fill="${theme.ink}">${title}</text>
<text x="0" y="54" font-size="18" fill="${theme.soft}">Median. Shorter is better.</text>
${bars.join('\n')}
<text x="0" y="${height - 10}" font-size="17" fill="${theme.soft}">${escape(model)}, measured ${escape(date)}</text>
</svg>
`
}

function table() {
  const rows = [...arms].sort((a, b) => b.solved / b.runs - a.solved / a.runs || a.tokens_median - b.tokens_median)
  const cell = (value, show) => Number.isFinite(value) ? show(value) : 'not measured'
  return ['| Tool | Solved | Tokens, median | Tokens, mean | Seconds, median | Tokens to load |', '|---|--:|--:|--:|--:|--:|',
    ...rows.map(a => {
      const name = `${a.name} ${a.version ?? ''}`.trim()
      return `| ${a.name === OURS ? `**${name}**` : name} | ${a.solved}/${a.runs} | ${cell(a.tokens_median, tokens)} | ${cell(a.tokens_mean, tokens)} | ${cell(a.seconds_median, seconds)} | ${cell(a.load_tokens, tokens)} |`
    })].join('\n')
}

for (const chart of CHARTS)
  for (const [name, theme] of Object.entries(THEMES))
    writeFileSync(join(folder, `${chart.file}-${name}.svg`), draw(chart, theme))
console.log(table())
