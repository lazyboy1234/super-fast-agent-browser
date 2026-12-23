#!/usr/bin/env node
import module from 'node:module'

const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 4)) {
  console.log(`agent_browser needs Node.js 22.4 or newer. This is ${process.version}.`)
  process.exitCode = 1
} else {
  module.enableCompileCache?.()
  const { main } = await import('../src/cli.js')
  process.exitCode = await main(process.argv.slice(2))
}
