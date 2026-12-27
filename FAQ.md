# Super Fast Agent Browser FAQ

## What does this tool do?

It lets an agent drive Chrome from the terminal, send several steps at once, and receive a compact summary of what changed on the page.

## Why batch steps?

Batching reduces round trips between the agent and the browser. It also keeps related actions, such as filling a form and submitting it, in one reviewable sequence.

## Does it replace Playwright or Puppeteer?

No. It is a terminal first interface for agent workflows. Use a full browser automation library when you need its test runner, fixtures, or low level protocol access.

## What should I do when a step fails?

Read the returned page state before retrying. A failed click or form submission may still have changed the page, so repeating it blindly can submit twice.

## What should I include in a bug report?

Include the command, Chrome version, operating system, and a small reproduction page if possible. Remove cookies, tokens, and private page content.
