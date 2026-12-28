# First public release audit

**Decision — hold the 1.2.0 preview.** The review covered the private main branch at c84f07f and the preparation changes. No visibility change, publication or history rewrite is part of this review.

## Blocking defect

In [ProviderHub](../src/ai/providers.ts), `replace` saves the next preference and invalidates the current session before deleting the old secret. A deletion error prevents `select` from attaching the new connection. The error handler retains the new secret because its preference is already active.

Reproduced against compiled code using an in-memory preference store and simulated SecretStorage. Select an Ollama connection named first, make delete reject, select second and catch the error. Both entries remain, current() returns undefined and a new hub restoring from the same stores selects second. No model ran. With a hosted connection and automatic hovers enabled, the destination after restart could surprise the user.

Before release, distinguish a committed switch with failed cleanup from a failed switch. Surface the actual destination, prevent unexpected automatic sends, retain a way to retry cleanup and test rejection during switch and forget across restarts. The existing passing suite does not cover this outcome.

## History and privacy

- Remote HEAD and main pointed to the same commit. No other advertised refs. Checked 22 commits, 286 unique blobs, historical paths, commit messages and identities. Git fsck reported no unreachable objects.
- A local heuristic scan checked credential prefixes, assignments, private key markers, authenticated URLs, high-entropy strings, email addresses, phone-like numbers, addresses and home paths. Reviewed matches included synthetic tests, dependency metadata, loopback addresses and attribution. No credible live credential found. This cannot rule out disguised or unrecognized secrets.
- Reviewed all six PNG revisions including the older walkthrough, icon and theme variants. Screenshots use demo code. Icon EXIF records dimensions. No visible private project details identified.
- **Owner decision required.** Historical author and committer fields expose a personal email and name. The repository also identifies the author, publisher and GitHub account. Confirm acceptance before opening access. Changing future Git settings cannot remove earlier metadata.
- Scope excludes private service logs, local VS Code profiles, installed dependencies as source files and unpublished objects on other machines. Repeat scanning after further changes.

## Other gates

- Production npm audit returned no findings. Seven moderate development findings remain in the test and packaging dependency trees. Recheck before release.
- GitHub's private reporting status returned HTTP 404. Confirm an accessible confidential intake route before inviting public reports.
- Local request counters can miss concurrent updates. Costs are partial. Model accuracy, compatibility and actual billing remain unverified. See [provider caveats](../PROVIDERS.md).
- Follow the [platform matrix](../RELEASE-CHECKS.md#platform-matrix) and [publication checklist](../RELEASE.md#publication-gates). Windows, Linux, live credentials, screen readers and Marketplace rendering require separate verification.

## Local verification

On macOS, 235 simulated tests passed on each of VS Code 1.110.0 and 1.151.1. Both temporary installations passed panel, selection and native hover checks in the packaged test suite. Two builds matched SHA-256 `1bf8f79b6246f3e8b88f831e2542c273b2b32793ed52312f5a57515183b3b8cb`. The verifier checked 42 archive entries including the Babel parser, parser license and project MIT license. These results apply to this preview only.
