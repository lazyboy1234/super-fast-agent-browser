// Asks the installed MCP servers for their live tool definitions. Run it on the browser side.
//   node bench/definitions.mjs FOLDER          sizes
//   node bench/definitions.mjs FOLDER --full   the definitions as JSON
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { resolve } from 'node:path'
import { ARMS } from './arms.mjs'

const rivals = resolve(process.argv[2], 'rivals')

async function definitions(arm) {
  const [command, ...args] = arm.mcp.replaceAll('RIVALS', rivals).replaceAll('RUN/bin/chrome', '/bin/false').split(' ')
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, ...arm.env } })
  const send = message => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
  send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'bench', version: '1' } } })
  let instructions = ''
  for await (const line of createInterface(child.stdout)) {
    const { id, result } = JSON.parse(line)
    if (id === 1) {
      instructions = result.instructions || ''
      send({ method: 'notifications/initialized' })
      send({ id: 2, method: 'tools/list' })
    }
    if (id === 2) {
      child.stdin.end()
      child.kill()
      return { instructions, tools: result.tools }
    }
  }
}

for (const [name, arm] of Object.entries(ARMS).filter(([, arm]) => arm.mcp)) {
  const { instructions, tools } = await definitions(arm)
  const seen = tools.map(tool => ({ name: tool.name, description: tool.description, input_schema: tool.inputSchema }))
  const size = what => JSON.stringify(what).length
  if (process.argv[3] === '--full') console.log(JSON.stringify({ name, version: arm.version, instructions, tools }, null, 1))
  else console.log(`${name} ${arm.version}: ${tools.length} tools, ${size(tools)} characters, ${size(seen)} without what a model never gets, ${instructions.length} characters of server instructions`)
}
