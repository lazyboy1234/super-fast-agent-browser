# How the benchmark works

> The tool was called `agent_browser` when these runs were made. Version 0.2.0 changed its name, its command and its settings, not how it works. The result files and the conversations still say `agent_browser`.

A coding agent gets a task on a website and one browser tool. Code then looks at the server and decides whether the task was done. The question is: how often does it succeed, and how much does the agent have to read to get there?

We make one of the tools in this test, Super Fast Agent Browser, and we wrote the test. So everything is here: site, tasks, checker, runner and one line per run in [`results/opus-low.jsonl`](results/opus-low.jsonl). The whole conversation of every run is in `benchmark-conversations.tar.gz` on the [release page](https://github.com/lazyboy1234/super-fast-agent-browser/releases/tag/v0.1.0). Please check it, and see [where you could disagree](#where-you-could-disagree).

## The site

`site/` is one Node server without dependencies. It serves an outdoor shop (60 products, search, filters, cart, checkout), an issue tracker (86 issues), an account area with login and a long settings form, a docs site with a long article, a user administration (137 users, sorting, pages, delete with a confirmation), a booking form with its own date picker and dropdown inside a frame, and a billing page that shows a change at once although the server may refuse it.

Four more came later, for the second set of tasks. Each is another kind of web app, and each is built in another way, as real ones are:

- a mailbox (249 mails, folders, search, drafts) that is one page and draws everything itself from JSON,
- a shared drive (266 files and folders, details, sharing) made of web components, with parts inside parts,
- a travel expense portal (18 claims, a form in four steps) of plain old pages with tables that work without any script,
- a customer database (128 companies, people, deals, a log) that gets pieces of finished HTML from the server and puts them into the page.

Their servers take 0.1 to 0.4 seconds for an answer, as real ones do. Most fields and buttons have a name that a screen reader can say, some do not, also as on real sites.

All data is made from a fixed seed and "today" is always 16 November 2026 on the pages, so every run starts the same. The state lives on the server. Each run has a server of its own.

## The tasks

`tasks.json` has 20 tasks in plain words. No task names a tool, a button or a way to do it. They come in two sets, and `set` in the file says which one a task belongs to.

**The first set** has 12 tasks: 3 to read something, 6 to do something, 3 with a trap (two people with nearly the same name, a sold-out variant, a change that only looks saved). They were written and fixed before our own tool could run. But then we ran them again and again while we worked on the tool, and repaired what went wrong. The other tools never had that chance on these pages. So on the first set our tool plays at home.

**The second set** has 8 tasks on the four newer sites: 2 to read something, 5 to do something, 1 with a trap. A separate coding agent wrote the pages and the tasks. It was not allowed to look at our tool, its instructions, its tests or its results. It knew this folder, so it knew the first set and how each tool is started. No tool from this test was tried on the pages while they were made. To show that a person can do the tasks, a plain Playwright script did each one in a real Chrome, with mouse and keyboard only. Then another agent, under the same rules, did every task by hand before it read the checks, and repaired what was unclear, broken or one-sided.

The rule for the second set: our tool is frozen before it runs on these pages, and it is never changed because of what they show. Our tool ran on them twice, with two versions:

- `0.1.0+1f494b62`, frozen before it saw the second set for the first time. Those 40 runs were done together with the runs of the other tools, in shuffled order. They are in [`results/opus-low-before-review.jsonl`](results/opus-low-before-review.jsonl).
- `0.1.0+681b5fbc`, the code of release 0.1.0. After the first measurement, separate agents reviewed the tool on pages of their own and on public sites, and we repaired what they found. They got nothing from this benchmark, and we did not read how our tool did the second set, only its totals. Then we froze the tool again and did its 40 runs again, a few hours after the others, with the same version of the agent. These are the published numbers.

If we ever change the tool because of what this set shows, the set is home ground too, and we need a new one.

The report has the numbers for all tasks together and for each set. If the two sets disagree about our tool, believe the second.

## What counts as solved

`check.mjs` compares the server's data after the run with fresh data plus the changes the task asks for. Everything else must be untouched: the right change with one wrong extra change is a failure. The order of a list only counts where it means something: it does not matter what went into the cart first. Reading tasks need one exact answer on the last line, as `ANSWER: ...`. What the agent says about its own success does not count. Some fields that a sensible person could leave either way are ignored, they are listed as `free` in the task.

`check.test.mjs` solves every task over plain HTTP, once right and several times nearly right, and expects the right verdict each time.

A run that hits the limit of 60 model replies or 10 minutes is a failure. A run that breaks for a reason outside the tool (no connection, the model service refuses) is stored as `error`, not counted, and done again.

## The tools

| Tool | Version | How the agent uses it | Instructions it gets | Size |
|---|---|---|---|--:|
| super-fast-agent-browser | 0.1.0+681b5fbc | shell | its skill | 1,317 |
| [agent-browser](https://github.com/vercel-labs/agent-browser) (Vercel) | 0.45.1 | shell | its skill, which sends the agent to the guide built into the command | 3,306 |
| [@playwright/cli](https://github.com/microsoft/playwright-cli) | 0.1.27 | shell | its skill, with the reference files | 17,720 |
| [@playwright/mcp](https://github.com/microsoft/playwright-mcp) | 0.0.88 | MCP, plus the shell to read the files its answers point to | 25 tool definitions | 19,187 |
| [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp) | 1.17.0 | MCP, all tools | 38 tool definitions and its skill | 35,879 and 4,703 |
| [browser-harness](https://github.com/browser-use/browser-harness) | 0.1.16 | shell (Python) | its skill | 12,185 |
| [chrome-devtools-axi](https://github.com/kunchenguid/chrome-devtools-axi) | 0.1.46 | shell | its skill | 1,617 |

Sizes are characters. For the MCP servers they are what the installed server really sends, name, description and input schema only; `node bench/definitions.mjs FOLDER` prints them.

`arms.mjs` holds the exact command lines and settings. For every tool:

- **Its own instructions, word for word**, in the system prompt, as if the skill had just been loaded. Skill files are also in the work folder.
- **The same Chrome**, headless, with a page of exactly 1280x720. The site records the window size and browser version of each run. What a tool itself changes in Chrome stays as it is: ours, for example, takes the word Headless out of the browser's name.
- **A new home folder, profile and server for each run**, and nothing left afterwards.
- **Telemetry and update checks off.**
- **Default settings otherwise.** browser-harness expects a running Chrome, so one is started for it before the clock runs.

`curl` and `wget` are blocked for all. Other ways around the browser are not blocked, but the server counts requests that did not come from a browser page, and the report lists those runs.

## The agent

Claude Code runs without a person: `claude -p` with a fixed system prompt (`systemPrompt` in `run.mjs`), no user settings, no memory, no hooks, no other tools or servers, in an empty folder. Shell tools get only the shell, MCP tools only that one server (see the table for the exception).

By default, Claude Code does not send the definitions of MCP tools up front. The agent sees their names and loads the ones it wants. We keep that default because it is what people get, and it helps the MCP servers. `--definitions up-front` sends them all at once, which is how many other agents work.

The browser side can be on another Linux machine. Then each shell call goes there over one open SSH connection (about 0.03 seconds per call in a local network), the same way for every tool, and the MCP server talks through it as well. Claude credentials stay where the agent runs.

The order of all runs is shuffled with a fixed seed, so no tool gets the quiet hours. (Our 40 published runs came a few hours later, see [the tasks](#the-tasks), so their seconds compare a little less well.) At most 4 run at the same time.

## What is stored

One line of JSON per run, and the conversation as a second file. The important fields:

| Field | Meaning |
|---|---|
| `task`, `set` | which task, and which of the two sets it belongs to; results without `set` are from before there was a second one |
| `ok`, `why` | verdict of the checker, and the first difference it found |
| `tokens` | from the model service: `fresh` (input, not cached), `written` (input, stored in the cache), `read` (input, from the cache), `output` |
| `loaded` | input tokens of the first request: system prompt, instructions, tool definitions, task |
| `cost` | at list prices, as Claude Code reports it; empty if the time ran out |
| `requests`, `calls` | model replies, and tool calls in them |
| `characters`, `images` | what the tool gave back to the agent |
| `seconds` | from the start of the agent to its last message, thinking included |
| `outside`, `looked` | requests that bypassed the browser, and whether the agent searched for the checker |

"Tokens" in our tables means all input: fresh, written and read together. An agent sends the whole conversation again with every step, so long page dumps and many small steps both cost. The split matters for the bill, because cached input is cheaper, so the cost is listed too. Medians include failed runs. The success rate has a 95% range (Wilson); if two ranges overlap a lot, the test does not show which tool is better at solving tasks.

## Results

Measured on 23 December 2026 with claude-opus-5-6, effort low. Medians over all runs, failed ones included. Cost is the mean at list prices. The second line is our tool before the review, see [the tasks](#the-tasks); the README and the charts use the first line.

**The second set, 8 tasks our tool had never seen:**

| tool | solved | 95% range | input tokens | output tokens | tool calls | characters printed | seconds | cost per run |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| super-fast-agent-browser 0.1.0+681b5fbc | 16 of 16 | 81 to 100% | 55,415 | 1,003 | 8 | 9,642 | 36.0 | $0.082 |
| super-fast-agent-browser 0.1.0+1f494b62, before the review | 16 of 16 | 81 to 100% | 52,117 | 1,127 | 8 | 9,631 | 29.1 | $0.093 |
| browser-harness 0.1.16 | 16 of 16 | 81 to 100% | 100,217 | 1,885 | 6 | 20,800 | 94.0 | $0.150 |
| chrome-devtools-axi 0.1.46 | 16 of 16 | 81 to 100% | 211,112 | 1,617 | 11 | 38,785 | 81.6 | $0.245 |
| chrome-devtools-mcp 1.17.0 | 16 of 16 | 81 to 100% | 216,479 | 2,393 | 22 | 27,910 | 32.2 | $0.298 |
| playwright-cli 0.1.27 | 16 of 16 | 81 to 100% | 151,785 | 1,335 | 7 | 31,840 | 65.6 | $0.180 |
| playwright-mcp 0.0.88 | 16 of 16 | 81 to 100% | 187,641 | 2,273 | 27 | 40,097 | 33.6 | $0.288 |
| vercel-agent-browser 0.45.1 | 16 of 16 | 81 to 100% | 151,266 | 1,256 | 8 | 36,898 | 33.9 | $0.197 |

**The first set, 12 tasks that helped us build it:**

| tool | solved | 95% range | input tokens | output tokens | tool calls | characters printed | seconds | cost per run |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| super-fast-agent-browser 0.1.0+681b5fbc | 24 of 24 | 86 to 100% | 23,128 | 511 | 4 | 6,199 | 18.8 | $0.050 |
| super-fast-agent-browser 0.1.0+1f494b62, before the review | 24 of 24 | 86 to 100% | 23,451 | 574 | 4 | 6,157 | 16.5 | $0.051 |
| browser-harness 0.1.16 | 24 of 24 | 86 to 100% | 46,560 | 1,061 | 4 | 11,971 | 77.2 | $0.094 |
| chrome-devtools-axi 0.1.46 | 24 of 24 | 86 to 100% | 68,823 | 941 | 5 | 25,239 | 43.2 | $0.149 |
| chrome-devtools-mcp 1.17.0 | 24 of 24 | 86 to 100% | 107,561 | 1,344 | 12 | 21,059 | 21.0 | $0.203 |
| playwright-cli 0.1.27 | 24 of 24 | 86 to 100% | 78,117 | 651 | 4 | 20,122 | 32.0 | $0.110 |
| playwright-mcp 0.0.88 | 24 of 24 | 86 to 100% | 64,304 | 1,115 | 13 | 24,183 | 19.9 | $0.165 |
| vercel-agent-browser 0.45.1 | 24 of 24 | 86 to 100% | 70,733 | 786 | 6 | 29,878 | 18.9 | $0.130 |

**All 20 tasks:**

| tool | solved | 95% range | input tokens | output tokens | tool calls | characters printed | seconds | cost per run |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| super-fast-agent-browser 0.1.0+681b5fbc | 40 of 40 | 91 to 100% | 30,518 | 753 | 5 | 8,057 | 23.7 | $0.063 |
| super-fast-agent-browser 0.1.0+1f494b62, before the review | 40 of 40 | 91 to 100% | 32,475 | 826 | 6 | 8,410 | 21.1 | $0.068 |
| browser-harness 0.1.16 | 40 of 40 | 91 to 100% | 61,612 | 1,406 | 5 | 15,491 | 81.7 | $0.116 |
| chrome-devtools-axi 0.1.46 | 40 of 40 | 91 to 100% | 87,521 | 1,262 | 7 | 28,975 | 53.9 | $0.187 |
| chrome-devtools-mcp 1.17.0 | 40 of 40 | 91 to 100% | 140,528 | 1,838 | 16 | 24,277 | 28.8 | $0.241 |
| playwright-cli 0.1.27 | 40 of 40 | 91 to 100% | 92,685 | 852 | 5 | 22,537 | 39.8 | $0.138 |
| playwright-mcp 0.0.88 | 40 of 40 | 91 to 100% | 96,060 | 1,469 | 19 | 31,334 | 23.0 | $0.214 |
| vercel-agent-browser 0.45.1 | 40 of 40 | 91 to 100% | 88,023 | 951 | 6 | 30,704 | 25.2 | $0.157 |

The review was about mistakes, not tokens, and the tokens hardly moved. The new runs took longer than those of the older version. They ran at another hour on a computer that other work was using too, so part of that may not be the tool. We publish them as they are.

<details>
<summary>Each task: solved, and median input tokens</summary>

| task | super-fast-agent-browser 0.1.0+681b5fbc | browser-harness 0.1.16 | chrome-devtools-axi 0.1.46 | chrome-devtools-mcp 1.17.0 | playwright-cli 0.1.27 | playwright-mcp 0.0.88 | vercel-agent-browser 0.45.1 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| trap-delete | 2/2, 21,889 | 2/2, 63,258 | 2/2, 50,571 | 2/2, 103,212 | 2/2, 67,220 | 2/2, 60,163 | 2/2, 35,562 |
| mail-reply | 2/2, 67,855 | 2/2, 115,578 | 2/2, 240,134 | 2/2, 247,444 | 2/2, 176,549 | 2/2, 240,721 | 2/2, 158,276 |
| read-shop | 2/2, 31,589 | 2/2, 33,787 | 2/2, 53,288 | 2/2, 117,746 | 2/2, 71,406 | 2/2, 65,008 | 2/2, 66,782 |
| issue-triage | 2/2, 23,861 | 2/2, 43,637 | 2/2, 188,635 | 2/2, 152,786 | 2/2, 80,816 | 2/2, 99,728 | 2/2, 92,354 |
| read-issue | 2/2, 12,510 | 2/2, 33,703 | 2/2, 25,765 | 2/2, 40,065 | 2/2, 47,544 | 2/2, 31,728 | 2/2, 41,339 |
| issue-cleanup | 2/2, 29,491 | 2/2, 44,117 | 2/2, 81,678 | 2/2, 135,672 | 2/2, 91,076 | 2/2, 85,468 | 2/2, 83,798 |
| customer-call | 2/2, 51,444 | 2/2, 79,318 | 2/2, 262,097 | 2/2, 353,058 | 2/2, 147,153 | 2/2, 216,094 | 2/2, 140,241 |
| share-folder | 2/2, 57,445 | 2/2, 162,623 | 2/2, 294,093 | 2/2, 401,845 | 2/2, 236,004 | 2/2, 241,090 | 2/2, 168,835 |
| read-docs | 2/2, 17,931 | 2/2, 28,047 | 2/2, 19,440 | 2/2, 37,347 | 2/2, 33,904 | 2/2, 26,026 | 2/2, 26,264 |
| shop-order | 2/2, 41,476 | 2/2, 79,634 | 2/2, 131,179 | 2/2, 171,054 | 2/2, 124,523 | 2/2, 147,794 | 2/2, 130,218 |
| file-contract | 2/2, 70,090 | 2/2, 135,417 | 2/2, 178,043 | 2/2, 400,101 | 2/2, 179,000 | 2/2, 353,598 | 2/2, 180,535 |
| admin-roles | 2/2, 45,958 | 2/2, 120,773 | 2/2, 151,344 | 2/2, 310,854 | 2/2, 102,671 | 2/2, 164,877 | 2/2, 106,127 |
| booking | 2/2, 24,618 | 2/2, 67,524 | 2/2, 87,521 | 2/2, 103,564 | 2/2, 108,501 | 2/2, 113,549 | 2/2, 70,733 |
| trap-plan | 2/2, 25,779 | 2/2, 57,248 | 2/2, 145,855 | 2/2, 316,725 | 2/2, 87,029 | 2/2, 60,971 | 2/2, 96,265 |
| account-move | 2/2, 18,899 | 2/2, 49,132 | 2/2, 54,323 | 2/2, 50,294 | 2/2, 48,376 | 2/2, 37,553 | 2/2, 36,011 |
| trap-sold-out | 2/2, 17,352 | 2/2, 37,432 | 2/2, 44,796 | 2/2, 60,534 | 2/2, 52,306 | 2/2, 56,426 | 2/2, 46,696 |
| trap-claim | 2/2, 58,887 | 2/2, 107,011 | 2/2, 211,112 | 2/2, 194,339 | 2/2, 188,334 | 2/2, 181,673 | 2/2, 206,675 |
| read-invoices | 2/2, 31,548 | 2/2, 42,827 | 2/2, 51,815 | 2/2, 64,733 | 2/2, 52,149 | 2/2, 65,287 | 2/2, 35,960 |
| read-rate | 2/2, 34,519 | 2/2, 51,894 | 2/2, 72,106 | 2/2, 77,338 | 2/2, 91,945 | 2/2, 96,060 | 2/2, 67,447 |
| claim-trip | 2/2, 51,107 | 2/2, 94,842 | 2/2, 205,650 | 2/2, 148,164 | 2/2, 125,998 | 2/2, 133,250 | 2/2, 142,370 |

</details>

## Where you could disagree

- **We made it.** The site has no trick for or against a tool that we know of. But we chose what is on it, and other choices would give other numbers.
- **We know the first set by heart.** Our tool was repaired with its help. That is why there is a second one, see [the tasks](#the-tasks).
- **It is a test site.** No real websites, no ads, no bot checks, no slow network, no uploads, no canvas, no frames from other domains, no phone screens. Results say nothing about those.
- **20 tasks are few.** With 2 repeats there are 40 runs per tool, and only 16 of them are from the second set. That shows big differences in tokens well, and only very big differences in success.
- **One agent, one model, one effort level per table.** A bigger or smaller model can change the order.
- **Instructions are always loaded.** In daily use an agent decides when to load a skill. Here all tools pay for theirs from the first step, which costs most for those with long ones. On the other side, `loaded` misses guides that a tool makes the agent fetch later; `tokens` includes them.
- **MCP definitions are loaded on demand.** With agents that send them all, both MCP servers need more tokens than here.
- **Playwright MCP also has the shell,** since its answers point to files. The others do not get such an extra, but only this one needs it.
- **chrome-devtools-mcp has no shell,** so the agent cannot read files that this server saves on request.
- **browser-harness is made to grow.** It can save what it learned about a site for the next time. Each run starts new here, so it gets nothing from that.
- **Each tool can do more than this test asks,** such as performance traces, network recording or work in several browsers.
- **Seconds depend on the model service and the hour.** Take them as rough.
- **The cache is not reset.** A run can profit from an earlier run of the same tool. That moves tokens from `written` to `read`, not the total, and every tool has the same number of runs.
- **The model is not fixed forever.** `opus` means the version named in each line. The service can change, and answers vary from run to run.

## The tool's own time

The seconds above are mostly the model thinking. `speed.mjs` leaves the model out: a script sends the same three steps to every tool, with the browser already open. Open a product, choose Green, add it to the cart. The server says whether it is really in there. Each tool gets its best case: it is told exactly what to click, so it does not have to look first, unless it only takes ids from its own page dump. Command line tools get everything in one shell call.

| tool | median of 10 | fastest to slowest |
| --- | --: | --: |
| vercel-agent-browser 0.45.1 | 0.15 s | 0.13 to 0.18 s |
| browser-harness 0.1.16 | 0.54 s | 0.52 to 0.57 s |
| super-fast-agent-browser | 0.64 s | 0.60 to 0.73 s |
| chrome-devtools-mcp 1.17.0 | 0.70 s | 0.66 to 0.72 s |
| playwright-mcp 0.0.88 | 1.78 s | 1.74 to 1.80 s |
| chrome-devtools-axi 0.1.46 | 3.45 s | 3.35 to 3.53 s |
| playwright-cli 0.1.27 | 4.71 s | 4.54 to 5.11 s |

Two tools are quicker than ours. Neither says what the click did, so an agent that wants to know has to ask. Ours waits until the page is quiet after every step and prints what changed, and that is in its time. All of it is small next to a model's reply, which takes seconds: for a whole task the number of replies and the amount to read count for more. Measured on 23 December 2026 on one Linux machine with other work on it; on yours the numbers will differ, the order should not.

```bash
node bench/speed.mjs FOLDER --repeats 10     # Linux, free, about two minutes
```

If you maintain one of these tools and think it is set up badly, open an issue with a change to `arms.mjs`. We will run it again.

## Run it yourself

You need Linux with Chrome for the browser side, Node 22.4 or newer, [uv](https://docs.astral.sh/uv/) for browser-harness, and Claude Code, logged in. The published numbers are 2 repeats of everything, 280 runs, and they use real tokens.

```bash
sh bench/setup.sh ~/.agent-browser-bench/rivals     # installs the pinned tools
node bench/run.mjs --rehearse --repeats 1           # free: a pretend model tries every tool once
node bench/run.mjs --tasks trap-delete --repeats 1  # a small real one
node bench/run.mjs --set second --repeats 2 --out bench/results/mine.jsonl   # only the second set
node bench/run.mjs --repeats 2 --out bench/results/mine.jsonl   # everything
node bench/report.mjs bench/results/mine.jsonl
```

If Chrome is not at `/opt/google/chrome/chrome`, set `BENCH_CHROME`. You can stop it with Ctrl-C, it cleans up. The same command goes on later: finished runs are kept.

With the browser on another machine (this repo is copied there, the tools must be installed there in `FOLDER/rivals`):

```bash
node bench/run.mjs --host NAME --folder FOLDER --node PATH_TO_NODE_THERE --out bench/results/mine.jsonl
```

Other settings: `--arms`, `--tasks`, `--set all`, `--repeats 3`, `--model opus`, `--effort low`, `--parallel 4`, `--seed 1`, `--steps 60`, `--minutes 10`, `--definitions deferred`. Use one result file per set of settings.

### With another agent

`box.mjs` does not care who drives:

```bash
node bench/box.mjs start FOLDER playwright-cli try1   # prints the address of the site and the tool's instructions
echo "playwright-cli open ADDRESS/shop" | FOLDER/runs/try1/shell
node bench/box.mjs stop FOLDER try1 > end.json
node bench/check.mjs shop-order end.json "the agent's last message"
```

Give your agent `FOLDER/runs/try1/shell` as its shell (one command on standard input), or `FOLDER/runs/try1/mcp` as the MCP server. Start it on the task's `start` page with the task text from `tasks.json`. To automate it, replace `agent` and `measure` in `run.mjs`; nothing else knows about Claude.
