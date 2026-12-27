# HoverLearn

Get a short explanation of unfamiliar JavaScript or TypeScript directly in the VS Code hover. HoverLearn adds a compact explanation alongside IntelliSense. It leaves your source unchanged.

## What it explains

Consider a Mongoose schema with an email field.

```js
import { Schema } from 'mongoose';

const user = new Schema({
  email: { type: String, required: true, trim: true },
});
```

Hover over `trim`. A useful answer might look like this.

> `trim: boolean` · Mongoose · Schema option
>
> Removes leading and trailing whitespace when a string value is assigned.
>
> **Example**
>
> ```javascript
> " Shivam " → "Shivam"
> ```
>
> _HoverLearn · Copilot_

On `email.trim()` the target is a method call. HoverLearn sends different syntax and declaration evidence for each case. The example above illustrates the intended result. Actual answers vary and may be wrong. See the [Mongoose setter reference](<https://mongoosejs.com/docs/api/schemastring.html#SchemaString.prototype.trim()>).

The local parser checks how the name is used. For example, a field named `timestamps` in the schema definition and the `timestamps` option in the second argument do different jobs. HoverLearn also checks the receiver of `map()` and `populate()`, the constructor behind `new Map()`, and the callback that supplies Express `next`. When the implementation is unclear, the prompt asks the model to say so.

## When examples help

HoverLearn asks for one or two sentences on the effect of the code. A transformation can show input and output, a query can show how a result changes, and syntax can use a short highlighted snippet. Simple explanations can stand alone. The explanation and optional example come from one request. HoverLearn asks for synthetic data and never executes the example.

For example, when `populate("author")` finds a matching Mongoose document, the returned book can expose author details while the stored reference stays unchanged.

```javascript
// Before
book.author; // "u1"
// After
book.author; // { _id: "u1", name: "Mia" }
```

## Install and get started

1. Use desktop VS Code 1.110 or later with GitHub Copilot model access. Sign in to GitHub in VS Code. No separate API key is required.
2. Open Extensions, select the **…** menu, choose **Install from VSIX…**, and select `hoverlearn-0.4.1.vsix`. Alternatively, run `code --install-extension ./hoverlearn-0.4.1.vsix`.
3. Open a trusted JavaScript, TypeScript, JSX or TSX project. Run **HoverLearn: Authorize AI Provider** from the Command Palette (⇧⌘P on macOS or Ctrl+Shift+P on Windows and Linux). Choose **Authorize & Remember** to reuse the same Copilot model after restarts and in new trusted windows in this profile. Choose **This Window Only** to clear any saved choice and connect just for this session. Grant access if VS Code prompts.
4. Choose **Enable** to explain hovers automatically or **Selection Only** to send code only when you run **Explain Selection**. The automatic setting is saved globally.
5. Hover over a symbol or select a short expression and use the editor context menu. Keep the selection in place until the answer appears.

Explicit authorization uses one short request containing no source. Restoring the model sends no generation request. VS Code controls access and may request fresh consent if permission or sign-in changes. Explanations consume provider usage and share a filtered excerpt with Copilot. Read [Privacy](PRIVACY.md) before enabling HoverLearn on confidential projects.

## Explain Selection

Select an expression, line, block, function or class. Right-click and choose **HoverLearn: Explain Selection**, use the Command Palette, or use the platform shortcut. With an empty selection, put the cursor on a word.

| Platform          | Default shortcut          |
| ----------------- | ------------------------- |
| macOS             | Control+Period (`Ctrl+.`) |
| Windows and Linux | Ctrl+K, then Shift+H      |

On Windows and Linux, `Ctrl+.` remains available for Quick Fix. Other extensions and user bindings may override these defaults.

Short answers use the native hover. A block or longer selection opens a read-only **Explanation.txt** beside the source, with purpose, flow, syntax, inputs, outputs, side effects and an optional example. It stays open when the pointer moves. Close the tab when done. It is a snapshot and does not update after edits or persist across restarts.

Use **Cancel** in the progress notification to stop. Changing the selection, editing the file or switching editors also cancels pending work. **Retry** uses the same unchanged target. A retry may wait for provider backoff or the rolling minute limit. If the selection exceeds the context budget, select a smaller section. Content is never silently split across multiple requests.

For selection-only use, turn off **HoverLearn: Enabled** (`hoverlearn.enabled`) or run **HoverLearn: Disable**. Standard IntelliSense remains available. For automatic explanations a status bar message appears on a cache miss while VS Code waits for the result. Reducing the extra dwell may send more requests as you move the pointer.

## Customize keyboard shortcuts

Run **HoverLearn: Customize Keyboard Shortcuts** in the Command Palette. VS Code opens its Keyboard Shortcuts editor filtered to HoverLearn. Right-click a command and choose **Change Keybinding** or **Add Keybinding**, press the desired keys and confirm with Enter. Check the editor for conflicts before confirming.

Choose **Remove Keybinding** to unbind a shortcut or **Reset Keybinding** to restore its default. VS Code stores overrides in the current profile. HoverLearn leaves them unchanged across updates.

## Commands

All commands use the **HoverLearn** prefix.

| Command                      | Behavior                                                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Authorize AI Provider        | Connect once or remember a model across restarts.                                                                                      |
| Diagnostics                  | Show the running version, extension path, provider, model, authorization, formatter, response metadata and sanitized errors in Output. |
| Forget Authorization         | Disconnect this window and remove the saved model. VS Code permissions remain unchanged.                                               |
| Enable                       | Turn on automatic hovers or start authorization if needed.                                                                             |
| Disable                      | Stop automatic requests and clear pending work. Explicit selections remain available while authorized.                                 |
| Explain Selection            | Explain the selection or cursor symbol in a hover or read-only editor.                                                                 |
| Clear Explanation Cache      | Cancel work and release cached answers and local parsing state.                                                                        |
| Customize Keyboard Shortcuts | Open the native Keyboard Shortcuts editor filtered to HoverLearn.                                                                      |
| Open Settings                | Filter the Settings editor to HoverLearn.                                                                                              |

## Settings

Search Settings for `@ext:shivamrawat.hoverlearn`. These are user-level settings. Prefix each key below with `hoverlearn.` in user settings JSON.

| Key                     | Default                                                          | Purpose                                                                                                |
| ----------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `enabled`               | `false`                                                          | Opt into automatic hovers in authorized windows.                                                       |
| `languages`             | `javascript`, `typescript`, `javascriptreact`, `typescriptreact` | Restrict eligible languages, including selections.                                                     |
| `hoverDelay`            | `60`                                                             | Additional wait in ms for uncached automatic requests, from 0 to 3,000.                                |
| `detailLevel`           | `concise`                                                        | Choose `concise`, `balanced` or `detailed`.                                                            |
| `preferredModel`        | Empty                                                            | Use the first available Copilot model or enter an exact model ID. Authorize again after changing this. |
| `cacheSize`             | `300`                                                            | Up to 2,000 answers in memory. Zero disables answer caching.                                           |
| `cacheExpiration`       | `30`                                                             | Lifetime in minutes, from 1 to 1,440.                                                                  |
| `rateLimit`             | `10`                                                             | New explanations per rolling minute, from 1 to 60.                                                     |
| `maxContextSize`        | `2000`                                                           | Serialized code context in characters, from 300 to 8,000. Prompt instructions are additional.          |
| `requestTimeout`        | `15000`                                                          | Model timeout in ms, from 1,000 to 60,000.                                                             |
| `includeKeywords`       | `true`                                                           | Allow language keywords.                                                                               |
| `includeComments`       | `false`                                                          | Allow a small comment excerpt when hovering a word inside it.                                          |
| `includeStringLiterals` | `false`                                                          | Allow a fragment when hovering text inside a literal.                                                  |

## Troubleshooting

**Legacy hover after an upgrade** — Run **HoverLearn: Diagnostics** in the affected window. Check the running version and formatter against the expected build. This build uses `structured-v4`. The Extensions view is profile-specific. For a named profile, use `code --profile "PROFILE_NAME" --install-extension ./hoverlearn-0.4.1.vsix --force` with the exact existing profile name, then run **Developer: Reload Window**. An unqualified CLI version check may report a different profile. If Diagnostics is missing, check the profile's installed version first.

- **No AI section** — check the language status indicator, authorization for this window, automatic hover setting, supported language, workspace trust, and VS Code's own `editor.hover.enabled`. Regular IntelliSense remains available independently.
- **No matching model** — clear `preferredModel`, check that Copilot is available to your account and organization, and authorize again. An unavailable preferred model never silently falls back.
- **Some symbols have no answer** — the parser skips unsafe context, incomplete syntax it cannot parse, oversized selections, files over 262,144 UTF-16 code units, and files over 12,000 lines. Start with a single complete expression. For short explicit answers, keep VS Code hovers enabled.
- **Slow or intermittent answers** — check **Output → HoverLearn**. Automatic failures stay quiet. Network and timeout failures trigger a short pause. A blocked model pauses new requests for a minute. Run **HoverLearn: Diagnostics** after a hover to see extraction, AI request, formatting and total time. A cache hit skips the AI request and the extra dwell. Debug logging records elapsed handler time. VS Code's initial hover delay, other providers and network time can all affect perceived latency.

## Build and test from source

Use a current Node.js release compatible with the development tools (Node 22.13+ or 24 LTS recommended), npm, Git and VS Code.

```sh
npm ci
npm run check
npm test
npm run package
npm run test:vsix
```

The check script compiles strict TypeScript, runs ESLint and checks Prettier formatting. Tests run in an isolated Extension Development Host with simulated models. The runner uses the standard VS Code installation on macOS, accepts `VSCODE_EXECUTABLE_PATH`, or downloads a test build. The package command creates the VSIX locally. The final command installs it into a temporary VS Code profile and checks activation, commands and the bundled parser.

Press F5 to launch **Run HoverLearn**. For manual Copilot verification, authorize in that window, open the Mongoose example above, then compare `trim: true` with `' hello '.trim()`. Check that ordinary IntelliSense still appears, the explanation distinguishes a schema setter from a string method, and a repeated hover is fast. Try an Express route, a TypeScript declaration and selected code. Disable automatic explanations and confirm only standard hovers remain. Use synthetic examples.

The [evaluation dataset](evaluation/cases.json) contains 47 synthetic cases. See the [scoring guide](evaluation/README.md) for the separate, user-initiated live review. The dataset lives in the source repository.

See [Architecture and testing](ARCHITECTURE.md), [Privacy](PRIVACY.md) and the [Changelog](CHANGELOG.md).

## Distribution

The VSIX can be shared privately. Marketplace publication requires separate approval. Before a future release, verify publisher ownership, license and support links, review the [VS Code publishing guide](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) and [Copilot extension guidance](https://code.visualstudio.com/api/extension-guides/ai/language-model#publishing-your-extension), increment the version, repeat the checks, and upload the reviewed VSIX through the publisher portal. Keep repository visibility private unless explicitly changed by the owner.

## Credits and license

Created by Shivam Rawat with AI-assisted development by **OpenAI Codex**. Distributed under the [MIT License](LICENSE). The included Babel parser carries its own MIT license.
