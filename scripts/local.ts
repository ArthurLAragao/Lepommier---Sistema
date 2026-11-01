import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstat, unlink } from 'node:fs/promises';
import {
  initializeLocalState,
  listening,
  localHealth,
  localPreflight,
  localSettings,
  localStateSchema,
} from './operations/local.js';
import { jsonFile, jsonRead, OperationError, projectRoot, refuse } from './operations/safety.js';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function main() {
  if (process.versions.node.split('.')[0] !== '24') refuse('NODE_24_REQUIRED');
  const args = process.argv.slice(2);
  if (args.join(' ') === 'init --confirm-private-directory')
    return initializeLocalState(process.env.LOCAL_STATE_DIRECTORY);
  if (args.length !== 1 || !['start', 'stop', 'status'].includes(args[0]!))
    refuse('USAGE_REQUIRED');
  // Startup is strict; stopping an owned app must still work during a DB outage.
  const s =
    args[0] === 'start' ? await localPreflight(process.env) : await localSettings(process.env);
  const stateFile = path.join(s.directory, 'process.json');
  const exists = await lstat(stateFile).then(
    () => true,
    () => false,
  );
  const state = exists ? localStateSchema.parse(await jsonRead(stateFile)) : undefined;
  if (state && state.origin !== s.origin) refuse('RUNTIME_CONFIG_CHANGED');
  if (args[0] === 'stop') {
    if (!state) return { running: false, database: 'LEFT_RUNNING' };
    try {
      process.kill(state.pid, 0);
    } catch {
      return refuse('STALE_RUNTIME_STATE');
    }
    await jsonFile(path.join(s.directory, 'stop.json'), { runId: state.runId });
    for (let i = 0; i < 100; i++) {
      await wait(300);
      if (
        !(await lstat(stateFile).then(
          () => true,
          () => false,
        ))
      )
        return { running: false, database: 'LEFT_RUNNING', graceful: true };
    }
    refuse('GRACEFUL_STOP_PENDING');
  }
  if (args[0] === 'start' && !state) {
    if (await listening(s.config.HOST, s.config.PORT)) refuse('PORT_NOT_OWNED');
    // Atomic reservation is held before spawn; concurrent starts never launch twice.
    const lock = path.join(s.directory, 'start.lock');
    const startId = randomUUID();
    await jsonFile(lock, { runId: startId });
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', 'scripts/operations/local-worker.ts'],
      {
        cwd: projectRoot,
        env: { ...process.env, NODE_ENV: 'production', NODE_OPTIONS: '' },
        detached: true,
        windowsHide: true,
        stdio: 'ignore',
      },
    );
    try {
      await new Promise<void>((resolve, reject) => {
        child.once('spawn', resolve);
        child.once('error', reject);
      });
    } catch {
      if (((await jsonRead(lock)) as { runId: string }).runId === startId) await unlink(lock);
      refuse('APPLICATION_SPAWN_FAILED');
    }
    child.unref();
    for (let i = 0; i < 60; i++) {
      await wait(300);
      try {
        const owned = localStateSchema.parse(await jsonRead(stateFile));
        if (owned.pid !== child.pid || owned.origin !== s.origin) refuse('PORT_NOT_OWNED');
        process.kill(owned.pid, 0);
        await localHealth(s.origin);
        return { running: true, url: s.origin, database: 'READY', backups: 'CHECK_SEPARATELY' };
      } catch {
        /* bounded startup wait */
      }
    }
    refuse('STARTUP_FAILED_CHECK_PRIVATE_LOG');
  }
  if (!state) return { running: false, database: 'NOT_CHECKED', backups: 'CHECK_SEPARATELY' };
  try {
    process.kill(state.pid, 0);
  } catch {
    return refuse('STALE_RUNTIME_STATE');
  }
  await localHealth(s.origin);
  return { running: true, url: s.origin, database: 'READY', backups: 'CHECK_SEPARATELY' };
}
main()
  .then((result) => process.stdout.write(JSON.stringify(result, null, 2) + '\n'))
  .catch((error) => {
    process.stderr.write(
      JSON.stringify({
        status: 'FAILED',
        code: error instanceof OperationError ? error.code : 'LOCAL_OPERATION_FAILED',
        message:
          'Confira a configuração e o registro privado de inicialização. Nenhuma credencial foi exibida.',
      }) + '\n',
    );
    process.exitCode = 1;
  });
