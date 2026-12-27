// VSCE uses SOURCE_DATE_EPOCH to sort entries and normalize ZIP timestamps.
import { execFileSync } from 'node:child_process';
execFileSync(
  process.execPath,
  ['node_modules/@vscode/vsce/vsce', 'package', '--githubBranch', 'main', ...process.argv.slice(2)],
  {
    env: { ...process.env, TZ: 'UTC', SOURCE_DATE_EPOCH: '946684800' },
    stdio: 'inherit',
  },
);
