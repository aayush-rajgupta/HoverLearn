# HoverLearn privacy

## When code leaves the editor

Automatic explanations start disabled. Use **HoverLearn: Authorize AI Provider** to connect to GitHub Copilot. VS Code manages access. Each explicit authorization sends a short confirmation prompt containing no code. HoverLearn does not store a GitHub token or request an API key.

Once connected, **Explain Selection** explicitly requests an explanation of the selected code or the word at the cursor when nothing is selected. Choosing **Enable** also permits eligible hovers to send requests automatically in trusted workspaces. The automatic setting applies across projects. A hover provider can be invoked by VS Code or another extension for a visible document. The API does not reliably identify a physical mouse gesture. Use selection-only mode if you need direct control over each request.

## What is processed

- A local worker parses a bounded snapshot of the current editor document. It never searches your repository, reads dependency files, follows imports, or executes source.
- The model receives instructions, the language, symbol and syntactic role, a small code fragment or filtered selection, enclosing constructs, and relevant declaration or import evidence. A short label can describe the inferred use, such as an array method or schema option. Import evidence may include relative module specifiers. The default serialized context budget is 2,000 UTF-16 code units.
- HoverLearn does not attach files, repository contents, document URIs or absolute editor paths. A short expression can represent much of a tiny file. Explicit selections may cover all the code you selected.
- Comments and literal values are masked in normal snippets. Opting into hovers inside comments or strings allows a short text fragment around that target. Identifiers, structure, numeric values, library names and relevant module paths can still disclose sensitive information.
- GitHub Copilot processes the request through the VS Code Language Model API. Account policies, model availability, charges, retention and handling are governed by your provider and organization. Review [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) and organizational policy before use.

## Safeguards and limitations

HoverLearn requires a trusted workspace, allows supported languages only, and skips many sensitive filenames and directories, including `.env` variants, credential files, private keys and common cloud credential directories. It rejects detected secrets, including common token patterns, credential assignments, private key headers and authenticated connection strings. Detection can miss secrets and can also reject safe code. Keep automatic hovers off for sensitive work. Cancellation cannot recall a request that already reached a model.

The prompt marks code as untrusted. The model receives no tools. Responses appear as escaped text inside untrusted Markdown with HTML disabled. HoverLearn never runs generated code or edits your source. Model answers can be misleading. Verify them before acting.

## Storage and control

There is no extension telemetry or analytics service. Local diagnostics retain fixed error descriptions and the last completed response’s source category, validation result and phase durations in memory. They exclude source, prompts, generated answers and provider error bodies. VS Code and Copilot have their own logging and telemetry controls.

Explicit requests include the original selection in a local digest alongside the filtered prompt and mode. Only filtered context goes to the provider. One recent filtered result is reused for the same document revision and target until the extractor resets or goes idle.

Long answers open in native read-only text documents. Their randomly generated addresses contain no source or filenames. VS Code and other extensions can access open documents. Closing the tab removes it from view. Clearing the explanation cache does not close open tabs.

Answers live in a per-window memory cache with hashed keys. Entries expire on lookup or eviction. One local parser worker retains the most recent document index until replaced, cleared, or idle for 60 seconds. **Clear Explanation Cache** cancels work and clears these resources. **Disable** turns off automatic hover requests. **Authorize & Remember** saves only the model ID in local extension global state for this profile. Restoration checks availability and model permission without sending a prompt. VS Code enforces consent on actual requests and may prompt again if access changes. **This Window Only** clears the saved model on successful connection. **Forget Authorization** disconnects the current window and removes the saved choice for future windows. To revoke access across sessions, use VS Code's language model permissions. User settings persist.

Report problems privately to the maintainer without sending proprietary code or credentials. For unsafe Copilot output, contact [GitHub Copilot partners](mailto:copilot-partners@github.com) with a minimal sanitized reproduction.
