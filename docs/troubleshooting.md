# Troubleshooting

This page covers the problems people most often hit when installing Super Fast Agent Browser or running it from an agent. For installation and commands, see the [README](../README.md).

## The `superfast` command is not found

Check the requirements first: Node.js 22.4 or newer, and Chrome. Edge, Brave and Chromium also work. Then reinstall with the command from the README:

```bash
npm i -g --allow-git-root github:lazyboy1234/super-fast-agent-browser
```

npm 12 takes nothing from GitHub without `--allow-git-root`. Older npm versions ignore the flag. If the command is still missing, check that the npm global bin directory is on your `PATH` and that you are using the same Node.js installation in the terminal and in your agent.

## The agent does not use the browser

Install the skill as well as the command:

```bash
npx skills add lazyboy1234/super-fast-agent-browser -g
```

It asks which agents you want, such as Claude Code, Codex or Cursor. If you copied the skill by hand, check that it landed in the skills directory for the agent you are actually running, then start a fresh agent session so that it picks the skill up.

## Chrome does not open, or the wrong browser opens

Super Fast Agent Browser uses the Chrome you already have, so there is no second browser to download. Confirm that Chrome starts normally on its own. If you only have Edge, Brave or Chromium, those work too. Close any browser window that is showing a restore or update prompt, then try a simple command yourself:

```bash
superfast open news.ycombinator.com
```

If that works in a terminal but not from the agent, the problem is usually the agent environment rather than the browser. Compare the `PATH` and Node.js version in both.

## A step fails on a page

Send fewer steps in one call to find the failing one. The result lines say what each step did and what changed on the page, so the first line that does not match what you expected is where to look. Common causes are a page that changed after a login, a control that only appears after scrolling, and a site that asks for a human check. Do not paste passwords, one time codes or private page contents into an issue.

## Still stuck

Open an issue with your operating system, Node.js version, browser name and version, the agent you used, the exact command or steps, what you expected, what happened instead and the result lines with private details removed. For security problems, follow [SECURITY.md](../SECURITY.md).
