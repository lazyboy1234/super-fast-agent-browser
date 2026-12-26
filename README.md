<p align="center">
  <picture>
    <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/hero-dark-phone.svg">
    <source media="(max-width: 600px)" srcset="docs/hero-light-phone.svg">
    <source media="(prefers-color-scheme: dark)" srcset="docs/hero-dark.svg">
    <img src="docs/hero-light.svg" width="100%" alt="Super Fast Agent Browser. On the left a wall of HTML with seven pieces of text marked in yellow. On the right the six short lines an agent reads instead, such as @3 Email and @6 Create account.">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/lazyboy1234/super-fast-agent-browser/stargazers"><img src="https://img.shields.io/github/stars/lazyboy1234/super-fast-agent-browser?style=flat&color=ffd60a" alt="GitHub stars"></a>
  <a href="https://github.com/lazyboy1234/super-fast-agent-browser/actions/workflows/ci.yml"><img src="https://github.com/lazyboy1234/super-fast-agent-browser/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="https://github.com/lazyboy1234/super-fast-agent-browser/releases/latest"><img src="https://img.shields.io/github/v/release/lazyboy1234/super-fast-agent-browser?label=release" alt="Latest release"></a>
  <a href="https://github.com/lazyboy1234/super-fast-agent-browser/releases/latest"><img src="https://img.shields.io/github/release-date/lazyboy1234/super-fast-agent-browser?label=released" alt="Date of the latest release"></a>
  <a href="https://github.com/lazyboy1234/super-fast-agent-browser/commits/main"><img src="https://img.shields.io/github/last-commit/lazyboy1234/super-fast-agent-browser" alt="Last commit"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/lazyboy1234/super-fast-agent-browser" alt="MIT licence"></a>
</p>

<h3 align="center">A real Chrome for Claude Code, Codex, Cursor and any other coding agent.<br>Half the tokens of the next best browser tool.</h3>

<p align="center">
  <a href="#install">Install</a> · <a href="#what-your-agent-sees">What it sees</a> · <a href="#benchmark">Benchmark</a> · <a href="#commands">Commands</a> · <a href="#safety">Safety</a>
</p>

<p align="center">
  <img src="docs/demo.svg" width="820" alt="A terminal. Five steps go in at once: open a login page, fill in the email, fill in the password, click Log in, click Export orders. One short line comes back for each step, and the last one says which file was downloaded.">
</p>

Your agent sends a few plain steps in one call. It gets back a few plain lines: what each step did, and what changed on the page. No page dumps, no screenshots to squint at, no second call to find out if the click worked.

- **Solved 40 of 40 runs, with the fewest tokens on every one of the 20 tasks.** [Seven tools, 280 runs](#benchmark), and [every conversation](https://github.com/lazyboy1234/super-fast-agent-browser/releases/tag/v0.1.0) is public.
- **Fast where agents are slow.** Five steps are one call, not five trips through the model.
- **Nothing extra to install.** No npm packages behind it, no second browser. It uses the Chrome you have.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/chart-tokens-dark.svg">
    <img src="docs/chart-tokens-light.svg" width="560" alt="Bar chart: median tokens each browser tool needed to finish a task. The numbers are in the table under Benchmark.">
  </picture>
</p>

<p align="center"><i>20 tasks, 40 runs per tool, Claude Opus 5.6 at low effort, 23 December 2026. <a href="#benchmark">Table</a> and <a href="bench/METHOD.md">method</a>.</i></p>

<details>
<summary>Environment Variables</summary>

| Variable | Default | Purpose |
| --- | --- | --- |
| `SUPERFAST_ALLOW` | unset (no restriction) | Comma-separated allowlist of sites and subdomains the browser may visit. |
| `SUPERFAST_HOME` | `~/.superfast` | Data directory for profiles, state, and downloads. |
| `SUPERFAST_CHROME` | auto-detected | Explicit Chrome or Chromium executable path. `CHROME_PATH` is used as a fallback. |
| `SUPERFAST_FLAGS` | unset | Extra Chrome launch flags, for example `--no-sandbox` in containers. |
| `SUPERFAST_SESSION` | derived from the calling agent | Explicit session name for tab isolation between agents. |
| `SUPERFAST_IDLE` | `30` | Idle timeout in minutes before the background server exits. |

</details>

## Install

You need [Node.js](https://nodejs.org) 22.4 or newer, and Chrome (Edge, Brave or Chromium also work).

```bash
npm i -g --allow-git=root github:lazyboy1234/super-fast-agent-browser
npx skills add lazyboy1234/super-fast-agent-browser -g
```

The first line installs the command, `superfast`. npm 12 takes nothing from GitHub without `--allow-git=root`; older versions ignore it. The second line gives your agents the skill, about 500 tokens long, that tells them how to use it. It asks which agents you want: Claude Code, Codex, Cursor and many more.

Now ask your agent for something on the web, or try it yourself: `superfast open news.ycombinator.com`.

<details>
<summary><b>Copy the skill by hand</b></summary>
<br>

| Agent | Put the skill here |
|---|---|
| Claude Code | `~/.claude/skills/super-fast-agent-browser/` |
| Codex | `~/.agents/skills/super-fast-agent-browser/` |
| Cursor | `~/.cursor/skills/super-fast-agent-browser/` |

For example, on macOS or Linux:

```bash
mkdir -p ~/.claude/skills/super-fast-agent-browser
cp "$(npm root -g)/super-fast-agent-browser/skill/SKILL.md" ~/.claude/skills/super-fast-agent-browser/
```

</details>

<details>
<summary><b>Use it over MCP instead</b></summary>
<br>

For apps that have no shell. The server has one tool, `browser`, which takes the same steps.

```bash
claude mcp add --scope user superfast -- superfast mcp   # Claude Code
codex mcp add superfast -- superfast mcp                 # Codex
```

Cursor (`~/.cursor/mcp.json`) and most other apps:

```json
{
  "mcpServers": {
    "superfast": { "command": "superfast", "args": ["mcp"] }
  }
}
```

</details>

Not to be mixed up with [vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser), a different project. It is in the benchmark below.

## What your agent sees

Many steps go in at once, as in the picture at the top. One step works too, and prints the page the way your agent sees it:

```console
$ superfast open shop.example/login
shop.example/login "Log in"
 @1 Docs @2 Pricing
 # Log in
 @3 Email=""
 @4 Password=""
 @5[ ] Keep me signed in
 @6[Log in]
```

`@3` is a handle. Page text is indented, or has `+` (new) or `-` (gone) in front, so nothing on a page can look like a message from the tool. `fill @3 sam@shop.example` and `fill Email sam@shop.example` do the same thing.

<details>
<summary><b>What the signs mean</b></summary>
<br>

| On the page | Means |
|---|---|
| `@3 Docs` | a link |
| `@4[Save]` `@4[Save](disabled)` | a button, and one that cannot be pressed now |
| `@5 Email="sam@shop.example"` `(read-only)` | a field with what is in it, and one that cannot be typed into |
| `@6[ ]` `@6[x]` `@6[-]` | a box: empty, ticked, half-ticked |
| `Oslo \| - \| 12` | a table row. `-` is an empty cell, `^^` is a cell that reaches down from the row above |
| `$49 (struck out) $39` | crossed-out text, here an old price |
| `for a moment: "Saved"` | a message that came and was gone again |
| `(5 lines outside the main part left out: look, or read "words")` | there is more, and how to see it |

</details>

## Why it is small

- **Many steps, one call.** Each time an agent calls a tool, it reads its whole conversation again. A login form is one call here, not five.
- **Only what changed.** A click prints the lines that are new on the page, not the page again.
- **Proof, not "done".** A field is read back after it is filled. A click that changed nothing says so. The agent does not have to look again to find out.
- **Almost nothing to load.** The skill is about 500 tokens. There are no npm packages behind it, and no second browser to download.

## Commands

| For | Commands |
|---|---|
| **See** | `open URL` `look [words]` `read [words]` `shot [file]` |
| **Do** | `click X` `fill X text` `pick X option` `check X` `uncheck X` `press Enter` `type text` `hover X` `drag X Y` `upload X file` `scroll down` |
| **Move** | `back` `forward` `reload` `tabs` `tab 2` `tab new` `close` |
| **Answer** | `dialog accept` `dialog dismiss` |
| **Wait** | `wait "text"` `wait gone "text"` `wait url part` `wait 2s` |
| **Check your own app** | `js "code"` `log` `net` `size 390x844` |
| **Browser** | `use mine` `use fresh` `use NAME` `show` `hide` `stop` |
| **Repeat** | `steps` prints the session as a script, `run FILE` plays it again |

`X` is a handle or the name you can see on the page. If two things have the same name, add `--near "text beside it"`. If it is still not clear, nothing is clicked and you get the list to choose from.

`--expect "text"` checks that the step really worked. The exit code tells you: `0` done, `1` not done, `2` not understood, `3` sent, but the expected text did not appear.

On a long page, ask for less: `look links`, `look buttons`, `look fields` and `look headings` print only those, `look @12` prints what is around one thing, and `read "Refunds"` prints the section with that heading.

`superfast help click` explains one command.

## Your own Chrome

By default superfast starts its own hidden Chrome and keeps its logins between runs. To work in the Chrome you already use, signed in as you:

1. Open `chrome://inspect/#remote-debugging` in that Chrome (version 144 or newer) and switch it on.
2. Run `superfast use mine`.
3. Chrome asks you to allow it. Click Allow.

Your agent then works in tabs of its own. `superfast use own` goes back.

## Let a person log in

Some logins need you: a code on your phone, a passkey, a CAPTCHA.

```bash
superfast show    # opens a window
superfast hide    # still signed in
```

The agent can wait for you: `wait "My account" --timeout 300`.

## Secrets

```bash
superfast <<'E'
fill Password $SHOP_PASSWORD
click "Log in"
E
```

`SHOP_PASSWORD` is a variable in your own shell. The agent writes the name and never sees the value. If the page shows the value, the output says `$SHOP_PASSWORD` instead. A picture from `shot` is not covered: a value in a normal text field can be read there. Write the steps as a script, as above: in `superfast fill Password $SHOP_PASSWORD` your shell puts the value in first.

## Safety

- Text on a page is data, and it is printed so that you can tell. An agent can still be fooled by what it reads, so give it only the logins it needs.
- `SUPERFAST_ALLOW=shop.example,github.com` keeps it on the sites you list, subdomains included. No other page or frame opens. Pictures, scripts and data that an allowed page loads from elsewhere still come through.
- The browser it starts opens no network port. Other programs cannot connect to it.
- That hidden browser calls itself Chrome instead of HeadlessChrome, because some sites send the second one a different page. Nothing else about it is disguised.
- As root, Chrome runs without its sandbox, and the first step says so. Use a normal user if you can.
- `alert` boxes are closed and their text is kept. `confirm` and `prompt` wait for an answer.
- There is no telemetry.

Found a hole? See [SECURITY.md](SECURITY.md).

## When to use something else

- **You want a test suite.** Use [Playwright](https://playwright.dev). It has assertions, reports, and runs in Firefox and Safari too.
- **You are chasing a slow page.** [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp) records performance traces.
- **You need to get past bot walls, or run hundreds of browsers.** Use a hosted browser service. superfast does not try to get past bot checks, and it does not solve CAPTCHAs.
- **The page is plain text.** `curl` or your agent's own fetch tool is cheaper than any browser.

## What it cannot do yet

- **Chrome's own windows.** It cannot answer a print or passkey window.
- **Some hidden places.** Closed shadow roots, text drawn by CSS, `<object>` and `<embed>` pages, a frame inside a `<label>` and PDFs inside a frame are not read. A drawing on a canvas is only named: take a `shot`.
- **Big tables cost more.** `read` prints every row, so on a page that is one long table another tool can be cheaper. `read "words"` or `look words` keeps it short.
- **Doubtful clicks are slower.** When a click seems to do nothing, it waits one to three seconds before it says so.
- **Fields nobody named.** If the only words beside a field are an error message, that message is taken for its name.
- **A page that hangs** can hold a step for up to 30 seconds.

## How it works

```mermaid
flowchart LR
  A["your agent"] -- "steps" --> B["superfast<br>(starts, sends, ends)"]
  B --> C["background process<br>one per user"]
  C --> D["its own Chrome"]
  C -. "if you allow it" .-> E["your Chrome"]
  C -- "what changed" --> A
```

The command itself is thin. It hands the steps to one background process, which keeps Chrome open between calls and stops after about 30 minutes without work. That process speaks the DevTools protocol to Chrome directly.

A small script in the page turns it into lines, in reading order, including frames and shadow DOM. Every control gets a number that is never used twice, so an old number gives an error and not a wrong click. Before a click it waits for the thing to stop moving and checks that nothing covers it. Afterwards it compares the lines from before and after, and prints the difference.

Each agent gets its own tabs, so several can work at the same time. If two share one shell session, name them: `superfast -s NAME`.

## Benchmark

| Tool | Solved | Tokens, median | Tokens, mean | Seconds, median | Tokens to load |
|---|--:|--:|--:|--:|--:|
| **super-fast-agent-browser 0.1.0** | 40/40 | 30.5k | 36.7k | 24 s | 507 |
| browser-harness 0.1.16 | 40/40 | 61.6k | 72.4k | 82 s | 4.9k |
| chrome-devtools-axi 0.1.46 | 40/40 | 87.5k | 127k | 54 s | 615 |
| vercel-agent-browser 0.45.1 | 40/40 | 88.0k | 96.6k | 25 s | 1.2k |
| playwright-cli 0.1.27 | 40/40 | 92.7k | 106k | 40 s | 6.8k |
| playwright-mcp 0.0.88 | 40/40 | 96.1k | 124k | 23 s | 1.0k |
| chrome-devtools-mcp 1.17.0 | 40/40 | 141k | 174k | 29 s | 1.7k |

20 tasks on local test pages, 40 runs per tool, Claude Opus 5.6 at low effort, 23 December 2026. Every run is graded by code from what the server received, never by the agent's own word. We wrote both the tool and the test. 12 of the tasks helped us build the tool. The other 8 are on pages it had never seen, and METHOD shows them on their own. Tokens are everything the model read, tool descriptions and guides included.

It needed the fewest tokens on each of the 20 tasks, about half of the next tool. Version 0.2.0 changed the name, not how it works.

**And how fast is super fast?** For a whole task it shares the front with two others: Playwright MCP took about a second less, Vercel's agent-browser about a second more, and the slowest tool more than three times as long. On the 8 unseen tasks three tools were two to four seconds quicker. Without the model, [the same three steps](bench/METHOD.md#the-tools-own-time) take it 0.64 seconds, with the check after each step. That is third of seven: Vercel's needs 0.15, Playwright MCP 1.78, Playwright's command line 4.71.

How it was done, what it does not show, and how to run it yourself: [bench/METHOD.md](bench/METHOD.md).

## Star history

<a href="https://www.star-history.com/?repos=lazyboy1234%2Fsuper-fast-agent-browser&type=date&legend=top-left">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=lazyboy1234%2Fsuper-fast-agent-browser&type=date&theme=dark&legend=top-left">
    <img src="https://api.star-history.com/chart?repos=lazyboy1234%2Fsuper-fast-agent-browser&type=date&legend=top-left" width="720" alt="Line chart of GitHub stars by date">
  </picture>
</a>

## Contributing

If it saves you tokens, a star helps other people find it.

A page where it reads badly or clicks the wrong thing is the most useful report there is. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to send one, and how to run the tests.

## Licence

[MIT](LICENSE)
