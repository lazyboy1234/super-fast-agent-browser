// The tools under test, pinned. REPO, RIVALS, RUN and TMP are folders that box.mjs fills in.
//   skill   the instructions the tool ships, given to the agent word for word
//   command what the agent types, and path, the folder it is in (or file, the script it starts)
//   env     environment of the tool: which Chrome, a home of its own, telemetry off
//   server  name of the MCP server, and mcp, its command line
//   shell   MCP arms only: also give the shell, because the tool's replies point to files
//   chrome  the tool wants a running Chrome, so start one for it
const npm = 'RIVALS/node_modules'
const python = 'RIVALS/uv/browser-harness/lib/python3.12/site-packages/browser_harness'

export const ARMS = {
  'agent_browser': {
    version: 'this repo',
    command: 'agent_browser',
    file: 'REPO/bin/agent_browser.js',
    skill: 'REPO/skill',
    env: { AGENT_BROWSER_HOME: 'RUN/home/.agent_browser', AGENT_BROWSER_CHROME: 'RUN/bin/chrome' },
    stop: 'agent_browser stop',
  },
  'vercel-agent-browser': {
    version: '0.45.1',
    command: 'agent-browser',
    path: `${npm}/.bin`,
    skill: `${npm}/agent-browser/skills/agent-browser`,
    env: { AGENT_BROWSER_EXECUTABLE_PATH: 'RUN/bin/chrome', AGENT_BROWSER_SOCKET_DIR: 'TMP', AGENT_BROWSER_NO_VERSION_CHECK: '1' },
    stop: 'agent-browser close --all',
  },
  'playwright-cli': {
    version: '0.1.27',
    command: 'playwright-cli',
    path: `${npm}/.bin`,
    skill: `${npm}/@playwright/cli/skills/playwright-cli`,
    env: { PLAYWRIGHT_MCP_EXECUTABLE_PATH: 'RUN/bin/chrome', PLAYWRIGHT_MCP_VIEWPORT_SIZE: '1280x720', NO_UPDATE_NOTIFIER: '1' },
    stop: 'playwright-cli close-all',
  },
  'playwright-mcp': {
    version: '0.0.88',
    server: 'playwright',
    mcp: `${npm}/.bin/playwright-mcp --headless --isolated --browser chrome --viewport-size 1280x720 --executable-path RUN/bin/chrome`,
    shell: true,
    env: { PLAYWRIGHT_MCP_IGNORE_ROOTS: '1' },
  },
  'chrome-devtools-mcp': {
    version: '1.17.0',
    server: 'chrome-devtools',
    skill: `${npm}/chrome-devtools-mcp/skills/chrome-devtools`,
    mcp: `${npm}/.bin/chrome-devtools-mcp --headless --isolated --viewport 1280x720 --executablePath RUN/bin/chrome --no-usage-statistics --no-performance-crux`,
    env: { CHROME_DEVTOOLS_MCP_NO_USAGE_STATISTICS: '1', CHROME_DEVTOOLS_MCP_NO_UPDATE_CHECKS: '1' },
  },
  'browser-harness': {
    version: '0.1.16',
    command: 'browser-harness',
    path: 'RIVALS/bin',
    skill: `${python}/SKILL.md`,
    chrome: true,
    env: { BU_CDP_URL: 'CDP', BU_NAME: 'bench', BH_HOME: 'RUN/home/bh', BH_TELEMETRY: '0', ANONYMIZED_TELEMETRY: 'false', BH_UPDATE_CHECK: '0' },
  },
  'chrome-devtools-axi': {
    version: '0.1.46',
    command: 'chrome-devtools-axi',
    path: `${npm}/.bin`,
    skill: `${npm}/chrome-devtools-axi/skills/chrome-devtools-axi`,
    env: {
      CHROME_DEVTOOLS_AXI_MCP_PATH: `${npm}/chrome-devtools-mcp/out/Default/gen/src/bin/chrome-devtools-mcp.js`,
      CHROME_DEVTOOLS_AXI_EXECUTABLE_PATH: 'RUN/bin/chrome', CHROME_DEVTOOLS_AXI_PORT: 'PORT',
      CHROME_DEVTOOLS_MCP_NO_USAGE_STATISTICS: '1', CHROME_DEVTOOLS_MCP_NO_UPDATE_CHECKS: '1',
    },
    stop: 'chrome-devtools-axi stop',
  },
}
