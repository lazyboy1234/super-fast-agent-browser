#!/bin/sh
# Installs the pinned rivals into one folder. Usage: sh setup.sh FOLDER
set -eu
mkdir -p "$1" && cd "$1"
[ -f package.json ] || echo '{"private":true}' > package.json
export PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 CHROME_DEVTOOLS_MCP_NO_USAGE_STATISTICS=1
npm install --save-exact --no-audit --no-fund \
  agent-browser@0.45.1 \
  @playwright/cli@0.1.27 \
  @playwright/mcp@0.0.88 \
  chrome-devtools-mcp@1.17.0 \
  chrome-devtools-axi@0.1.46
UV_TOOL_DIR="$PWD/uv" UV_TOOL_BIN_DIR="$PWD/bin" uv tool install --python 3.12 browser-harness==0.1.16
