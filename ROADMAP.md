# HoverLearn roadmap

[Version 1.3.0](https://github.com/shixamrawat/HoverLearn/releases/tag/v1.3.0) supports JavaScript and TypeScript only, including JSX and TSX. It uses GitHub Copilot through the VS Code Language Model API. The plans below have no promised release dates.

## Universal language support

Our goal is to explain a selection in any eligible text editor, including languages with no installed tooling. [RFC 0001](docs/rfcs/0001-universal-context.md) proposes a parser-free starting point, optional evidence from VS Code and language servers, and continued Babel support for JavaScript and TypeScript. A privacy refusal always stops the request. Expanding language coverage must preserve existing choices about automatic transmission.

[Milestone](https://github.com/shixamrawat/HoverLearn/milestone/1) · [Ready tasks](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22status%3A%20ready%22) · [Blocked tasks](https://github.com/shixamrawat/HoverLearn/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22status%3A%20blocked%22) · [Scope and acceptance checks](docs/rfcs/0001-issues.md)

| Priority | Scope   | Completion goal                                                                                                         |
| -------- | ------- | ----------------------------------------------------------------------------------------------------------------------- |
| P0       | U01–U03 | Protect today’s behavior, define extraction outcomes and enforce shared privacy and size limits.                        |
| P1       | U04–U08 | Isolate Babel, support reviewed selections, render unfamiliar languages accurately and preserve existing hover consent. |
| P2       | U09–U12 | Add bounded editor evidence with safe fallback when providers are missing or slow.                                      |
| P3       | U13–U14 | Evaluate Tree-sitter and opt-in cross-file context separately. Research does not authorize runtime changes.             |

## How to join

Choose a `status: ready` issue, check for an assignee or linked pull request, and comment with your proposed scope. The `level` label describes experience. Priority describes sequencing. A ready research task can run while a higher-priority implementation depends on another change.

- **Beginner** — U01 captures existing behavior in tests. U06 checks language labels and rendering with synthetic examples.
- **Intermediate** — U05, U10 and U11 cover bounded extraction and editor evidence once their interfaces land.
- **Advanced** — U02 defines shared contracts. U03, U04, U07–U09 and U12 involve privacy, parser isolation or integration. U13 and U14 are independent research proposals.

Maintainers should review the linked blockers after each merge. When every prerequisite is available on main, replace `status: blocked` with `status: ready`. If a prerequisite closes without a merge, confirm its replacement before changing status.

## Current preview improvements

- **Walkthrough accessibility** — Check screen-reader announcements, focus after retry and navigation at 200% zoom. Keep depth changes local.
- **Explanation quality** — Compare simulated fixtures with manually approved Copilot answers. Expand coverage of shadowed names and ambiguous method calls.

## Future exploration

- **Multiple providers** — Require explicit destination confirmation. Test failed changes, cleanup and restart before considering another service. Never fall back silently.
- **Local models** — Show where the extension host runs and verify offline operation, remote workspaces and model unloading.
- **Token tracking** — Distinguish counts reported by a model from estimates. Account for cancellations, retries and simultaneous windows without storing source.
- **Cost estimates** — Show dated pricing sources and mark unknown charges clearly. Avoid inferring Copilot billing from unrelated API prices.

Start with a [small contribution](CONTRIBUTING.md#starter-tasks).
