# Support

Thanks for using sfab. This guide explains where to look first and what to include when you need help.

## Before opening an issue

1. Check the setup and command guidance in the README and the docs directory.
2. Run `node --version` and confirm it meets the minimum version in the README.
3. Run `sfab steps --help` to check the exact form of the command you are sending.
4. Try the same steps on a simple public page, then reduce the batch to the smallest set of steps that still shows the problem.
5. Search existing issues for the same error message or behaviour.

## Reporting a problem

Open a GitHub issue and include:

- The sfab version, or the commit if you built it from source.
- Your operating system, Node.js version and Chrome version.
- Whether you installed sfab globally, used `npx`, or used the Claude Code plugin.
- The exact command and steps you sent.
- The result you expected and the result sfab returned.
- The full error message.

Use a harmless test page where possible. Remove cookies, tokens, passwords, private URLs and personal page content from commands, output and screenshots before posting them.

## Feature requests

Open a GitHub issue and describe the browser task you are trying to complete, the steps you send today, and how the proposed change would make the result smaller, faster or easier to use.

## Security reports

Do not report security vulnerabilities in a public issue. Follow the instructions in SECURITY.md instead.

## Contributing

If you would like to fix a problem or improve the documentation, see CONTRIBUTING.md.
