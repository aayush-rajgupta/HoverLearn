# HoverLearn 1.2.0 submission draft

## 1.2.0 — Public beta candidate

- Walkthroughs accept numbered step lists and multiline text from more models. Missing optional sections stay hidden.
- Change providers or models from a walkthrough. Check plan charges before connecting.
- Inspect daily and monthly AI usage, set local request caps and reset history.

Beta feedback is especially useful for model response differences and keyboard navigation. Use synthetic examples. Pricing coverage is limited and simultaneous windows can undercount usage.

## Marketplace listing

**HoverLearn** · `shivamrawat.hoverlearn` · MIT · VS Code desktop 1.110+

Learn what code means in context with concise AI explanations alongside IntelliSense.

Hover over an unfamiliar method or select a whole function. Read a brief example in the editor or follow the execution flow in an interactive walkthrough. Choose a local Ollama model or connect your preferred service. Start with selection-only mode to control when code is sent.

Categories are Education, Programming Languages and AI. Keywords, icon, platform shortcuts and settings come from package.json. Use the native editor screenshots in resources with their simulated-response captions.

## Release notes

This first public release candidate adds provider choice, saved connections and connection tests. It gives explicit explanations priority, handles more unfinished documents, recognizes shadowed imports and overridden methods, and adds path exclusions. Numeric masking can hide details such as thresholds. Check AI explanations against the code. Existing automatic hover settings carry over. See [changes](CHANGELOG.md), [setup](PROVIDERS.md) and [rollback](README.md#upgrade-and-rollback).

## Announcement draft

What does `trim` do in a Mongoose schema? How does that differ from calling `trim()` on a string? HoverLearn explains code where you're reading it in VS Code. Select a function for a walkthrough, or enable short explanations alongside IntelliSense. Choose your model, review what gets sent, and try it on a small JavaScript or TypeScript example.

## Publication gates

Read the [first public release audit](docs/release-audit.md) before sign-off.

- [ ] Resolve the provider switch cleanup failure and verify restart behavior with simulated storage errors.

- [ ] Pass [all checks](RELEASE-CHECKS.md) on stable desktop hosts and the minimum version. Confirm release hash and signed-in profile activation.
- [ ] Run the [live evaluation](evaluation/README.md) with approved synthetic inputs. Check each advertised provider, cancellation, restart, revocation and provider switching. Verify keyboard dispatch and screen-reader output on actual desktops.
- [ ] Verify control of the Marketplace publisher `shivamrawat`. The GitHub owner uses a different spelling. Confirm the extension ID is available and review applicable Marketplace and provider terms.
- [ ] Provide publicly readable privacy, support, license, private vulnerability reporting and screenshot URLs. Verify the rendered Marketplace preview. Private GitHub links may fail for other readers.
- [ ] Review personal Git metadata and updated vulnerability scans before any separate visibility decision. Obtain owner approval for publication, repository visibility changes and any paid usage independently.
- [ ] Submit only the exact reviewed VSIX after approval. Keep the previous VSIX and verify rollback in a disposable profile.

No publication is automated.
