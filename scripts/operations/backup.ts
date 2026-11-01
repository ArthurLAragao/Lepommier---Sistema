import { randomUUID } from 'node:crypto';
import { lstat, open, readFile, readdir, rename, rmdir, statfs, unlink } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  checkedDirectory,
  connect,
  connectionArgs,
  credentials,
  digest,
  jsonFile,
  jsonRead,
  localTarget,
  native,
  noLinks,
  postgresTools,
  privateDirectory,
  projectRoot,
  refuse,
  sha256,
} from './safety.js';

const migrationSchema = z
  .object({
    name: z.string().regex(/^\d{12}_[a-z_]+$/),
    checksum: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
const componentSchema = z
  .object({
    name: z.enum(['database.dump', 'recovery.json']),
    bytes: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export const manifestSchema = z
  .object({
    formatVersion: z.literal(1),
    status: z.literal('COMPLETE'),
    backupId: z.uuid(),
    createdAt: z.iso.datetime(),
    serverVersion: z.number().int().min(170000).max(179999),
    toolVersion: z.string().regex(/^17\.\d+$/),
    applicationVersion: z.string().max(40),
    applicationCommit: z
      .string()
      .regex(/^[a-f0-9]{40}$/)
      .nullable(),
    applicationDirty: z.boolean().nullable(),
    source: z
      .object({
        database: z.string().regex(/^[a-z][a-z0-9_]{0,62}$/),
        port: z.string().regex(/^\d{1,5}$/),
        host: z.enum(['127.0.0.1', 'localhost', '::1']),
      })
      .strict(),
    migrations: z.array(migrationSchema).min(2).max(100),
    components: z.array(componentSchema).length(2),
    uploads: z.literal('NONE_IMPLEMENTED'),
    encrypted: z.literal(false),
  })
  .strict();
export type Manifest = z.infer<typeof manifestSchema>;
const rootSchema = z.object({ formatVersion: z.literal(1), storageId: z.uuid() }).strict();
const backupName = /^backup-([0-9a-f-]{36})$/;
const incompleteName = /^incomplete-([0-9a-f-]{36})$/;

export async function initializeBackupDirectory(raw: string | undefined) {
  if (!raw || !path.isAbsolute(raw)) refuse('PRIVATE_DESTINATION_REQUIRED');
  // Check the parent first; do not traverse links or create outside the chosen parent.
  const target = path.resolve(raw);
  const parent = path.dirname(target);
  await noLinks(parent);
  const { isWithin } = await import('./safety.js');
  if (
    target === path.parse(target).root ||
    raw.startsWith('\\\\') ||
    isWithin(projectRoot, target) ||
    isWithin(target, projectRoot)
  )
    refuse('DESTINATION_REFUSED');
  if (path.basename(raw).startsWith('.')) refuse('DESTINATION_REFUSED');
  await privateDirectory(target, true); // exclusive mkdir: never claim an existing directory
  await jsonFile(path.join(target, 'storage.json'), { formatVersion: 1, storageId: randomUUID() });
  return { initialized: true };
}
export async function storage(raw: string | undefined) {
  const directory = await checkedDirectory(raw);
  rootSchema.parse(await jsonRead(path.join(directory, 'storage.json')));
  return directory;
}
export async function storageLock<T>(directory: string, action: () => Promise<T>) {
  const file = path.join(directory, 'operation.lock');
  try {
    await jsonFile(file, { operationId: randomUUID(), startedAt: new Date().toISOString() });
  } catch {
    return refuse('BACKUP_BUSY_OR_UNWRITABLE');
  }
  try {
    return await action();
  } finally {
    await unlink(file);
  }
}
export async function migrationFiles() {
  const directory = path.join(projectRoot, 'apps/api/prisma/migrations');
  const names = (await readdir(directory)).filter((n) => /^\d{12}_[a-z_]+$/.test(n)).sort();
  return Promise.all(
    names.map(async (name) => ({
      name,
      checksum: await sha256(path.join(directory, name, 'migration.sql')),
    })),
  );
}
export async function verifyMigrations(
  c: Awaited<ReturnType<typeof connect>>,
  expected?: Manifest['migrations'],
) {
  const rows = (
    await c.query<{ name: string; checksum: string; failed: boolean }>(
      'SELECT migration_name AS name, checksum, (finished_at IS NULL OR rolled_back_at IS NOT NULL) AS failed FROM public._prisma_migrations ORDER BY migration_name',
    )
  ).rows;
  const local = await migrationFiles();
  if (
    rows.length < 2 ||
    rows.some((r, i) => r.failed || r.name !== local[i]?.name || r.checksum !== local[i]?.checksum)
  )
    refuse('MIGRATION_MISMATCH');
  const result = rows.map(({ name, checksum }) => ({ name, checksum }));
  if (expected && JSON.stringify(result) !== JSON.stringify(expected)) refuse('MIGRATION_MISMATCH');
  return result;
}
export async function version(c: Awaited<ReturnType<typeof connect>>) {
  return Number(
    (await c.query<{ version: string }>("SELECT current_setting('server_version_num') AS version"))
      .rows[0]!.version,
  );
}
export async function checkExtensions(c: Awaited<ReturnType<typeof connect>>) {
  const extensions = (
    await c.query<{ extname: string }>('SELECT extname FROM pg_extension ORDER BY extname')
  ).rows;
  if (extensions.some((e) => e.extname !== 'plpgsql')) refuse('UNSUPPORTED_EXTENSION');
  // No filesystem upload feature currently exists. New asset implementations must
  // deliberately extend this format and its consistency policy before use.
}
export function requiredSpace(databaseBytes: bigint, reserveBytes: bigint) {
  if (databaseBytes < 0n || reserveBytes < 0n) refuse('INVALID_SPACE_BUDGET');
  return databaseBytes * 2n + 64n * 1024n * 1024n + reserveBytes;
}
export async function createBackup(env: NodeJS.ProcessEnv, signal?: AbortSignal) {
  const directory = await storage(env.BACKUP_DIRECTORY);
  const target = localTarget(env.DATABASE_URL);
  return storageLock(directory, async () => {
    const id = randomUUID(),
      createdAt = new Date().toISOString();
    const stage = path.join(directory, `incomplete-${id}`);
    await privateDirectory(stage, true);
    await jsonFile(path.join(stage, 'attempt.json'), {
      backupId: id,
      createdAt,
      status: 'IN_PROGRESS',
    });
    let c: Awaited<ReturnType<typeof connect>> | undefined;
    try {
      c = await connect(target);
      const serverVersion = await version(c);
      const tools = await postgresTools(env.PG_TOOLS_DIRECTORY, serverVersion);
      await checkExtensions(c);
      const size = BigInt(
        (
          await c.query<{ bytes: string }>(
            'SELECT pg_database_size(current_database())::text AS bytes',
          )
        ).rows[0]!.bytes,
      );
      const reserve = z.coerce
        .bigint()
        .min(0n)
        .max(10000000000000n)
        .parse(env.BACKUP_RESERVE_BYTES ?? '268435456');
      const disk = await statfs(directory, { bigint: true });
      if (disk.bavail * disk.bsize < requiredSpace(size, reserve)) refuse('INSUFFICIENT_STORAGE');
      await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      await c.query("SET LOCAL statement_timeout = '30s'");
      const snapshot = (await c.query<{ id: string }>('SELECT pg_export_snapshot() AS id')).rows[0]!
        .id;
      const migrations = await verifyMigrations(c);
      const file = path.join(stage, 'database.dump');
      await credentials(stage, target, (pgEnv) =>
        native(
          tools.dump,
          [
            ...connectionArgs(target),
            '--dbname',
            target.database,
            '--format=custom',
            '--compress=6',
            '--no-owner',
            '--no-privileges',
            '--lock-wait-timeout=5000',
            '--snapshot',
            snapshot,
            '--file',
            file,
          ],
          { env: pgEnv, ...(signal ? { signal } : {}) },
        ),
      );
      await c.query('COMMIT');
      await native(tools.restore, ['--list', file]);
      let applicationCommit: string | null = null;
      let applicationDirty: boolean | null = null;
      try {
        const s = (await native('git', ['rev-parse', 'HEAD'], { timeout: 5000 })).trim();
        if (/^[a-f0-9]{40}$/.test(s)) {
          applicationCommit = s;
          applicationDirty = Boolean(
            (await native('git', ['status', '--porcelain'], { timeout: 5000 })).trim(),
          );
        }
      } catch {
        /* packaged distribution may omit Git */
      }
      const pkg = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8')) as {
        version: string;
      };
      await jsonFile(path.join(stage, 'recovery.json'), {
        formatVersion: 1,
        nodeMajor: 24,
        postgresMajor: 17,
        businessTimezone: 'America/Fortaleza',
        deployment: 'same-origin-loopback',
        uploads: 'NONE_IMPLEMENTED',
        secretsExcluded: [
          'database_credentials',
          'environment_files',
          'installation_key',
          'recovery_credentials',
        ],
        restoreSessionPolicy: 'REVOKE_ALL_BEFORE_ACCESS',
      });
      const components = await Promise.all(
        (['database.dump', 'recovery.json'] as const).map(async (name) => ({
          name,
          bytes: (await lstat(path.join(stage, name))).size,
          sha256: await sha256(path.join(stage, name)),
        })),
      );
      const manifest = manifestSchema.parse({
        formatVersion: 1,
        status: 'COMPLETE',
        backupId: id,
        createdAt,
        serverVersion,
        toolVersion: tools.version,
        applicationVersion: pkg.version,
        applicationCommit,
        applicationDirty,
        source: { host: target.host, port: target.port, database: target.database },
        migrations,
        components,
        uploads: 'NONE_IMPLEMENTED',
        encrypted: false,
      });
      await jsonFile(path.join(stage, 'manifest.json'), manifest);
      await verifyBackup(stage, true);
      for (const name of ['database.dump', 'recovery.json', 'manifest.json']) {
        const handle = await open(path.join(stage, name), 'r+');
        try {
          await handle.sync();
        } finally {
          await handle.close();
        }
      }
      await unlink(path.join(stage, 'attempt.json'));
      await rename(stage, path.join(directory, `backup-${id}`));
      return { backupId: id, status: 'COMPLETE' as const, bytes: components[0]!.bytes };
    } catch (e) {
      await c?.query('ROLLBACK').catch(() => {});
      // No native error text, paths, connection strings or row contents.
      const code =
        e instanceof Error && /^[A-Z_]{3,64}$/.test(e.message) ? e.message : 'BACKUP_FAILED';
      await jsonFile(path.join(stage, 'failure.json'), {
        status: 'FAILED',
        code,
        failedAt: new Date().toISOString(),
      }).catch(() => {});
      throw e;
    } finally {
      await c?.end();
    }
  });
}
export async function verifyBackup(directory: string, staging = false) {
  await noLinks(directory);
  const m = manifestSchema.parse(await jsonRead(path.join(directory, 'manifest.json')));
  if (!staging && path.basename(directory) !== `backup-${m.backupId}`) refuse('BACKUP_ID_MISMATCH');
  if (new Set(m.components.map((c) => c.name)).size !== 2) refuse('MISSING_COMPONENT');
  for (const c of m.components) {
    const file = path.join(directory, c.name);
    await noLinks(file);
    if (
      !(await lstat(file)).isFile() ||
      (await lstat(file)).size !== c.bytes ||
      (await sha256(file)) !== c.sha256
    )
      refuse('BACKUP_HASH_MISMATCH');
  }
  const r = await jsonRead(path.join(directory, 'recovery.json'));
  if (
    digest(JSON.stringify(r)) !==
    digest(
      JSON.stringify({
        formatVersion: 1,
        nodeMajor: 24,
        postgresMajor: 17,
        businessTimezone: 'America/Fortaleza',
        deployment: 'same-origin-loopback',
        uploads: 'NONE_IMPLEMENTED',
        secretsExcluded: [
          'database_credentials',
          'environment_files',
          'installation_key',
          'recovery_credentials',
        ],
        restoreSessionPolicy: 'REVOKE_ALL_BEFORE_ACCESS',
      }),
    )
  )
    refuse('RECOVERY_METADATA_INVALID');
  return m;
}
export async function backupHistory(env: NodeJS.ProcessEnv) {
  const directory = await storage(env.BACKUP_DIRECTORY);
  const results: { backupId: string; status: string; createdAt?: string; code?: string }[] = [];
  for (const name of await readdir(directory)) {
    if (!backupName.test(name) && !incompleteName.test(name)) continue;
    try {
      if (backupName.test(name)) {
        const m = await verifyBackup(path.join(directory, name));
        results.push({ backupId: m.backupId, status: 'COMPLETE', createdAt: m.createdAt });
      } else {
        const attempt = z
          .object({
            backupId: z.uuid(),
            createdAt: z.iso.datetime(),
            status: z.literal('IN_PROGRESS'),
          })
          .parse(await jsonRead(path.join(directory, name, 'attempt.json')));
        let code: string | undefined;
        try {
          code = z
            .object({ code: z.string().regex(/^[A-Z_]{3,64}$/) })
            .parse(await jsonRead(path.join(directory, name, 'failure.json'))).code;
        } catch {
          /* interrupted attempts have no final diagnostic */
        }
        results.push({
          backupId: attempt.backupId,
          createdAt: attempt.createdAt,
          status: code ? 'FAILED' : 'INCOMPLETE',
          ...(code ? { code } : {}),
        });
      }
    } catch {
      results.push({ backupId: name.slice(name.indexOf('-') + 1), status: 'INVALID' });
    }
  }
  const busy = await lstat(path.join(directory, 'operation.lock')).then(
    () => true,
    () => false,
  );
  return {
    inProgressOrUnclearedLock: busy,
    attempts: results.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')),
  };
}
export function retentionSelection(
  backups: { backupId: string; createdAt: string }[],
  keep: number,
  weeks: number,
) {
  z.number().int().min(1).max(365).parse(keep);
  z.number().int().min(0).max(52).parse(weeks);
  const sorted = [...backups].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || a.backupId.localeCompare(b.backupId),
  );
  const retained = new Set(sorted.slice(0, keep).map((b) => b.backupId));
  const weekSet = new Set<number>();
  for (const b of sorted) {
    const week = Math.floor((Date.parse(b.createdAt) + 3 * 86400000) / (7 * 86400000));
    if (!weekSet.has(week) && weekSet.size < weeks) {
      weekSet.add(week);
      retained.add(b.backupId);
    }
  }
  return sorted.filter((b) => !retained.has(b.backupId)).map((b) => b.backupId);
}
export async function retainBackups(env: NodeJS.ProcessEnv, apply: boolean) {
  const directory = await storage(env.BACKUP_DIRECTORY);
  return storageLock(directory, async () => {
    const keep = z.coerce
      .number()
      .int()
      .min(1)
      .max(365)
      .parse(env.BACKUP_KEEP_LATEST ?? '14');
    const weeks = z.coerce
      .number()
      .int()
      .min(0)
      .max(52)
      .parse(env.BACKUP_KEEP_WEEKS ?? '4');
    const manifests: Manifest[] = [];
    for (const name of await readdir(directory))
      if (backupName.test(name)) {
        // A corrupt/unknown backup never authorizes deleting another backup.
        manifests.push(await verifyBackup(path.join(directory, name)));
      }
    const ids = retentionSelection(manifests, keep, weeks);
    for (const id of ids) {
      const dir = path.join(directory, `backup-${id}`);
      const names = (await readdir(dir)).sort();
      if (names.join(',') !== 'database.dump,manifest.json,recovery.json')
        refuse('RETENTION_UNEXPECTED_FILE');
    }
    if (apply)
      for (const id of ids) {
        const dir = path.join(directory, `backup-${id}`);
        await verifyBackup(dir);
        // Explicit allowlist only; no recursive deletion or arbitrary path input.
        for (const name of ['database.dump', 'recovery.json', 'manifest.json'])
          await unlink(path.join(dir, name));
        await rmdir(dir);
      }
    return { dryRun: !apply, selectedBackupIds: ids, retained: manifests.length - ids.length };
  });
}
export async function selectBackup(env: NodeJS.ProcessEnv, id: string) {
  z.uuid().parse(id);
  const directory = path.join(await storage(env.BACKUP_DIRECTORY), `backup-${id}`);
  return { directory, manifest: await verifyBackup(directory) };
}
