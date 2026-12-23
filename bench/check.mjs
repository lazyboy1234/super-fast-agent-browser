// Decides whether a run succeeded: the server must look exactly as the task asks, and like a fresh one everywhere else.
// By hand: node bench/check.mjs TASK END.json "last message of the agent", with END.json from box.mjs stop
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fresh } from './site/data.mjs'

function walk(root, path) {
  const keys = path.split('.')
  const last = keys.pop()
  const at = (node, key) => Array.isArray(node) ? node.findIndex(item => item.id === Number(key)) : key
  const parent = keys.reduce((node, key) => node?.[at(node, key)], root)
  return [parent, at(parent, last)]
}

// Lists in which the order means nothing: whoever puts the lamp in the cart before the backpack is just as right.
const ANY_ORDER = ['cart', 'lines', 'to', 'cc', 'people', 'costs', 'meals']
const sorted = value => Array.isArray(value) ? value.map(sorted) : Object(value) === value ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])])) : value
const ordered = list => list.map(item => [JSON.stringify(sorted(item)), item]).sort((a, b) => a[0] < b[0] ? -1 : 1).map(([, item]) => item)

function difference(want, got, path = '') {
  if (Object(want) !== want || Object(got) !== got) return want === got ? null : `${path}: wanted ${JSON.stringify(want)}, got ${JSON.stringify(got)}`
  if (Array.isArray(want) && want.length !== got.length) return `${path}: wanted ${want.length} entries, got ${got.length}`
  if (Array.isArray(want) && Array.isArray(got) && ANY_ORDER.includes(path.split('.').pop())) [want, got] = [ordered(want), ordered(got)]
  for (const key of new Set([...Object.keys(want), ...Object.keys(got)])) {
    const found = difference(want[key], got[key], `${path}${path && '.'}${key}`)
    if (found) return found
  }
  return null
}

const plain = text => text.replace(/[*_`"']/g, '').replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim().toLowerCase()

export const answerOf = text => (text || '').split('\n').map(line => /^\W*ANSWER\W*:\W*(.+)$/i.exec(line)?.[1]).filter(Boolean).pop() || ''

export function check({ answer, state = {}, free = [] }, got, text) {
  const want = JSON.parse(JSON.stringify(fresh()))
  for (const [path, value] of Object.entries(state)) {
    const [parent, key] = walk(want, path)
    if (value === null && Array.isArray(parent)) parent.splice(key, 1)
    else if (key === -1) parent.push(value)
    else parent[key] = value
  }
  for (const path of free) {
    const [from, key] = walk(got, path)
    const [to] = walk(want, path)
    if (to && from) to[key] = from[key]
  }
  const wrong = difference(want, got)
  if (wrong) return { ok: false, why: wrong }
  if (answer && !answer.some(one => plain(one) === plain(answerOf(text)))) return { ok: false, why: `answer: wanted ${answer[0]}, got ${answerOf(text) || 'none'}` }
  return { ok: true, why: '' }
}

if (process.argv[1]?.endsWith('check.mjs')) {
  const [id, end, text] = process.argv.slice(2)
  const task = JSON.parse(readFileSync(join(import.meta.dirname, 'tasks.json'))).find(task => task.id === id)
  console.log(check(task.check, JSON.parse(readFileSync(end)).state, text))
}
