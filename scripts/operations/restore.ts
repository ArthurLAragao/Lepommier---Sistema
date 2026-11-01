import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import {
  checkExtensions,
  selectBackup,
  storage,
  storageLock,
  verifyMigrations,
  version,
} from './backup.js';
import {
  assertApplicationRole,
  connect,
  connectionArgs,
  credentials,
  jsonFile,
  localTarget,
  native,
  postgresTools,
  privateDirectory,
  refuse,
} from './safety.js';

export const restoreName = z.string().regex(/^pommier_restore_[a-z0-9_]{1,45}$/);
export function guardRestoreTarget(
  source: { database: string; port: string },
  adminRaw: string | undefined,
  name: string,
  confirmation: string,
) {
  const target = localTarget(adminRaw);
  restoreName.parse(name);
  if (confirmation !== name) refuse('CONFIRM_TARGET_REQUIRED');
  if (target.database !== 'postgres') refuse('RESTORE_ADMIN_DATABASE_REQUIRED');
  // Deliberately conservative across all loopback aliases and credentials.
  if (name === source.database) refuse('SOURCE_TARGET_COLLISION');
  return { ...target, database: name };
}
/** No DROP, --clean, overwrite or force path exists. A failed new DB stays quarantined. */
export async function restoreBackup(
  env: NodeJS.ProcessEnv,
  id: string,
  name: string,
  confirmation: string,
  signal?: AbortSignal,
) {
  const directory = await storage(env.BACKUP_DIRECTORY);
  return storageLock(directory, async () => {
    const selected = await selectBackup(env, id);
    const target = guardRestoreTarget(
      selected.manifest.source,
      env.RESTORE_ADMIN_DATABASE_URL,
      name,
      confirmation,
    );
    const admin = await connect(localTarget(env.RESTORE_ADMIN_DATABASE_URL));
    const jobId = randomUUID(),
      job = path.join(directory, `restore-${jobId}`);
    await privateDirectory(job, true);
    await jsonFile(path.join(job, 'attempt.json'), {
      jobId,
      backupId: id,
      targetDatabase: name,
      createdAt: new Date().toISOString(),
    });
    let created = false;
    try {
      const serverVersion = await version(admin);
      if (Math.floor(serverVersion / 10000) !== 17) refuse('PG_VERSION_INCOMPATIBLE');
      const tools = await postgresTools(
        env.PG_TOOLS_DIRECTORY,
        Math.max(serverVersion, selected.manifest.serverVersion),
      );
      const declaredMinor = Number(selected.manifest.toolVersion.split('.')[1]);
      if (Number(tools.version.split('.')[1]) < declaredMinor) refuse('PG_VERSION_INCOMPATIBLE');
      const owner = z
        .string()
        .regex(/^[a-z][a-z0-9_]{0,62}$/)
        .parse(env.RESTORE_OWNER_ROLE);
      await assertApplicationRole(admin, owner);
      if ((await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])).rowCount)
        refuse('RESTORE_TARGET_EXISTS');
      // name is strict ASCII allowlisted; no user-supplied SQL/role interpolation.
      // Keep database ownership with maintenance until session revocation commits.
      // The future application owner has no CONNECT grant during restoration.
      await admin.query(`CREATE DATABASE "${name}" TEMPLATE template0 ENCODING 'UTF8'`);
      created = true;
      await admin.query(`REVOKE CONNECT ON DATABASE "${name}" FROM PUBLIC`);
      const preparing = await connect(target);
      try {
        await preparing.query(`ALTER SCHEMA public OWNER TO "${owner}"`);
      } finally {
        await preparing.end();
      }
      await credentials(job, target, (pgEnv) =>
        native(
          tools.restore,
          [
            ...connectionArgs(target),
            '--dbname',
            name,
            '--role',
            owner,
            '--no-owner',
            '--no-privileges',
            '--exit-on-error',
            '--single-transaction',
            path.join(selected.directory, 'database.dump'),
          ],
          { env: pgEnv, ...(signal ? { signal } : {}) },
        ),
      );
      const restored = await connect(target);
      try {
        await checkExtensions(restored);
        await verifyMigrations(restored, selected.manifest.migrations);
        const invalid = await restored.query(
          'SELECT 1 FROM pg_index WHERE NOT indisvalid UNION ALL SELECT 1 FROM pg_constraint WHERE NOT convalidated LIMIT 1',
        );
        if (invalid.rowCount) refuse('RESTORE_INVALID_OBJECTS');
        await restored.query('BEGIN');
        await restored.query('SELECT id FROM public."InstallationState" WHERE id = 1 FOR UPDATE');
        const sessions = await restored.query(
          'UPDATE public."Session" SET "revokedAt" = CURRENT_TIMESTAMP WHERE "revokedAt" IS NULL',
        );
        await restored.query(
          'INSERT INTO public."AuditEvent" (id,"eventType","actorId","targetId","correlationId",metadata) VALUES ($1,$2,NULL,$3,$4,$5::jsonb)',
          [
            randomUUID(),
            'DATABASE_RESTORED',
            id,
            jobId,
            JSON.stringify({ method: 'isolated_local_restore', count: sessions.rowCount }),
          ],
        );
        await restored.query('COMMIT');
        // Ownership grants CONNECT only after every restored cookie is unusable.
        await admin.query(`ALTER DATABASE "${name}" OWNER TO "${owner}"`);
        await jsonFile(path.join(job, 'result.json'), {
          status: 'RESTORED_PENDING_ACCEPTANCE',
          jobId,
          backupId: id,
          targetDatabase: name,
          sessionsRevoked: sessions.rowCount,
          completedAt: new Date().toISOString(),
        });
      } finally {
        await restored.end();
      }
      return {
        jobId,
        backupId: id,
        targetDatabase: name,
        status: 'RESTORED_PENDING_ACCEPTANCE',
        sessions: 'ALL_REVOKED',
        publicConnect: 'REVOKED',
      };
    } catch (error) {
      let quarantined = !created;
      if (created)
        try {
          await admin.query(`ALTER DATABASE "${name}" ALLOW_CONNECTIONS false`);
          quarantined = true;
        } catch {
          /* explicitly report quarantine failure below */
        }
      await jsonFile(path.join(job, 'failure.json'), {
        status: 'FAILED',
        databaseCreated: created,
        quarantined,
        code:
          error instanceof Error && /^[A-Z_]{3,64}$/.test(error.message)
            ? error.message
            : 'RESTORE_FAILED',
      }).catch(() => {});
      if (!quarantined) refuse('RESTORE_QUARANTINE_FAILED');
      // Keep any partial target for explicit diagnosis. Never delete or repair it.
      throw error;
    } finally {
      await admin.end();
    }
  });
}
