import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { z } from 'zod';
import { parseConfig } from '../../apps/api/src/config.js';
import {
  assertApplicationRole,
  connect,
  isWithin,
  jsonFile,
  jsonRead,
  localTarget,
  noLinks,
  privateDirectory,
  projectRoot,
  refuse,
} from './safety.js';
import { verifyMigrations } from './backup.js';

export const localStateSchema = z
  .object({
    pid: z.number().int().positive(),
    runId: z.uuid(),
    origin: z.string().url(),
    startedAt: z.iso.datetime(),
  })
  .strict();
export async function initializeLocalState(raw: string | undefined) {
  if (
    !raw ||
    !path.isAbsolute(raw) ||
    raw.startsWith('\\\\') ||
    raw === path.parse(raw).root ||
    isWithin(projectRoot, path.resolve(raw))
  )
    refuse('PRIVATE_STATE_DIRECTORY_REQUIRED');
  await noLinks(path.dirname(raw));
  await privateDirectory(raw, true);
  await jsonFile(path.join(raw, 'runtime.json'), {
    formatVersion: 1,
    kind: 'pommier_local_runtime',
  });
  return { initialized: true };
}
export async function localSettings(env: NodeJS.ProcessEnv, validateFiles = false) {
  const config = parseConfig({ ...env, NODE_ENV: 'production' });
  const directory = env.LOCAL_STATE_DIRECTORY;
  if (!directory || !path.isAbsolute(directory)) refuse('PRIVATE_STATE_DIRECTORY_REQUIRED');
  await noLinks(directory);
  const marker = z
    .object({ formatVersion: z.literal(1), kind: z.literal('pommier_local_runtime') })
    .strict();
  marker.parse(await jsonRead(path.join(directory, 'runtime.json')));
  const target = localTarget(config.DATABASE_URL);
  const origin = new URL(config.publicOrigin);
  if (
    origin.protocol !== 'http:' ||
    origin.port !== String(config.PORT) ||
    ![config.HOST, ...(config.HOST === '::1' ? ['[::1]', 'localhost'] : [])].includes(
      origin.hostname,
    )
  )
    refuse('LOCAL_ORIGIN_MISMATCH');
  const key = path.resolve(projectRoot, config.INSTALLATION_SECRET_FILE);
  const webRoot = path.resolve(projectRoot, config.WEB_DIST);
  if (isWithin(webRoot, key) || isWithin(webRoot, directory) || isWithin(projectRoot, directory))
    refuse('PRIVATE_STATE_DIRECTORY_REQUIRED');
  if (validateFiles) {
    await noLinks(key);
    if (
      !(await lstat(key)).isFile() ||
      !/^[A-Za-z0-9_-]{43}$/.test((await readFile(key, 'utf8')).trim())
    )
      refuse('INSTALLATION_FILE_REQUIRED');
    await noLinks(webRoot);
    await lstat(path.join(webRoot, 'index.html'));
  }
  return { config, directory, target, origin: config.publicOrigin };
}
export async function localPreflight(env: NodeJS.ProcessEnv) {
  const s = await localSettings(env, true);
  const c = await connect(s.target);
  try {
    const migrations = await verifyMigrations(c);
    const count = (await readdir(path.join(projectRoot, 'apps/api/prisma/migrations'))).filter(
      (n) => /^\d{12}_/.test(n),
    ).length;
    if (migrations.length !== count) refuse('MIGRATIONS_PENDING');
    await assertApplicationRole(c);
  } finally {
    await c.end();
  }
  return s;
}
export async function listening(host: string, port: number) {
  return new Promise<boolean>((resolve) => {
    const socket = net.createConnection({ host, port });
    const finish = (open: boolean) => {
      socket.destroy();
      resolve(open);
    };
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.setTimeout(1000, () => finish(false));
  });
}
export async function localHealth(origin: string) {
  for (const p of ['/', '/api/health/ready']) {
    const r = await fetch(origin + p, { signal: AbortSignal.timeout(2500) });
    await r.arrayBuffer();
    if (!r.ok || (p === '/' && !r.headers.get('content-security-policy')))
      refuse('APPLICATION_NOT_READY');
  }
}
