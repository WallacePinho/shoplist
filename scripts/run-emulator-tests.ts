import { spawnSync } from 'node:child_process';

const environment = { ...process.env };

// Some editors export DEBUG globally. firebase-tools treats any value as a
// request for verbose Rules traces; over a complete suite, the Emulator UI
// trace buffer can grow beyond gRPC's response limit and stall an unrelated
// listener. The test command must be deterministic regardless of the shell.
delete environment.DEBUG;

const executable = process.platform === 'win32' ? 'firebase.cmd' : 'firebase';
const result = spawnSync(
  executable,
  [
    'emulators:exec',
    '--project',
    'shoplist-local',
    '--only',
    'auth,firestore',
    'npm run test:rules',
  ],
  {
    env: environment,
    stdio: 'inherit',
  },
);

if (result.error !== undefined) throw result.error;

process.exitCode = result.status ?? 1;
