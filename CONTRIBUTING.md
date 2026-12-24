# Contributing

## Report a page that goes wrong

The best report is a small HTML file that shows the problem. If you cannot make one, send the address, the step you ran, what came back, and what you expected. Take out anything private first.

## Change the code

You need Node.js 22.4 or newer and Chrome. There is nothing to install and nothing to build.

```bash
git clone https://github.com/lazyboy1234/super-fast-agent-browser
cd super-fast-agent-browser
node bin/superfast.js open example.com
npm test
```

Set `SUPERFAST_HOME` to an empty folder while you work, so your own logins stay out of it. Run `node bin/superfast.js stop all` after a change: the background process keeps the old code until it ends.

A few rules keep the tool small:

- No npm dependencies.
- A fix comes with a test page that fails without it.
- Every line the tool prints costs someone tokens. A new line has to save a step.
- Never report something as done that was not checked.
- Nothing made to get past bot checks, and nothing that solves CAPTCHAs.
- No code for one single website.

## Pictures

`docs/make-demo.mjs` draws the terminal from `docs/demo.txt`. Paste a real session there, never one written by hand. `docs/make-charts.mjs` draws the charts from `bench/results/summary.json` and prints the table for the README.
