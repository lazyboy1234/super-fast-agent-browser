// Turns the lines of run.mjs into tables, and into the numbers for the charts if you name a second file.
// The first table is about all tasks. If there are results from both sets of tasks, each set gets one of its own as well.
//   node bench/report.mjs FILE.jsonl [bench/results/summary.json]
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const [from, to] = process.argv.slice(2)
const lines = readFileSync(from, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
// A run that broke is stored too, and done again on the next start: the last line counts.
const runs = [...new Map(lines.map(run => [[run.arm, run.version, run.task, run.repeat].join('|'), run])).values()]
const good = runs.filter(run => run.end !== 'error')
// The tool was called agent_browser when it was measured. The result files stay as they were written.
for (const run of runs) if (run.arm === 'agent_browser') run.arm = 'super-fast-agent-browser'
const label = run => `${run.arm} ${run.version}`
const names = [...new Set(good.map(label))].sort()
const tasks = [...new Set(good.map(run => run.task))]
// Results from before there was a second set do not say which one they belong to.
const setOf = run => run.set || 'first'
const sets = [...new Set(good.map(setOf))].sort()

const median = list => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
const mean = list => list.reduce((sum, n) => sum + n, 0) / list.length
const input = run => run.tokens.fresh + run.tokens.written + run.tokens.read
const whole = n => Math.round(n).toLocaleString('en')

// 95% Wilson interval of a share
function range(ok, n) {
  const z = 1.96, p = ok / n, d = 1 + z * z / n
  const mid = (p + z * z / (2 * n)) / d
  const half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
  return `${Math.round(100 * (mid - half))} to ${Math.round(100 * (mid + half))}%`
}

const table = (head, rows) => console.log([head, head.map(() => '---'), ...rows].map(row => `| ${row.join(' | ')} |`).join('\n') + '\n')

const overview = list => table(['tool', 'solved', '95% range', 'input tokens', 'output tokens', 'tool calls', 'characters printed', 'seconds', 'cost per run'], names.filter(name => list.some(run => label(run) === name)).map(name => {
  const own = list.filter(run => label(run) === name)
  const ok = own.filter(run => run.ok).length
  const mid = of => whole(median(own.map(of)))
  return [name, `${ok} of ${own.length}`, range(ok, own.length), mid(input), mid(r => r.tokens.output), mid(r => r.calls), mid(r => r.characters), median(own.map(r => r.seconds)).toFixed(1), `$${mean(own.map(r => r.cost).filter(Boolean)).toFixed(3)}`]
}))
overview(good)
console.log('Medians over all runs, failed ones included. Cost is the mean at list prices.\n')
if (sets.length > 1) for (const set of sets) {
  const own = good.filter(run => setOf(run) === set)
  console.log(`Only the ${set} set, ${new Set(own.map(run => run.task)).size} tasks:\n`)
  overview(own)
}

table(['task', ...names], tasks.map(task => [task, ...names.map(name => {
  const own = good.filter(run => label(run) === name && run.task === task)
  return own.length ? `${own.filter(run => run.ok).length}/${own.length}, ${whole(median(own.map(input)))}` : 'not run'
})]))
console.log('Solved, and median input tokens.\n')

const odd = {
  'broken, to be repeated': runs.filter(run => run.end === 'error'),
  'stopped by the step or time limit': good.filter(run => run.end !== 'done'),
  'looked for the checker': good.filter(run => run.looked),
  'reached the site without the browser': good.filter(run => run.outside),
  'page not 1280x720': good.filter(run => run.window !== '1280x720'),
}
for (const [what, list] of Object.entries(odd)) if (list.length) console.log(`${what}: ${list.map(run => `${run.arm} ${run.task} ${run.repeat}`).join(', ')}`)

if (to) {
  const last = good.at(-1), sizes = join(dirname(from), 'load.json')
  const load = existsSync(sizes) ? JSON.parse(readFileSync(sizes, 'utf8')) : {}
  const arms = [...new Set(good.map(run => run.arm))].map(name => {
    const { version } = good.findLast(run => run.arm === name)
    const own = good.filter(run => run.arm === name && run.version === version)
    return {
      name, version: version.split('+')[0], solved: own.filter(run => run.ok).length, runs: own.length,
      tokens_median: median(own.map(input)), tokens_mean: Math.round(mean(own.map(input))),
      seconds_median: median(own.map(run => run.seconds)), load_tokens: load[name],
      sets: Object.fromEntries(sets.map(set => [set, own.filter(run => setOf(run) === set)]).filter(([, part]) => part.length).map(([set, part]) => [set, {
        solved: part.filter(run => run.ok).length, runs: part.length,
        tokens_median: median(part.map(input)), tokens_mean: Math.round(mean(part.map(input))), seconds_median: median(part.map(run => run.seconds)),
      }])),
    }
  })
  const model = `${last.model}, ${/effort \w+/.exec(last.settings)[0]}`
  writeFileSync(to, `${JSON.stringify({ date: last.at.slice(0, 10), model, arms }, null, 2)}\n`)
}
