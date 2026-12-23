// A test site, the real command with a home folder of its own, and short words for both.
import assert from 'node:assert/strict'
import { after } from 'node:test'
import { command } from './command.js'
import { startSite } from './site.js'

export const site = await startSite(), it = command()
after(async () => { await it.end(); site.close() })

export const has = (out, ...parts) => { for (const part of parts) assert.ok(part instanceof RegExp ? part.test(out) : out.includes(part), `no ${part} in:\n${out}`) }
export const hasNot = (out, ...parts) => { for (const part of parts) assert.ok(part instanceof RegExp ? !part.test(out) : !out.includes(part), `${part} in:\n${out}`) }

export const ends = async (code, steps, options) => { const got = await it.run(steps, options); assert.equal(got.code, code, got.out); return got.out }
export const works = (steps, options) => ends(0, steps, options)
export const fails = (steps, options) => ends(1, steps, options)

// Opens a page made of this, then does the steps.
export const on = (html, ...steps) => [`open ${site.page(html)}`, ...steps].join('\n')

// Buttons that tell the server when they really were pressed.
export const did = `<script>const did = what => { fetch('/save/did', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(what) }) }</script>`
export const button = name => `<button onclick="did('${name}')">${name}</button>`
export const last = name => site.saved(name).at(-1)
