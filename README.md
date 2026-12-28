# HoverLearn

**1.2.0 preview** · Desktop VS Code 1.110+ · [MIT](LICENSE) · [Roadmap](ROADMAP.md) · [Contribute](CONTRIBUTING.md)

Understand unfamiliar JavaScript and TypeScript without leaving VS Code. Hover over a symbol for a short explanation alongside IntelliSense, or select a function to read a walkthrough beside your code.

![A Mongoose trim option explained with a whitespace example and native IntelliSense](resources/hover.png)

Both screenshots show earlier builds in VS Code with synthetic code and simulated answers. The current panel also has model controls.

## Install from source

This preview is distributed for private testing. There is no Marketplace installation step. With repository access, Git, Node.js 24 and npm, build the extension locally.

```sh
git clone https://github.com/shixamrawat/HoverLearn.git
cd HoverLearn
npm ci
npm run package
```

The build writes `hoverlearn-1.2.0.vsix` in the project root. If you already have a reviewed VSIX, start below.

## Get started

1. In desktop VS Code 1.110 or later, open Extensions → **…** → **Install from VSIX…** and choose `hoverlearn-1.2.0.vsix`.
2. Open a trusted JavaScript, JSX, TypeScript or TSX project. Open the Command Palette with ⇧⌘P on Mac or Ctrl+Shift+P on Windows and Linux. Run **HoverLearn: Get Started**.
3. Choose Ollama, GitHub Copilot, Gemini, Groq, OpenRouter, OpenAI or a custom OpenAI-compatible server. Follow the [provider guide](PROVIDERS.md). You can use an installed local Ollama model without a paid subscription or HoverLearn account.
4. Start with **Selection Only**. Select code and run **HoverLearn: Explain Selection**. For automatic explanations, run **HoverLearn: Enable**.

Explanations send filtered code to the selected model. Hosted services can retain data and charge for requests. Automatic hovers are off by default. Existing users keep their setting across upgrades and provider changes. Read [Privacy](PRIVACY.md) before using real projects.

## Configure selection-only use

Run **HoverLearn: Open Settings** or add these example values to your VS Code User Settings JSON. Adjust the exclusions to match your projects. Enter API keys only in the masked provider prompt.

```json
{
  "hoverlearn.enabled": false,
  "hoverlearn.excludedPaths": ["private", "src/billing"],
  "hoverlearn.dailyRequestLimit": 20,
  "hoverlearn.walkthroughView": "panel"
}
```

## Known limitations

**Provider switch warning.** If VS Code fails to delete the previous saved connection, switching can report an error yet activate the new model on restart. Both connections can remain in secret storage. Disable automatic hovers before switching and verify the provider after reloading. Revoke obsolete keys at the issuer.

- Filtering can miss sensitive information. Only explain code you can share. Loopback endpoints run on the extension host, which can be remote.
- AI answers can be plausible and wrong. Masked literals can hide thresholds. Check the original code before acting on advice.
- Model discovery can list incompatible models. After changing providers, reload other windows and verify the active provider in Diagnostics before sending code.
- Concurrent windows can undercount usage. Estimates omit some costs. See [usage controls](#beta-usage-controls).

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

## Explain Selection

Select an expression, line, block, function or class. Right-click and choose **HoverLearn: Explain Selection**, use the Command Palette, or use the platform shortcut. With an empty selection, put the cursor on a word.

| Platform          | Default shortcut          |
| ----------------- | ------------------------- |
| macOS             | Control+Period (`Ctrl+.`) |
| Windows and Linux | Ctrl+K, then Shift+H      |

On Windows and Linux, `Ctrl+.` remains available for Quick Fix. Other extensions and user bindings may override these defaults.

Short answers use the native hover. Larger selections open one reusable **HoverLearn** panel beside your editor. Follow the numbered execution steps, compare the example with the highlighted selection and check inputs, outputs and side effects. Line numbers refer to the original selection.

![HoverLearn walkthrough with highlighted source, execution steps and an input and output example](resources/walkthrough.png)

Choose **Overview**, **Guided** or **Detailed** to change the visible sections without another model request. Expand individual sections with Enter or Space. Copy the original code, explanation or example separately. **Retry** sends the original selection again and can use provider quota. **Cancel** keeps the previous answer. After editing the source, run Explain Selection again.

For a read-only text tab, set `hoverlearn.walkthroughView` to `text`. The default is `panel`.

Focus stays in the source editor. Use **View: Focus Next Editor Group** to navigate to the explanation with the keyboard.

Use **Cancel** in the progress notification to stop. Changing the selection, editing the file or switching editors also cancels pending work. **Retry** uses the same unchanged target. A retry may wait for provider backoff or the rolling minute limit. If the selection exceeds the context budget, select a smaller section. Content is never silently split across multiple requests.

For selection-only use, turn off **HoverLearn: Enabled** (`hoverlearn.enabled`) or run **HoverLearn: Disable**. Standard IntelliSense remains available. For automatic explanations a status bar message appears on a cache miss while VS Code waits for the result. Reducing the extra dwell may send more requests as you move the pointer.

## Customize keyboard shortcuts

Run **HoverLearn: Customize Keyboard Shortcuts** in the Command Palette. VS Code opens its Keyboard Shortcuts editor filtered to HoverLearn. Right-click a command and choose **Change Keybinding** or **Add Keybinding**, press the desired keys and confirm with Enter. Check the editor for conflicts before confirming.

Choose **Remove Keybinding** to unbind a shortcut or **Reset Keybinding** to restore its default. VS Code stores overrides in the current profile. HoverLearn leaves them unchanged across updates.

## Beta usage controls

From a walkthrough or the Command Palette, choose **Select Model** or **Select AI Provider**. Check the model and its plan before confirming. Copilot authorization can send a short probe. Cancel to keep the current connection.

Open **HoverLearn: AI Usage** to compare today and this month by provider and model. Each cache hit represents an avoided request. The dashboard separates reported tokens from estimates. See [pricing and gaps](PROVIDERS.md#usage-and-pricing).

Set `hoverlearn.dailyRequestLimit` or `hoverlearn.monthlyRequestLimit` in User Settings to stop new requests at a local cap. Zero disables that cap. Warnings start at `hoverlearn.usageWarningPercent` (80 by default). Concurrent windows can miss updates. Use provider billing controls for hard spending limits.

Want to help? Try a [starter task](CONTRIBUTING.md#starter-tasks) or report a problem with a synthetic sample. Read the [code of conduct](CODE_OF_CONDUCT.md) and [security reporting guide](SECURITY.md).

## Commands

All commands use the **HoverLearn** prefix.

| Command                          | Behavior                                                                                                                                      |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Get Started / Select AI Provider | Choose the service and model that receive your code.                                                                                          |
| Select Model                     | Choose a model on the current service.                                                                                                        |
| AI Usage                         | Inspect local activity and open limit settings.                                                                                               |
| Reset AI Usage                   | Confirm removal of history and restart local counters.                                                                                        |
| Test AI Provider                 | Confirm a short code-free request. Provider charges may apply.                                                                                |
| Authorize AI Provider            | Reconnect the selected provider. Copilot also offers a window-only grant.                                                                     |
| Diagnostics                      | Show the running version, extension folder name, provider, model, authorization, formatter, response metadata and sanitized errors in Output. |
| Forget Authorization             | Disconnect this window and remove the saved model. VS Code permissions remain unchanged.                                                      |
| Enable                           | Turn on automatic hovers or start authorization if needed.                                                                                    |
| Disable                          | Stop automatic requests and clear pending work. Explicit selections remain available while authorized.                                        |
| Explain Selection                | Explain the selection or cursor symbol in a hover, panel or text tab.                                                                         |
| Clear Explanation Cache          | Cancel work and release cached answers and local parsing state.                                                                               |
| Customize Keyboard Shortcuts     | Open the native Keyboard Shortcuts editor filtered to HoverLearn.                                                                             |
| Open Settings                    | Filter the Settings editor to HoverLearn.                                                                                                     |

## Settings

Search Settings for `@ext:shivamrawat.hoverlearn`. These are user-level settings. Prefix each key below with `hoverlearn.` in user settings JSON.

| Key                     | Default                                                          | Purpose                                                                                                                              |
| ----------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `enabled`               | `false`                                                          | Opt into automatic hovers in authorized windows.                                                                                     |
| `excludedPaths`         | `[]`                                                             | Block literal file or folder segments anywhere, ignoring case. For example, `["private", "src/billing", "client.ts"]`. No wildcards. |
| `languages`             | `javascript`, `typescript`, `javascriptreact`, `typescriptreact` | Restrict eligible languages, including selections.                                                                                   |
| `hoverDelay`            | `60`                                                             | Additional wait in ms for uncached automatic requests, from 0 to 3,000.                                                              |
| `detailLevel`           | `concise`                                                        | Choose `concise`, `balanced` or `detailed`.                                                                                          |
| `preferredModel`        | Empty                                                            | Choose when multiple Copilot models are available or set an exact model ID. Authorize again after changing this.                     |
| `cacheSize`             | `300`                                                            | Up to 2,000 answers in memory. Zero disables answer caching.                                                                         |
| `cacheExpiration`       | `30`                                                             | Lifetime in minutes, from 1 to 1,440.                                                                                                |
| `rateLimit`             | `10`                                                             | Per provider per window per rolling minute. One slot is reserved for selection. A limit of 1 disables new automatic requests.        |
| `maxContextSize`        | `2000`                                                           | Serialized code context in characters, from 300 to 8,000. Prompt instructions are additional.                                        |
| `walkthroughView`       | `panel`                                                          | Use `text` for the plain-text walkthrough.                                                                                           |
| `requestTimeout`        | `15000`                                                          | Model timeout in ms, from 1,000 to 60,000.                                                                                           |
| `includeKeywords`       | `true`                                                           | Allow language keywords.                                                                                                             |
| `includeComments`       | `false`                                                          | Allow a small comment excerpt when hovering a word inside it.                                                                        |
| `includeStringLiterals` | `false`                                                          | Allow a fragment when hovering text inside a literal.                                                                                |
| `dailyRequestLimit`     | `0`                                                              | Daily generation attempts. Zero disables the cap.                                                                                    |
| `monthlyRequestLimit`   | `0`                                                              | Monthly generation attempts. Zero disables the cap.                                                                                  |
| `usageWarningPercent`   | `80`                                                             | Percentage of a configured cap that triggers a warning.                                                                              |

## Upgrade and rollback

Keep the prior VSIX. Install the new file in the same profile and reload the window. Verify **HoverLearn: Diagnostics**. Before downgrading, disable automatic hovers, run **Forget Authorization**, install the prior reviewed VSIX in the same profile and reload. Older builds may lack provider support or privacy fixes. Native shortcut overrides remain in the profile.

## Troubleshooting

- **Provider setup** — Check the server, account and model in [the setup guide](PROVIDERS.md). Check available credits before retrying. For a slow local model, raise `hoverlearn.requestTimeout` up to 60 seconds.
- **Protected target** — Check exclusions and the file type. Try a complete expression away from credentials. Masked literals alone cannot be explained. If unrelated syntax breaks recovery, finish open strings or blocks. Large selections must fit alongside context. Reduce the selection before raising the limit.

- **Legacy hover after an upgrade** — Run **HoverLearn: Diagnostics** in the affected window. Check the running version and formatter against the expected build. This build uses `structured-v4`. The Extensions view is profile-specific. For a named profile, use `code --profile "PROFILE_NAME" --install-extension ./hoverlearn-1.2.0.vsix --force` with the exact existing profile name, then run **Developer: Reload Window**. An unqualified CLI version check may report a different profile. If Diagnostics is missing, check the profile's installed version first.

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

The [evaluation dataset](evaluation/cases.json) contains 66 synthetic cases. See the [scoring guide](evaluation/README.md) for the separate, user-initiated live review. The dataset lives in the source repository.

See [Architecture and testing](ARCHITECTURE.md), [Privacy](PRIVACY.md) and the [Changelog](CHANGELOG.md).

## Distribution

The VSIX can be shared privately. Marketplace publication requires separate approval. Before a future release, verify publisher ownership, license and support links, review the [VS Code publishing guide](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) and [Copilot extension guidance](https://code.visualstudio.com/api/extension-guides/ai/language-model#publishing-your-extension), increment the version, repeat the checks, and upload the reviewed VSIX through the publisher portal. Keep repository visibility private unless explicitly changed by the owner.

## Credits and license

Created by Shivam Rawat with AI-assisted development by **OpenAI Codex**. Distributed under the [MIT License](LICENSE). The included Babel parser carries its own MIT license.
