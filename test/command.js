// Runs the real command for the tests, with a home folder and a background process of its own.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BIN = fileURLToPath(new URL('../bin/agent_browser.js', import.meta.url))

export const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }

export function command() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'ab-')))
  const { CLAUDE_CODE_SESSION_ID, CODEX_THREAD_ID, AGENT_BROWSER_SESSION, AGENT_BROWSER_ALLOW, ...env } = process.env
  env.AGENT_BROWSER_HOME = home

  // start('look') or start(['fill', 'Email', 'x']) or start('open x\nlook'): several lines go in on stdin.
  const start = (steps, { env: more, bin = BIN, args = [], cwd } = {}) => {
    const typed = typeof steps === 'string'
    const child = spawn(process.execPath, [bin, ...args, ...typed ? [] : steps], { env: { ...env, ...more }, cwd })
    child.began = performance.now()
    child.text = ''
    for (const from of [child.stdout, child.stderr]) from.setEncoding('utf8').on('data', chunk => { child.text += chunk })
    child.result = new Promise(done => child.on('close', code => done({ code, out: child.text.trimEnd(), ms: performance.now() - child.began })))
    if (typed) child.stdin.end(steps)
    return child
  }
  const run = (steps, options) => start(steps, options).result
  const runFolder = join(home, 'run')
  // A process takes its file away when it ends, so a file can be gone between the list and the read.
  const pidIn = file => { try { return +readFileSync(join(runFolder, file), 'utf8') } catch { return 0 } }
  const pids = () => existsSync(runFolder) ? readdirSync(runFolder).filter(f => f.endsWith('.pid')).map(pidIn).filter(pid => pid && alive(pid)) : []
  const end = async () => {
    await run(['stop', 'all'])
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  return { home, runFolder, start, run, pids, end }
}
