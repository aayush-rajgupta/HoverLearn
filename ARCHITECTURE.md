# Architecture and verification

HoverLearn is a desktop VS Code extension with a Node extension host and a lazily created worker. The extension manifest declares supported languages, eight commands and user-level settings. There is no webview, backend or separate conversation.

## Request path

1. `extension.ts` wires up the provider, language status, commands and native hover registration. It replaces registrations and releases stale work when configuration changes.
2. `hover/hoverProvider.ts` identifies a word under the pointer. An explicit selection reuses the same service and briefly makes its result available to the native Show Hover action for that editor, document version and selection.
3. `hover/explanationService.ts` checks trust, document scheme, file eligibility, language, model access and cancellation. Edits or closure cancel outstanding work. A generation counter prevents late results after cache clears.
4. `context/contextExtractor.ts` sends a bounded snapshot to a local worker on document change. `context/extract.ts` uses Babel syntax nodes and tokens to classify the target, mask literal values, identify enclosing calls or properties and gather scoped evidence. Large inputs and parse failures are skipped. The index covers one document. It does not resolve types across files.
5. `ai/prompt.ts` requests structured JSON. `ai/response.ts` validates prose before caching, checks library names against import evidence, and drops unsafe, oversized or copied examples. `performance/requestManager.ts` uses a digest of provider ID, model identity (including version) and the full prompt. Prompt, detail, language and contextual changes therefore change the key.
6. Cache hits skip the dwell delay. Concurrent identical misses share one provider request. Each consumer can cancel independently. The final cancellation, a timeout, a reset or disposal cancels the shared token. The rolling rate limit counts new sends. Failed requests are never cached.
7. `ai/copilot.ts` consumes the official model response stream. `hover/markdownFormatter.ts` builds an untrusted native MarkdownString with escaped prose, short inline spans and a language-tagged example. The symbol comes from the editor. Ordinary signatures stay with IntelliSense. Native providers cannot inspect each other’s final rendered output, so a supported schema option type may still appear twice. The standard hover interface returns a completed response. Other IntelliSense providers run independently.

## Local evidence and presentation

The worker indexes declarations by name. It resolves the closest visible binding at each use, follows short receiver chains and recognizes selected TypeScript annotations. `context/meaning.ts` distinguishes a schema's definition and options arguments, Express callback parameters, model queries, and array and string receivers. The optional `meaning` field is a short label within the existing context budget. A boolean `trimEnabled` comes from the hovered string option itself. Directly reassigned bindings lose their origin evidence. The syntax tree stays local. Computed names, reassignments, custom wrappers and cross-file types can remain ambiguous or misleading.

Prompt hints, example checks and the compact `structured-v4` heading share this label. For ambiguous calls, the header falls back to the document language and syntactic role. Model prose is still fallible. The native hover keeps the symbol and role together, followed by escaped prose, an optional labeled code block and a provider credit. There are no custom colors, controls or separators.

## Adaptive examples

The provider-independent prompt requests a nullable example. The supported shapes are `io` (input and output), `beforeAfter` (two states), and `code` (a snippet). Short pairs fit on one line. Longer values receive separate labels. The parser also accepts legacy string examples. Invalid examples are discarded independently of the explanation. HoverLearn uses the document language for native code highlighting and never evaluates generated snippets. Examples normally use one to five lines, with a maximum of seven lines of 54 characters each. Validation covers structure and selected behavioral checks, not general semantic correctness.

## Provider boundary

`AIProvider` exposes an identity, an explicit authorization action, a synchronous noninteractive model lookup, change notifications and disposal. `Model` exposes stable identity, a display name and cancellable generation. A provider must own discovery, consent, transport, its own settings and translation to `ExplanationError`. Provider changes invalidate the cache. The service never calls Copilot directly.

Copilot stores an exact model ID in extension global state only after an explicit confirmation request succeeds and the user chooses to remember it. Activation and model availability events can restore that model without a generation request. Unknown permission blocks restoration. Denial clears the saved model. VS Code remains responsible for authorizing each request.

Only Copilot is implemented. The composition root selects it. For future providers, keep sign-in and request details in a new adapter and use VS Code secret storage for any required credentials. Never put secrets in the prompt, user settings or cache keys.

## Tests and latency

`npm test` uses the VS Code test CLI and Electron. The suites cover extraction, privacy, mocked Copilot access, cache and cancellation behavior, native selection results and coexistence with TypeScript IntelliSense. They neither authenticate to Copilot nor measure live model accuracy.

The latency suite runs six distinct TypeScript hovers twice per delay with `vscode.executeHoverProvider`. It logs `HOVER_TIMINGS_MS` for full provider dispatch and the HoverLearn handler. The first request includes parser startup. Repeats reuse the cache. The model simulator waits 180 ms per new request.

The phase records measure elapsed time in milliseconds. Context includes the worker round trip. AI time covers the shared model call through stream completion and excludes validation. Formatting covers Markdown construction. Total time runs from service entry through formatting and includes validation and remaining dwell. A cache hit still extracts context and formats the answer. Its total is the cache-hit latency. Concurrent callers observe the same model duration even if one arrived later.

A local run on macOS with VS Code 1.151.1 and the default 120 ms dwell measured median service times of 302.00 ms uncached and 5.16 ms cached. Median uncached extraction took 4.51 ms (19.73 ms on the first request), simulated generation took 180.93 ms and formatting took 0.076 ms. Median full dispatch was 304.5 ms uncached and 7 ms cached, compared with 303.5 ms and 3 ms on the prior build. Cache-hit times varied across runs. Six samples per path are insufficient to establish a speed trend. The 120 ms setting preserves a cancellation window and overlaps local parsing. These figures exclude the editor's own mouse dwell, final painting and real provider/network variability. Other providers can delay complete dispatch even when HoverLearn returns a cached answer immediately.

## Packaging

`npm run package` runs the compiler and VSCE. The allowlist in `.vscodeignore` includes compiled runtime modules, documentation, icon and the Babel parser entry point, manifest and license. Babel's type-only dependencies, development tools, sources, tests and source maps stay out of the archive. Check `npx vsce ls` and repeat the isolated install test when upgrading the parser.

## Legacy hover investigation (0.2.2)

The affected window ran a named profile whose extension registry and Installed view both identified 0.1.0. The default profile registered 0.2.1. The 0.2.0 and 0.2.1 CLI installation records both targeted the default profile. The host reactivated on JavaScript after reload and still used the named profile. Each installed build matched its own archive and used `out/extension.js`. Only the 0.1.0 renderer contained the prominent legacy heading. Updating the affected profile and reloading its host addresses the mismatch.

The answer cache is in-memory and is discarded on reload. The saved Copilot model ID contains no answers. Version 0.2.1 rejected malformed model responses without rendering them. It had no legacy UI fallback. Version 0.2.2 sends failed validation through the same formatter with a fixed safe message and never caches malformed content. Diagnostics records the last completed response in the running host, including cache hits and validation failures, without storing source or generated text.
