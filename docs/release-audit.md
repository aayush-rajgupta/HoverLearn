# HoverLearn 1.3.0 release audit

**Private preview. Hold publication.** This review covers the Copilot-only preview, its test harness and the proposed history migration. No live Copilot authorization, Marketplace upload or visibility change was performed.

## Active code and package

- [Activation](../src/extension.ts) constructs the Copilot adapter directly. [Model discovery](../src/ai/copilot.ts) requests only the Copilot vendor. The single generation site calls VS Code’s LanguageModelChat.sendRequest for the user-initiated probe and explanations. The prompt size check can call countTokens. It does not accumulate usage.
- Removed the HTTP client, provider hub, custom setup, credential handling, provider picker, usage dashboard and daily and monthly caps. The 1.2.0 failed-secret-deletion switch bug has no active path. Do not treat the archived implementation as fixed.
- Reviewed runtime imports and request sites. The VSIX verifier checks the exact payload against source, checks the Copilot call site and rejects common direct network and credential APIs. This static check supplements code review. It cannot inspect GitHub’s own processing.
- A separate remembered-model key prevents startup from resuming an older preview’s connection. Existing automatic-hover settings persist. Old credentials and usage records may remain in the previous profile. Follow the [upgrade instructions](../README.md#upgrade-and-rollback).
- The only direct production dependency is the Babel parser. npm audit returned zero production findings and seven moderate development findings. Review upstream fixes before release.

## History and privacy

The original 24 commits were backed up to a separate private GitHub repository and a local Git bundle. Restored refs matched both branch heads and all 490 reachable objects. There were no tags. A trial git-filter-repo conversion preserved all 24 commits and 19 Codex trailers. Raw commit comparisons checked message bytes, names, dates, time zones, tree IDs and mapped parents. Historical multi-provider code remains intact.

A local pattern and entropy scan covered historical blobs, paths, messages, identity metadata and documentation. Matches included synthetic fixtures, package metadata, loopback addresses and attribution. Reviewed the nine PNG revisions and SVG icon. No credible active secret was identified. This cannot exclude all sensitive data.

**Hold visibility changes.** The shared history still exposes a personal email. The trial conversion changes author and committer email only. The owner's name and account remain intentional attribution. Before any approved history replacement, refresh backups, compare the final tip and check for intervening pushes. Recheck GitHub authors, branches, tags, pull requests and historical links after migration. Old clones and copies can still contain the original email.

## Development dependencies

The npm audit reports seven moderate package findings from three advisories. The affected paths run through VSCE, the VS Code test CLI, Mocha, c8 and test-exclude. They are absent from the runtime archive.

- [glob ignore patterns](https://github.com/advisories/GHSA-qxr8-q827-836c) and [minimatch pattern expansion](https://github.com/advisories/GHSA-g3hv-75wg-m249) concern resource exhaustion. Use trusted patterns and isolated, time-limited builds.
- [minimatch escaping](https://github.com/advisories/GHSA-c859-jr93-m5j4) concerns incorrect matching. Check archive paths and bytes independently against the expected payload.
- The affected dependency ranges resolve to glob 13.0.7 and minimatch 10.2.6. No patched versions were available in those majors at review. The suggested VSCE downgrade does not fix the full tree. Avoid forced overrides and check upstream compatibility again before release.

## Verification on macOS

- TypeScript, lint, formatting and the worker benchmark passed. Each of VS Code 1.151.1 and 1.110.0 passed 221 simulated tests. The two native hover checks also passed two additional runs on each host.
- Earlier failures on 1.110.0 affected Show Hover, while direct provider calls still worked. Moving focus to the sidebar and then testing separately with focus restored did not reproduce the issue. Each host now has separate workbench state. Tests focus the editor, clear the previous hover and distinguish missing dispatch from missing content without retries or relaxed assertions. The original cause remains unconfirmed.
- Both temporary installations passed command checks, interactive panel, selection walkthrough and native hover checks under light, dark and high contrast.
- Two builds with matching permissions produced 37 entries and SHA-256 `de757ae0d407331c88cce140c4c8d1b4717189a39f24fc55d2393e7d98b3ea4f`. The verifier checked runtime code, manifest, parser, parser license and MIT license.
- Windows, Linux, live Copilot authorization and answer quality, screen readers and private reporting remain unverified. See [publication gates](../RELEASE.md#publication-gates).
