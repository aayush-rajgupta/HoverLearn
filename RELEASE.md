# HoverLearn 1.3.0 preview

This candidate uses GitHub Copilot through the VS Code Language Model API. See the [release notes](docs/preview-1.3.0.md), [issue drafts](docs/community-issues.md), [audit](docs/release-audit.md), [verification instructions](RELEASE-CHECKS.md) and [upgrade notes](README.md#upgrade-and-rollback). No publication is automated.

## Publication gates

- [ ] Verify the private archive, compare every rewritten commit, and get owner approval before replacing shared history or removing backup branches. Check all remote refs for the old email again before opening access.
- [ ] Confirm private vulnerability reporting and publicly readable support, privacy, license and screenshot links.
- [ ] Verify the final commit on Windows, Linux and macOS, including the minimum supported editor. Test native shortcuts, screen readers, clipboard, themes and rollback.
- [x] The maintainer verified real Copilot access, a short explanation and an interactive walkthrough on macOS.
- [ ] Separately verify cancellation, revocation, model selection, restart and [answer quality](evaluation/README.md) using synthetic code.
- [ ] Obtain owner approval before changing repository visibility.
- [ ] For a separate Marketplace submission, verify ownership of publisher `shivamrawat`, ID availability, applicable terms and the rendered listing. Obtain separate approval for the exact reviewed VSIX.
