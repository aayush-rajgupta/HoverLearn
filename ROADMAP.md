# HoverLearn roadmap

The baseline is the 1.2.0 preview. Priorities below are proposals. Follow the [release checklist](RELEASE.md#publication-gates) for approval status.

## Before public release

- Exercise storage failures during provider changes. Verify that the active model, saved preference and messages agree after a failed switch and restart.
- Complete the desktop, accessibility and user-initiated provider checks. Confirm a working private reporting channel and review Git author metadata with the owner.

## Next improvements

| Area               | Available today                                                                    | Proposed verification target                                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Token tracking     | Local per-model totals separate reported and estimated counts.                     | Reconcile simultaneous windows. Two concurrent attempts should both survive reload, with no prompts stored.                   |
| Cost estimates     | Five exact model rates and reported OpenRouter costs. Other calls can be unpriced. | Show rate source and review date in AI Usage. Test mixed priced and unpriced totals.                                          |
| Multiple providers | Copilot, four hosted HTTP services, Ollama and custom compatible servers.          | Filter model lists by chat capability when available. Test unsupported models and preserve the previous selection on failure. |
| Local models       | Ollama discovery and loopback HTTP endpoints.                                      | Show where the extension host runs during setup. Test remote hosts and distinguish a missing model from a slow first load.    |
| Interface          | Native hovers, walkthrough panel and text view.                                    | Test focus after retry, announce errors with a screen reader and verify controls at 200% zoom in high contrast.               |

See [starter tasks](CONTRIBUTING.md#starter-tasks) for smaller contributions.
