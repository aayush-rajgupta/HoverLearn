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
real desktops. Validate authorization, revoke, restart and provider connectivity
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

## 1.0.0 local verification record

The macOS arm64 run passed 222 automated tests on each of VS Code 1.151.1 and 1.110.0. Both temporary installations activated from inactive (70.01 ms and 18.68 ms respectively), returned packaged hover content under light, dark and high contrast themes and opened a read-only walkthrough. Theme checks inspect native content. Only the dark-theme screenshots were visually reviewed. The main profile registry reported 1.0.0 with all 26 runtime and Babel files matching the archive. Existing windows may still need to reload.

The 39-entry VSIX and both rebuilds, including one from a fresh npm ci installation, had SHA-256 `b6c7c7895b0495b78b1b8cb903b4cd925a8da642d6e66c42ebb90077ca2d7b2b`. The verification record itself is excluded from the package.

On 1.151.1 the final 25 ms simulation measured 37.87 ms context, 26.00 ms generation, 0.03 ms formatting and 107.59 ms total for a cold hover with 80 ms dwell. Selection on the same document took 0.67 ms context, 26.16 ms generation, 0.10 ms formatting and 27.09 ms total. Both repeats took about 0.10 ms. A large document took 49.96 ms to extract. A separate native Show Hover run measured 5.04 ms to provider entry and 245.08 ms to response with a slower fixture. It bypasses the 300 ms mouse delay and excludes painting.

All 66 fixtures matched their expected local classification. A small adversarial review used hand-written replies for cases 1, 2, 5, 39 and 40. The validator preserved correct trim and doubling examples, discarded a trim example that removed an internal space and suppressed an example for a disabled setter. Deliberately false prose calling an ambiguous iterator-style next() an Express handler passed structural validation. Manual scores on the rendered content were 4/5 for context, 4/5 for correctness, 5/5 for clarity and 3/5 for example usefulness including appropriate omission. These are checks on constructed answers, not an estimate of model quality. Live accuracy, costs and latency remain unmeasured.

The production audit reported zero findings. Seven moderate development findings remain. Do not classify this build as publicly verified until the [publication gates](RELEASE.md#publication-gates) are met.

## 1.1.0 interactive panel verification

On macOS, 227 tests passed on each of VS Code 1.110.0 and 1.151.1. Temporary VSIX installations opened both the interactive panel and optional text view. The main profile registry reported 1.1.0 with all 28 runtime and Babel files matching the archive. Three builds including a fresh npm ci checkout matched SHA-256 `33b653ec23a3d4a91f504d6de81d66e7908a67f435300bca3b0854a38e5dcdba`.

The actual development host rendered the panel in [dark](resources/walkthrough.png), [light](docs/panel/light.png) and [high contrast](docs/panel/contrast.png) themes using synthetic code and a simulated provider. The host tests check panel reuse, cancellation, stale actions, retries and provider changes. The rendering tests inspect keyboard semantics, theme variables, escaped content and CSP. They do not measure screen-reader behavior. Verify clipboard actions, keyboard navigation, zoom, screen readers and live providers on the target desktops before publication.

A local Node microbenchmark generated panel markup for a repeated 6,710-character JS selection in 0.38 ms median and 0.92 ms at the 95th percentile across 100 runs after 20 warmups. This excludes webview startup, layout, painting and generation. Diagnostics measures the explanation service before panel rendering.

## 1.2.0 beta verification

On macOS, 235 simulated tests passed per host on 1.110.0 and 1.151.1. Installed VSIX checks passed on both, including native hover in light, dark and high contrast. The clean npm build matched the 42-entry package payload. The parser and MIT license were present. All 29 runtime and parser files matched the main profile installation.

In a separate main-profile development host the same synthetic walkthrough returned invalid on 1.1.0 and rendered an overview, two steps, inputs, effects and model controls on 1.2.0. The original provider response was unavailable. No live provider call was made. Windows, Linux and live provider quality remain manual checks. npm audit found zero production vulnerabilities and seven moderate development findings.
