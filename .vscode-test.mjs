import { defineConfig } from '@vscode/test-cli';
import { existsSync } from 'node:fs';
const local = '/Applications/Visual Studio Code.app/Contents/MacOS/Code';
const version = process.env.VSCODE_TEST_VERSION;
const executable = process.env.VSCODE_EXECUTABLE_PATH || (!version && existsSync(local) && local);
export default defineConfig({
  files: 'out/test/**/*.test.js',
  ...(executable
    ? { useInstallation: { fromPath: executable } }
    : { version: version || 'stable' }),
  launchArgs: [
    '--disable-extensions',
    '--disable-workspace-trust',
    '--skip-welcome',
    '--skip-release-notes',
    '--disable-telemetry',
  ],
  mocha: { ui: 'tdd', timeout: 15000 },
});
