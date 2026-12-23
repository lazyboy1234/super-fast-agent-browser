# Security

Please report a hole in private: on this repository open **Security**, then **Report a vulnerability**. Do not open a public issue for it.

Fixes go into the latest release. Older versions are not patched.

## What counts

- A web page that makes agent_browser act outside that page, run a command, or read or write a file it was not told to.
- Page text that can pass itself off as a message from the tool.
- A value from `$NAME` that shows up in any output, log or file.
- Getting around `AGENT_BROWSER_ALLOW`: a page or a frame opens, or can be read, although its site is not on the list.
- Another user on the same computer reaching the background process or a saved profile.

## What does not

- An agent that believes a lie it read on a page. The tool marks page text as data, but the model decides what to do with it. Give it only the logins it needs, and set `AGENT_BROWSER_ALLOW` for work on sites you do not trust.
- What an allowed page loads from other sites or sends to them, such as pictures, scripts and data. The list is about pages and frames.
- In a Chrome you joined (`use mine`, `use PORT`), a window that a page opens by itself can reach a site that is not on the list once. It is closed at once, and you are told. The Chrome that agent_browser starts itself holds such windows back.
- Anything that needs your own user account first. A program that runs as you can already read your browser profile.

## Where things are kept

Everything is in `~/.agent_browser`, readable only by you: the browser profiles with their logins, downloads, screenshots, and the socket of the background process. While the browser is closed, logins that a site ends with the browser wait in `profiles/NAME/logins.json`, in clear, and are deleted at the next start. `names` holds the names of the `$NAME` values you have used, never a value, so that they stay hidden later too. Chrome is told not to remember what is typed into forms. `agent_browser stop all` ends the browser. Deleting the folder removes every saved login.
