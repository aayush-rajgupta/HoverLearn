# HoverLearn 1.3.0 release audit

**Private preview. Hold publication.** This review covers the Copilot-only changes based on 5cea1c8. No live Copilot authorization, Marketplace upload or visibility change was performed.

## Active code and package

- [Activation](../src/extension.ts) constructs the Copilot adapter directly. [Model discovery](../src/ai/copilot.ts) requests only the Copilot vendor. The single generation site calls VS Code’s LanguageModelChat.sendRequest for the user-initiated probe and explanations. The prompt size check can call countTokens. It does not accumulate usage.
- Removed the HTTP client, provider hub, custom setup, credential handling, provider picker, usage dashboard and daily and monthly caps. The 1.2.0 failed-secret-deletion switch bug has no active path. Do not treat the archived implementation as fixed.
- Reviewed runtime imports and request sites. The VSIX verifier checks the exact payload against source, checks the Copilot call site and rejects common direct network and credential APIs. This static check supplements code review. It cannot inspect GitHub’s own processing.
- A separate remembered-model key prevents startup from resuming an older preview’s connection. Existing automatic-hover settings persist. Old credentials and usage records may remain in the previous profile. Follow the [upgrade instructions](../README.md#upgrade-and-rollback).
- The only direct production dependency is the Babel parser. npm audit returned zero production findings and seven moderate development findings. Review upstream fixes before release.

## History and privacy

Reviewed all 23 pre-change commits and the candidate edits with a local pattern and entropy scan covering Git blobs, historical filenames, identity metadata and commit messages. Checked credential prefixes and assignments, private keys, authenticated URLs, email addresses, phone-like numbers and home paths. Matches included synthetic fixtures, dependency metadata, loopback addresses and project attribution. Reviewed historical screenshots and the three new panel renders. No credible live credential was identified. Heuristics cannot rule out every secret.

**Visibility risk.** History exposes the author's personal email, name and account. The multi-provider implementation remains in earlier commits and a backup branch. GitHub branches share repository visibility. Preserve a separate private archive and obtain an explicit decision on history exposure before public distribution. The local Git bundle is outside the tracked tree.

## Verification on macOS

- Strict TypeScript, lint, formatting, worker benchmark and 221 simulated tests passed on desktop VS Code 1.151.1 and 1.110.0. Two native Show Hover checks initially failed on 1.110.0 and passed on rerun without code changes. Root cause remains unconfirmed. Check real pointer and keyboard behavior before release.
- Temporary installations passed on both versions, including command presence and removal, native hover content in three themes, the interactive panel and text walkthrough.
- Repeated packages and a clean npm ci checkout with matching permissions produced 37 entries and SHA-256 `0e7db7db8a0451844cf26aa57c6907791c7d44ad9167ebe7dad7a9dc466ddf1b`. Verified the runtime, manifest, parser, parser license and MIT license. An initial checkout with a stricter umask changed ZIP mode metadata only. Use matching permissions when comparing hashes.
- Windows, Linux, live Copilot quality and permissions, real screen readers, publisher ownership and confidential reporting remain unverified. See [publication gates](../RELEASE.md#publication-gates).
