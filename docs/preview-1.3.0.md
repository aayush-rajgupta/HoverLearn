# HoverLearn 1.3.0 public preview

Learn what a symbol does in the code you’re reading. HoverLearn brings GitHub Copilot explanations to JavaScript, JSX, TypeScript and TSX in desktop VS Code 1.110 or later.

## Try it first

[Build and install the VSIX](../README.md#installation), then authorize GitHub Copilot through VS Code. Start in Selection Only mode. Select [the sample function](../README.md#try-it) to see how filtering changes what reaches the next step.

- Short explanations share the native hover with IntelliSense. Examples appear when available.
- Longer selections open an interactive walkthrough with line references, execution steps and optional examples. Switch between Overview, Guided and Detailed without sending another request.
- Prefer plain text? Set `hoverlearn.walkthroughView` to `text`. Automatic hovers are optional.

## Before using real code

Copilot access is required. Requests send filtered context and can consume quota. Filters can miss private data and explanations can be wrong. Review [privacy controls](../PRIVACY.md) and verify answers against your code.

Earlier private builds offered other providers. This preview requires fresh Copilot authorization. It leaves old connection data untouched. Review the [upgrade steps](../README.md#upgrade-and-rollback) first. Local models and usage or cost tracking are [future work](../ROADMAP.md).

## Preview testing

The maintainer verified both a walkthrough and a short explanation with real GitHub Copilot on macOS. This smoke test covers the two interaction modes. Explanation quality varies by model and code sample.

Two native Show Hover tests failed intermittently on VS Code 1.110.0. Both passed on subsequent runs. The cause is still unknown. Windows, Linux and screen-reader testing remain open. The [audit](release-audit.md) covers these gaps and the development dependency findings.

## Feedback wanted

We especially welcome Windows and Linux results, keyboard and screen-reader feedback, and synthetic examples of misleading explanations. Include the extension version, editor version and steps. Leave out private source and raw logs. Choose a [beginner-friendly task](community-issues.md). See [contributing](../CONTRIBUTING.md) and [security reporting](../SECURITY.md).
