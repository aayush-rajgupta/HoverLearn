# HoverLearn roadmap

The first public candidate focuses on JavaScript and TypeScript learning through GitHub Copilot in VS Code. These ideas are future work. No delivery dates are promised.

## Near term

- **Walkthrough accessibility** — Check screen-reader announcements, focus after retry and navigation at 200% zoom. Keep depth changes local.
- **Explanation quality** — Compare simulated fixtures with manually approved Copilot answers. Expand coverage of shadowed names and ambiguous method calls.

## Future exploration

- **Multiple providers** — Require explicit destination confirmation. Test failed changes, cleanup and restart before considering another service. Never fall back silently.
- **Local models** — Show where the extension host runs and verify offline operation, remote workspaces and model unloading.
- **Token tracking** — Distinguish counts reported by a model from estimates. Account for cancellations, retries and simultaneous windows without storing source.
- **Cost estimates** — Show dated pricing sources and mark unknown charges clearly. Avoid inferring Copilot billing from unrelated API prices.

Start with a [small contribution](CONTRIBUTING.md#starter-tasks).
