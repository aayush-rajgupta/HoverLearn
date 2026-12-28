# HoverLearn 1.3.0 preview

This candidate uses GitHub Copilot through the VS Code Language Model API. See the [audit](docs/release-audit.md), [verification instructions](RELEASE-CHECKS.md) and [upgrade notes](README.md#upgrade-and-rollback). No publication is automated.

## Publication gates

- [ ] Confirm the owner accepts historical Git identity exposure. Decide how to keep private development history and backup refs separate from a public release.
- [ ] Confirm private vulnerability reporting and publicly readable support, privacy, license and screenshot links.
- [ ] Verify the final commit on Windows, Linux and macOS, including the minimum supported editor. Test native shortcuts, screen readers, clipboard, themes and rollback.
- [ ] With explicit user authorization, verify Copilot consent, cancellation, revocation, model selection, restart and [answer quality](evaluation/README.md) using synthetic code.
- [ ] Obtain owner approval before changing repository visibility.
- [ ] For a separate Marketplace submission, verify ownership of publisher `shivamrawat`, ID availability, applicable terms and the rendered listing. Obtain separate approval for the exact reviewed VSIX.
