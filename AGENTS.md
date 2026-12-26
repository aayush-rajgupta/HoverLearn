# HoverLearn contributor instructions

- Keep the user's configured Git identity as primary author and committer. Never substitute a bot identity for either field.
- For every commit that Codex contributes to, use a meaningful Conventional Commit subject, followed by a blank line and this exact trailer at the end of the message.

  ```text
  Co-authored-by: Codex <267193182+codex@users.noreply.github.com>
  ```

- Run relevant tests and checks before committing. Keep changes atomic. Never include credentials, environment files, or sensitive data.
- Push completed milestones to the private `shixamrawat/HoverLearn` repository on `main` under the user's standing authorization. Check the remote identity and privacy before pushing.
- After each push, verify the GitHub commit's primary author and committer and inspect the GitHub GraphQL `Commit.authors` list for login `codex`. Report any attribution mismatch honestly. A trailer alone does not prove GitHub account recognition.
- Do not force-push, amend published commits, rewrite pushed history, make the repository public, or publish to the Marketplace without explicit permission.
- Keep the OpenAI Codex development acknowledgment in the README.

## Engineering checks

Run `npm run check` and `npm test` before feature commits. Use simulated AI providers in automated tests. Keep live Copilot authorization user-initiated and distinguish manual verification from automated checks. For releases run `npm run package` and inspect the resulting VSIX, including the parser and its license.
