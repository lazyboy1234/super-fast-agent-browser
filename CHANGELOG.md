# Changelog

Newest first. Versions follow [semantic versioning](https://semver.org).

## 0.2.0 - 2026-12-23

A new name: Super Fast Agent Browser. It works as before.

- The command is `superfast`. It was `agent_browser`.
- Its folder is `~/.superfast`, and its settings start with `SUPERFAST_`. The old ones started with `AGENT_BROWSER_`, like those of Vercel's agent-browser, so the two could get in each other's way.
- `bench/speed.mjs` times each tool without a model.

Coming from 0.1.0: run `agent_browser stop all`, then `npm rm -g agent_browser`, install again, and rename `~/.agent_browser` to `~/.superfast` to keep your logins.

## 0.1.0 - 2026-12-23

First public version.
