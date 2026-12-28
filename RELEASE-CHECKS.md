# Release verification

Release only from a clean commit after every required check passes. Treat a skipped
or unavailable platform as unverified. Never publish or change repository visibility
as part of these checks.

## Repeatable local checks

Use a fresh checkout, Node 24, npm, Python 3.9+ (standard library only) and desktop
VS Code. In Bash, run the following commands from the repository root.

```sh
set -e
npm ci
npm run check
npm audit --omit=dev
npm audit --audit-level=high
npm test
node scripts/benchmark-worker.mjs
npm run package
npm run package -- --out repeat.vsix
version=$(node -p 'require("./package.json").version')
python3 scripts/verify-vsix.py "hoverlearn-$version.vsix" repeat.vsix
npm run test:vsix
git status --short
```

VSCE builds with fixed timestamps and sorted paths. Compare SHA-256 within the
same toolchain, OS and checkout. The verification script checks exact archive paths,
duplicates, CRCs, extension identity and the deployed runtime against compiled
JavaScript. It also checks the bundled Babel parser, licenses, notices, resources
and privacy documentation. Inspect the rendered README links, screenshots, and
release notes manually. A private repository may block public image URLs.

The installed test uses temporary user-data and extensions directories. It loads
the installed path as the extension under test, measures activation and exercises
the packaged worker, selection walkthrough and native hover API with a simulated
provider. Confirm the version separately in the intended everyday VS Code profile
after reloading that window. Keep the previous VSIX for rollback.

## Platform matrix

The read-only **Verify HoverLearn** workflow runs the same gates on stable desktop
VS Code for Windows, macOS and Linux, plus Linux on 1.110.0. The compatibility
floor matches the pinned API declarations and extension engine. On private
repositories, dispatch manually or set the repository variable `HOVERLEARN_CI`
to `true` for automatic main pushes and pull requests after checking billing.
Public repositories enable these events automatically. No job publishes or uses
a provider credential. Require the full matrix before signing off.

For a local run, set `VSCODE_TEST_VERSION=1.110.0` or `stable` to download a build.
`VSCODE_EXECUTABLE_PATH` takes precedence and must point to the desktop executable.
On macOS the default is the local installation, if present. On headless Linux,
prefix each extension-host test command with `xvfb-run -a`.

Check native key dispatch and keyboard layout, menu placement, cancellation,
screen-reader navigation, zoom, theme contrast and IntelliSense coexistence on
real desktops. Validate authorization, revoke, restart and Copilot connectivity
separately with approved synthetic inputs. Never use live credentials in CI.

## Reading performance results

`npm test -- --grep 'Synthetic performance'` measures service time from the
extension host, excluding pointer dwell, editor scheduling and painting. The
fixture delays each simulated provider response by 25 ms and uses an 80 ms
automatic hover delay. The diagnostics label `live AI` denotes a cache miss
in this test. Timings vary with host load, so assertions check actual call counts
and results instead of enforcing elapsed-time thresholds.

One macOS arm64 development run with VS Code 1.151.1 yielded the following
milliseconds. The two pairs made two model calls across four requests, a 50%
hit rate by construction. Both over-limit cases made zero requests.

| Operation                                         | Context | Simulated generation | Formatting |  Total |
| ------------------------------------------------- | ------: | -------------------: | ---------: | -----: |
| First hover                                       |   40.50 |                26.23 |       0.15 | 108.73 |
| Repeat hover                                      |    0.03 |                    — |       0.02 |   0.26 |
| First walkthrough                                 |    0.79 |                26.67 |       0.08 |  27.82 |
| Repeat walkthrough                                |    0.03 |                    — |       0.01 |   0.12 |
| Repeated hover target in a 209,039-character file |   44.93 |                    — |       0.05 |  45.07 |

The standalone worker probe isolates parser costs from VS Code. In a Node
26.8.2 sample, the worker came online in 13.34 ms, completed the first small
request in another 9.76 ms and processed an 11,001-statement input in 57.87 ms.
A same-revision lookup took 1.57 ms. Worker heap used after small and large
requests was 7.4 and 40.7 MiB respectively. Process RSS rose by about 18 and
101 MiB from the pre-worker baseline. RSS includes runtime overhead. These are
snapshots before worker termination, neither peak nor retained-memory estimates.

## Security gates

Review all reachable branches, tags, commit messages, author metadata, filenames
and historical blobs before any visibility change. Run a secret scanner and
inspect matches, binary metadata and screenshot contents privately. No scanner
guarantees absence of sensitive information. Review author email exposure with
the owner before publication.

Review all npm findings. The gates reject any reported production vulnerability
and high or critical development issues. The initial audit flagged moderate
glob and minimatch issues through the VS Code test and packaging toolchains.
Keep those tools restricted to trusted configuration, recheck upstream fixes
and avoid forced dependency downgrades. Development tools are excluded from the
VSIX.

## Current preview

See the [release audit](docs/release-audit.md). The [dark](resources/walkthrough.png), [light](docs/panel/light.png) and [high contrast](docs/panel/contrast.png) screenshots use the compiled renderer in Chromium with simulated theme variables. Test actual VS Code themes and accessibility separately.
