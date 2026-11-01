import { spawn } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { localPreflight } from './local.js';
import { localSettings } from './local.js';
import { projectRoot, OperationError } from './safety.js';
import { rotatingLog } from './logs.js';

// Detached supervisor owns only one application, never a PostgreSQL cluster.
const s = await localSettings(process.env);
const runId = randomUUID(),
  state = path.join(s.directory, 'process.json');
const stop = path.join(s.directory, 'stop.json'),
  startLock = path.join(s.directory, 'start.lock');
const record = rotatingLog(s.directory);
try {
  await localPreflight(process.env);
} catch (error) {
  record(
    Buffer.from(
      JSON.stringify({
        event: 'startup_failed',
        code: error instanceof OperationError ? error.code : 'STARTUP_FAILED',
      }) + '\n',
    ),
  );
  if (existsSync(startLock)) unlinkSync(startLock);
  process.exit(1);
}
writeFileSync(
  state,
  JSON.stringify({
    pid: process.pid,
    runId,
    origin: s.origin,
    startedAt: new Date().toISOString(),
  }),
  { flag: 'wx', mode: 0o600 },
);
const child = spawn(process.execPath, ['--import', 'tsx', 'scripts/operations/managed-entry.ts'], {
  cwd: projectRoot,
  env: { ...process.env, NODE_ENV: 'production', NODE_OPTIONS: '' },
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
});
child.stdout!.on('data', record);
child.stderr!.on('data', record);
let stopping = false;
const timer = setInterval(() => {
  if (!existsSync(stop) || stopping) return;
  try {
    const command = JSON.parse(readFileSync(stop, 'utf8')) as { runId?: unknown };
    if (command.runId === runId) {
      stopping = true;
      child.send({ command: 'pommier-graceful-stop' });
    }
  } catch {
    /* malformed files cannot authorize process termination */
  }
}, 250);
let finished = false;
function finish(code: number | null) {
  if (finished) return;
  finished = true;
  clearInterval(timer);
  record(Buffer.from(JSON.stringify({ event: 'application_stopped', code }) + '\n'));
  for (const f of [state, stop, startLock]) if (existsSync(f)) unlinkSync(f);
  process.exitCode = code ?? 1;
}
child.on('error', () => {
  record(Buffer.from('{"event":"application_spawn_failed"}\n'));
  finish(1);
});
child.on('exit', finish);
