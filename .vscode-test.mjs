import { defineConfig } from '@vscode/test-cli';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
const local = '/Applications/Visual Studio Code.app/Contents/MacOS/Code';
const version = process.env.VSCODE_TEST_VERSION;
const executable = process.env.VSCODE_EXECUTABLE_PATH || (!version && existsSync(local) && local);
// Keep older editors from inheriting newer workbench state during compatibility runs.
const host = createHash('sha256')
  .update(executable || version || 'stable')
  .digest('hex')
  .slice(0, 12);
export default defineConfig({
  files: 'out/test/**/*.test.js',
  ...(executable
    ? { useInstallation: { fromPath: executable } }
    : { version: version || 'stable' }),
  launchArgs: [
    `--user-data-dir=${resolve('.vscode-test', 'profiles', host)}`,
    '--disable-extensions',
    '--disable-workspace-trust',
    '--skip-welcome',
    '--skip-release-notes',
    '--disable-telemetry',
  ],
  mocha: { ui: 'tdd', timeout: 15000 },
});
