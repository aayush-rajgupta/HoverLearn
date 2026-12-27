# Contributing to HoverLearn

Use a supported desktop VS Code, Node 24, npm and Python 3.9+. Run `npm ci`, then `npm run check` and `npm test`. F5 opens the development host.

Start with a failing regression using synthetic code. Keep model access behind the provider interface and simulate network calls. A parser change needs positive and negative cases for masking and scope. Test native UI changes with the keyboard and a high-contrast theme. Do not include customer code, access tokens or raw provider logs in reports.

Use Conventional Commits and follow [the project instructions](AGENTS.md). Include behavior changes, risk, verification and remaining manual checks in the review description. See [release verification](RELEASE-CHECKS.md) for installed tests and [security reporting](SECURITY.md) for sensitive findings.
