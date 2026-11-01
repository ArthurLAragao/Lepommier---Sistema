import { randomBytes, randomUUID } from 'node:crypto';
import {
  chmod,
  cp,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  symlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { customerCreateSchema, marketingSchema, nameKey, reportQuery } from '@pommier/shared';
import {
  backupHistory,
  createBackup,
  initializeBackupDirectory,
  retainBackups,
  selectBackup,
  storageLock,
  verifyMigrations,
} from '../../../scripts/operations/backup.js';
import { restoreBackup } from '../../../scripts/operations/restore.js';
import {
  assertApplicationRole,
  connect,
  jsonRead,
  localTarget,
  native,
  sha256,
} from '../../../scripts/operations/safety.js';
import { createDatabase } from '../src/database.js';
import { AuthService, type Principal } from '../src/auth/service.js';
import { RegistryService } from '../src/registry/service.js';
import { CashService } from '../src/cash/service.js';
import { InventoryService } from '../src/inventory/service.js';
import { ReportingService } from '../src/reports/service.js';
import { freshDatabase } from './database.js';
import { seedReportScenario } from './report-scenario.js';

let source: Awaited<ReturnType<typeof freshDatabase>>,
  restored: ReturnType<typeof createDatabase>,
  scenario: Awaited<ReturnType<typeof seedReportScenario>>,
  principal: Principal;
const timeline = { now: new Date('2026-10-13T18:00:00Z') };
const password = randomBytes(24).toString('base64url'),
  secret = randomBytes(32).toString('base64url');
let env: NodeJS.ProcessEnv,
  backupId = '',
  backupPath = '',
  ownerRole = '',
  restoreUrl = '',
  oldToken = '';
const requestId = 'synthetic-recovery-rehearsal';
let baseline: Awaited<ReturnType<typeof fingerprints>>;
const query = reportQuery.parse({ from: '2026-10-14', to: '2026-10-15' });

/** Hashes stay in isolated test memory; never return rows/password hashes to output. */
async function fingerprints(raw: string) {
  const c = await connect(localTarget(raw));
  try {
    const tables = (
      await c.query<{ tablename: string }>(
        "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
      )
    ).rows;
    const result: Record<string, { count: number; hash: string }> = {};
    for (const { tablename } of tables) {
      if (['Session', 'AuditEvent'].includes(tablename)) continue; // intentional restore maintenance
      if (!/^[A-Za-z_]+$/.test(tablename)) throw Error('Unexpected table');
      const rows = (
        await c.query<{ row: string }>(
          `SELECT row_to_json(t)::text AS row FROM public."${tablename}" t ORDER BY row_to_json(t)::text`,
        )
      ).rows;
      const { createHash } = await import('node:crypto');
      result[tablename] = {
        count: rows.length,
        hash: createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
      };
    }
    return result;
  } finally {
    await c.end();
  }
}
beforeAll(async () => {
  if (!process.env.RECOVERY_TEST_DIRECTORY || !process.env.PG_TOOLS_DIRECTORY)
    throw Error(
      'Recovery verification requires documented isolated storage and PostgreSQL 17 tools; do not skip this gate.',
    );
  source = await freshDatabase();
  const auth = new AuthService(source.client, () => timeline.now, secret);
  await auth.setup(
    {
      loginIdentifier: 'recovery-owner',
      displayName: 'Synthetic recovery owner',
      password,
      installationSecret: secret,
    },
    requestId,
  );
  const login = await auth.login('recovery-owner', password, undefined, requestId);
  oldToken = login.token;
  const session = await auth.session(login.token);
  principal = { userId: session.userId, sessionId: session.id };
  scenario = await seedReportScenario(source.client, principal, timeline);
  for (const role of ['MANAGER', 'CASHIER', 'PRODUCTION'] as const)
    await auth.create(
      principal,
      {
        loginIdentifier: 'recovery-' + role.toLowerCase(),
        displayName: 'Synthetic recovery ' + role,
        password,
        role,
      },
      requestId,
    );
  const registry = new RegistryService(auth, () => timeline.now);
  const customer = await registry.createCustomer(
    principal,
    customerCreateSchema.parse({ name: 'Synthetic retained recovery customer' }),
    requestId,
  );
  await registry.marketing(
    principal,
    customer.customer.id,
    marketingSchema.parse({
      version: 1,
      state: 'OPTED_IN',
      source: 'IN_PERSON',
      reason: 'CUSTOMER_REQUEST',
    }),
    requestId,
  );
  await registry.marketing(
    principal,
    customer.customer.id,
    marketingSchema.parse({
      version: 2,
      state: 'OPTED_OUT',
      source: 'CUSTOMER_REQUEST',
      reason: 'CUSTOMER_REQUEST',
    }),
    requestId,
  );
  await new CashService(auth, () => timeline.now).review(
    principal,
    randomUUID(),
    {
      sessionId: scenario.session1,
      reviewVersion: 0,
      decision: 'NEEDS_ATTENTION',
      note: 'Synthetic shortage review preserved',
    },
    requestId,
  );
  const parent = path.resolve(process.env.RECOVERY_TEST_DIRECTORY);
  await mkdir(parent, { recursive: true });
  const directory = path.join(parent, 'recovery-' + randomUUID());
  await initializeBackupDirectory(directory);
  const adminUrl = new URL(source.url);
  adminUrl.pathname = '/postgres';
  const c = await connect(localTarget(adminUrl.toString()));
  ownerRole = 'recovery_app_' + randomUUID().replaceAll('-', '').slice(0, 12);
  try {
    await c.query(`CREATE ROLE "${ownerRole}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE`);
  } finally {
    await c.end();
  }
  env = {
    ...process.env,
    DATABASE_URL: source.url,
    BACKUP_DIRECTORY: directory,
    RESTORE_ADMIN_DATABASE_URL: adminUrl.toString(),
    RESTORE_OWNER_ROLE: ownerRole,
  };
  baseline = await fingerprints(source.url);
}, 60000);
afterAll(async () => {
  await restored?.close();
  await source?.connection.close();
});

describe('Phase 8 real backup and isolated recovery', () => {
  it('01. creates a real custom archive, complete manifest and hashes without environment credentials', async () => {
    const result = await createBackup(env);
    backupId = result.backupId;
    const b = await selectBackup(env, backupId);
    backupPath = b.directory;
    expect(b.manifest.migrations).toHaveLength(8);
    expect(result.bytes).toBeGreaterThan(1000);
    for (const c of b.manifest.components)
      expect(await sha256(path.join(b.directory, c.name))).toBe(c.sha256);
    const metadata = await readFile(path.join(b.directory, 'manifest.json'), 'utf8');
    expect(metadata).not.toContain(password);
    expect(metadata).not.toContain(secret);
    expect(metadata).not.toContain(localTarget(source.url).password);
    expect((await backupHistory(env)).attempts[0]!.status).toBe('COMPLETE');
    expect(await fingerprints(source.url)).toEqual(baseline);
  }, 30000);
  it('02. missing and incompatible tools fail with no usable completed backup', async () => {
    await expect(
      createBackup({ ...env, PG_TOOLS_DIRECTORY: path.join(env.BACKUP_DIRECTORY!, 'missing') }),
    ).rejects.toThrow();
    const toolDir = path.join(env.BACKUP_DIRECTORY!, 'incompatible-tools');
    await mkdir(toolDir);
    // A genuine different PostgreSQL executable cannot impersonate pg_dump.
    const pgCtl = path.join(
      process.env.PG_TOOLS_DIRECTORY!,
      'pg_ctl' + (process.platform === 'win32' ? '.exe' : ''),
    );
    await cp(pgCtl, path.join(toolDir, 'pg_dump' + (process.platform === 'win32' ? '.exe' : '')));
    await expect(createBackup({ ...env, PG_TOOLS_DIRECTORY: toolDir })).rejects.toThrow();
    expect((await backupHistory(env)).attempts.filter((a) => a.status === 'COMPLETE')).toHaveLength(
      1,
    );
  }, 30000);
  it('03. invalid/unwritable destination and insufficient-space preflight fail safely', async () => {
    await expect(
      initializeBackupDirectory(path.join(process.cwd(), 'apps/web/dist/backup')),
    ).rejects.toThrow();
    await expect(
      createBackup({ ...env, BACKUP_DIRECTORY: path.join(env.BACKUP_DIRECTORY!, 'absent') }),
    ).rejects.toThrow();
    const file = path.join(env.BACKUP_DIRECTORY!, 'not-a-directory');
    await writeFile(file, 'synthetic');
    await expect(initializeBackupDirectory(file)).rejects.toThrow();
    await expect(createBackup({ ...env, BACKUP_RESERVE_BYTES: '10000000000000' })).rejects.toThrow(
      'INSUFFICIENT_STORAGE',
    );
    expect((await backupHistory(env)).attempts.filter((a) => a.status === 'COMPLETE')).toHaveLength(
      1,
    );
  }, 30000);
  it('04. concurrent operation is refused rather than writing two archives', async () => {
    await storageLock(env.BACKUP_DIRECTORY!, async () => {
      await expect(createBackup(env)).rejects.toThrow('BACKUP_BUSY_OR_UNWRITABLE');
      expect((await backupHistory(env)).inProgressOrUnclearedLock).toBe(true);
    });
  });
  it('05. interrupted backup stays incomplete and removes temporary credentials', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(createBackup(env, controller.signal)).rejects.toThrow('INTERRUPTED');
    for (const dir of await readdir(env.BACKUP_DIRECTORY!))
      if (dir.startsWith('incomplete-')) {
        expect(
          (await readdir(path.join(env.BACKUP_DIRECTORY!, dir))).some((n) =>
            n.startsWith('credential-'),
          ),
        ).toBe(false);
      }
    expect((await backupHistory(env)).attempts.some((a) => a.status === 'FAILED')).toBe(true);
  }, 30000);
  it('06. native pg_dump nonzero exit never becomes a successful backup', async () => {
    const locker = await connect(localTarget(source.url));
    try {
      await locker.query('BEGIN');
      await locker.query('LOCK TABLE public."Customer" IN ACCESS EXCLUSIVE MODE');
      await expect(createBackup(env)).rejects.toThrow('TOOL_FAILED');
    } finally {
      await locker.query('ROLLBACK');
      await locker.end();
    }
    expect((await backupHistory(env)).attempts.filter((a) => a.status === 'COMPLETE')).toHaveLength(
      1,
    );
  }, 30000);
  it('07. corruption, missing manifest/component and unsupported format are rejected', async () => {
    const dump = path.join(backupPath, 'database.dump');
    const bytes = await readFile(dump);
    const altered = Buffer.from(bytes);
    altered[20] = (altered[20]! + 1) % 256;
    try {
      await writeFile(dump, altered);
      await expect(selectBackup(env, backupId)).rejects.toThrow('BACKUP_HASH_MISMATCH');
    } finally {
      await writeFile(dump, bytes);
    }
    const mf = path.join(backupPath, 'manifest.json'),
      original = await readFile(mf);
    try {
      const m = JSON.parse(original.toString());
      m.formatVersion = 99;
      await writeFile(mf, JSON.stringify(m));
      await expect(selectBackup(env, backupId)).rejects.toThrow();
    } finally {
      await writeFile(mf, original);
    }
    for (const name of ['manifest.json', 'recovery.json']) {
      const f = path.join(backupPath, name);
      await rename(f, f + '.hold');
      try {
        await expect(selectBackup(env, backupId)).rejects.toThrow();
      } finally {
        await rename(f + '.hold', f);
      }
    }
  });
  it('08. real restore preserves all business fingerprints, relations, migration history and old audit', async () => {
    const name = 'pommier_restore_' + randomUUID().replaceAll('-', '').slice(0, 14);
    const result = await restoreBackup(env, backupId, name, name);
    expect(result.status).toBe('RESTORED_PENDING_ACCEPTANCE');
    const u = new URL(source.url);
    u.pathname = '/' + name;
    restoreUrl = u.toString();
    restored = createDatabase(restoreUrl);
    expect(await fingerprints(restoreUrl)).toEqual(baseline);
    const c = await connect(localTarget(restoreUrl));
    try {
      expect(await verifyMigrations(c)).toHaveLength(8);
    } finally {
      await c.end();
    }
    const old = await source.client.auditEvent.findMany({ orderBy: { id: 'asc' } });
    expect(
      await restored.client!.auditEvent.findMany({
        where: { eventType: { not: 'DATABASE_RESTORED' } },
        orderBy: { id: 'asc' },
      }),
    ).toEqual(old);
    expect(
      await restored.client!.auditEvent.count({ where: { eventType: 'DATABASE_RESTORED' } }),
    ).toBe(1);
    expect(await fingerprints(source.url)).toEqual(baseline);
  }, 30000);
  it('09. restored sessions are revoked, passwords work, roles and permanent setup closure survive', async () => {
    const auth = new AuthService(restored.client!, () => timeline.now, secret);
    expect(await auth.state()).toEqual({ initialized: true, setupAvailable: false });
    await expect(auth.session(oldToken)).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    expect(await restored.client!.session.count({ where: { revokedAt: null } })).toBe(0);
    const login = await auth.login('recovery-owner', password, undefined, requestId);
    const s = await auth.session(login.token);
    principal = { userId: s.userId, sessionId: s.id };
    expect(
      (await restored.client!.user.findMany({ select: { role: true } })).map((r) => r.role).sort(),
    ).toEqual(['CASHIER', 'MANAGER', 'OWNER', 'PRODUCTION']);
    expect(
      await restored.client!.customer.count({
        where: { anonymizedAt: { not: null }, phone: null, email: null, notes: null },
      }),
    ).toBe(1);
    expect(await restored.client!.marketingPreferenceEvent.count()).toBeGreaterThanOrEqual(3);
  });
  it('10. restored inventory/cash reconciliation and independently defined report totals match', async () => {
    const auth = new AuthService(restored.client!, () => timeline.now, secret);
    const stock = new InventoryService(auth, () => timeline.now),
      cash = new CashService(auth, () => timeline.now);
    for (const product of [scenario.a, scenario.b, scenario.zero])
      expect((await stock.reconcile(principal, product.id, requestId)).consistent).toBe(true);
    for (const id of [scenario.session1, scenario.session2])
      expect((await cash.reconcile(principal, id, requestId)).consistent).toBe(true);
    const table = await new ReportingService(auth, () => timeline.now).table(
      principal,
      'daily',
      query,
    );
    expect(table.items.find((r) => r.cells.day === '2026-10-14')!.cells).toMatchObject({
      fulfilled: '3',
      gross: '5000',
      discount: '200',
      net: '4800',
      received: '6800',
      refunded: '2000',
    });
    expect((await cash.sources(restored.client!, scenario.session1)).totals.expectedCents).toBe(
      '12000',
    );
    expect((await cash.sources(restored.client!, scenario.session2)).totals.expectedCents).toBe(
      '3200',
    );
  });
  it('11. restored constraints and append-only/permanent-closure triggers remain active', async () => {
    await expect(
      restored.client!.$executeRaw`UPDATE "AuditEvent" SET metadata='{}'::jsonb`,
    ).rejects.toThrow();
    await expect(
      restored.client!.$executeRaw`UPDATE "InstallationState" SET "initializedAt"=NULL WHERE id=1`,
    ).rejects.toThrow();
    await expect(
      restored.client!.$executeRaw`UPDATE "InventoryMovement" SET quantity=quantity+1`,
    ).rejects.toThrow();
    await expect(restored.client!.$executeRaw`DELETE FROM "Payment"`).rejects.toThrow();
    await expect(
      restored.client!.$executeRaw`UPDATE "CashClosing" SET "countedCents"="countedCents"+1`,
    ).rejects.toThrow();
    await expect(
      restored.client!.$executeRaw`UPDATE "Product" SET "sellingPriceCents"=-1`,
    ).rejects.toThrow();
  });
  it('12. sequence allocation continues after restore without colliding or rewriting history', async () => {
    const highest = await restored.client!.customer.aggregate({
      _max: { registrationNumber: true },
    });
    const record = await restored.client!.customer.create({
      data: {
        name: 'Synthetic post-restore sequence',
        nameKey: nameKey('Synthetic post-restore sequence'),
      },
    });
    expect(record.registrationNumber).toBeGreaterThan(highest._max.registrationNumber!);
    const originalOrders = await restored.client!.order.count();
    expect(originalOrders).toBeGreaterThan(5);
    expect(await fingerprints(source.url)).toEqual(baseline);
  });
  it('13. existing targets, protected names and alias collisions never overwrite', async () => {
    const name = localTarget(restoreUrl).database;
    await expect(restoreBackup(env, backupId, name, name)).rejects.toThrow('RESTORE_TARGET_EXISTS');
    await expect(
      restoreBackup(env, backupId, 'le_pommier_manual', 'le_pommier_manual'),
    ).rejects.toThrow();
    expect(await fingerprints(source.url)).toEqual(baseline);
  });
  it('14. a valid-hash invalid archive fails restore and retains only a quarantined new DB', async () => {
    const dump = path.join(backupPath, 'database.dump'),
      mf = path.join(backupPath, 'manifest.json');
    const original = await readFile(dump),
      manifest = await readFile(mf);
    const name = 'pommier_restore_failed_' + randomUUID().replaceAll('-', '').slice(0, 8);
    try {
      await writeFile(dump, 'synthetic invalid archive');
      const m = JSON.parse(manifest.toString());
      m.components[0].bytes = (await lstat(dump)).size;
      m.components[0].sha256 = await sha256(dump);
      await writeFile(mf, JSON.stringify(m));
      await expect(restoreBackup(env, backupId, name, name)).rejects.toThrow('TOOL_FAILED');
      const c = await connect(localTarget(env.RESTORE_ADMIN_DATABASE_URL));
      try {
        expect(
          (await c.query('SELECT datallowconn FROM pg_database WHERE datname=$1', [name])).rows,
        ).toEqual([{ datallowconn: false }]);
      } finally {
        await c.end();
      }
    } finally {
      await writeFile(dump, original);
      await writeFile(mf, manifest);
    }
    expect(await fingerprints(source.url)).toEqual(baseline);
  }, 30000);
  it('15. retention is explicit, keeps the sole successful copy and ignores unrelated/incomplete files', async () => {
    const unrelated = path.join(env.BACKUP_DIRECTORY!, 'unrelated.txt');
    await writeFile(unrelated, 'preserved synthetic marker');
    const result = await retainBackups(
      { ...env, BACKUP_KEEP_LATEST: '1', BACKUP_KEEP_WEEKS: '0' },
      true,
    );
    expect(result.selectedBackupIds).toEqual([]);
    expect(await readFile(unrelated, 'utf8')).toBe('preserved synthetic marker');
    expect((await backupHistory(env)).attempts.filter((a) => a.status === 'COMPLETE')).toHaveLength(
      1,
    );
    const marker = await jsonRead(path.join(env.BACKUP_DIRECTORY!, 'storage.json'));
    expect(marker).toHaveProperty('storageId');
    expect((await readdir(env.BACKUP_DIRECTORY!)).some((n) => n.startsWith('incomplete-'))).toBe(
      true,
    );
  });
  it('16. credential files are cleaned after every tested success/failure', async () => {
    for (const dir of await readdir(env.BACKUP_DIRECTORY!)) {
      const p = path.join(env.BACKUP_DIRECTORY!, dir);
      if ((await lstat(p)).isDirectory())
        expect((await readdir(p)).filter((n) => n.startsWith('credential-'))).toEqual([]);
    }
    expect(await fingerprints(source.url)).toEqual(baseline);
  });
  it('17. link/junction destinations cannot redirect storage outside its selected boundary', async () => {
    const linked = path.join(path.dirname(env.BACKUP_DIRECTORY!), 'linked-' + randomUUID());
    await symlink(env.BACKUP_DIRECTORY!, linked, process.platform === 'win32' ? 'junction' : 'dir');
    await expect(createBackup({ ...env, BACKUP_DIRECTORY: linked })).rejects.toThrow(
      'LINK_REFUSED',
    );
    await expect(initializeBackupDirectory(path.join(linked, 'nested'))).rejects.toThrow(
      'LINK_REFUSED',
    );
  });
  it('18. actual filesystem write denial is reported without deleting the last good copy', async () => {
    const readOnly = path.join(path.dirname(env.BACKUP_DIRECTORY!), 'unwritable-' + randomUUID());
    await initializeBackupDirectory(readOnly);
    let sid = '';
    if (process.platform === 'win32') {
      sid = (await native('whoami.exe', ['/user', '/fo', 'csv', '/nh'])).match(
        /S-1-5-\d+(?:-\d+)+/,
      )![0];
      await native('icacls.exe', [readOnly, '/deny', `*${sid}:(W)`]);
    } else await chmod(readOnly, 0o500);
    try {
      await expect(createBackup({ ...env, BACKUP_DIRECTORY: readOnly })).rejects.toThrow(
        /PRIVATE_DESTINATION_UNAVAILABLE|BACKUP_BUSY_OR_UNWRITABLE/,
      );
    } finally {
      if (process.platform === 'win32')
        await native('icacls.exe', [readOnly, '/remove:d', `*${sid}`]);
      else await chmod(readOnly, 0o700);
    }
    expect((await backupHistory(env)).attempts.filter((a) => a.status === 'COMPLETE')).toHaveLength(
      1,
    );
  });
  it('19. retention dry-run and actual bounded deletion preserve the newest valid backup', async () => {
    const newer = await createBackup(env);
    const policy = { ...env, BACKUP_KEEP_LATEST: '1', BACKUP_KEEP_WEEKS: '0' };
    expect((await retainBackups(policy, false)).selectedBackupIds).toEqual([backupId]);
    expect(await selectBackup(env, backupId)).toHaveProperty('manifest');
    expect((await retainBackups(policy, true)).selectedBackupIds).toEqual([backupId]);
    expect((await selectBackup(env, newer.backupId)).manifest.status).toBe('COMPLETE');
    expect((await backupHistory(env)).attempts.filter((a) => a.status === 'COMPLETE')).toHaveLength(
      1,
    );
    expect(await fingerprints(source.url)).toEqual(baseline);
    backupId = newer.backupId;
  }, 30000);
  it('20. administrative login and inherited server-administration membership are refused', async () => {
    const name = 'pommier_restore_denied_' + randomUUID().replaceAll('-', '').slice(0, 8);
    await expect(
      restoreBackup(
        { ...env, RESTORE_OWNER_ROLE: localTarget(source.url).user },
        backupId,
        name,
        name,
      ),
    ).rejects.toThrow('APPLICATION_ROLE_TOO_PRIVILEGED');
    const admin = await connect(localTarget(env.RESTORE_ADMIN_DATABASE_URL));
    const group = 'recovery_admin_' + randomUUID().replaceAll('-', '').slice(0, 10);
    try {
      await admin.query(`CREATE ROLE "${group}" NOLOGIN CREATEDB`);
      await admin.query(`GRANT "${group}" TO "${ownerRole}"`);
      await expect(assertApplicationRole(admin, ownerRole)).rejects.toThrow(
        'APPLICATION_ROLE_TOO_PRIVILEGED',
      );
    } finally {
      await admin.query(`REVOKE "${group}" FROM "${ownerRole}"`);
      await admin.end();
    }
    expect(await fingerprints(source.url)).toEqual(baseline);
  });
  it('21. application owner cannot connect before restored session revocation commits', async () => {
    const sourceSql = await connect(localTarget(source.url));
    const admin = await connect(localTarget(env.RESTORE_ADMIN_DATABASE_URL));
    const name = 'pommier_restore_access_' + randomUUID().replaceAll('-', '').slice(0, 8);
    let pending: ReturnType<typeof restoreBackup> | undefined;
    try {
      // This isolated test-only trigger delays the post-restore audit transaction.
      await sourceSql.query(
        `CREATE FUNCTION recovery_test_delay() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."eventType"='DATABASE_RESTORED' THEN PERFORM pg_sleep(2); END IF; RETURN NEW; END $$`,
      );
      await sourceSql.query(
        `CREATE TRIGGER recovery_test_delay BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION recovery_test_delay()`,
      );
      const backup = await createBackup(env);
      pending = restoreBackup(env, backup.backupId, name, name);
      // Avoid an unhandled rejection while observing the separate connection.
      void pending.catch(() => {});
      let observed = false;
      for (let i = 0; i < 100; i++) {
        const sleeping = await admin.query(
          'SELECT 1 FROM pg_stat_activity WHERE datname=$1 AND wait_event=$2',
          [name, 'PgSleep'],
        );
        if (sleeping.rowCount) {
          observed = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      expect(observed).toBe(true);
      expect(
        (
          await admin.query('SELECT has_database_privilege($1,$2,$3) AS allowed', [
            ownerRole,
            name,
            'CONNECT',
          ])
        ).rows,
      ).toEqual([{ allowed: false }]);
      await pending;
      expect(
        (
          await admin.query('SELECT has_database_privilege($1,$2,$3) AS allowed', [
            ownerRole,
            name,
            'CONNECT',
          ])
        ).rows,
      ).toEqual([{ allowed: true }]);
      const target = await connect({ ...localTarget(source.url), database: name });
      try {
        expect(
          (await target.query('SELECT count(*)::int AS n FROM "Session" WHERE "revokedAt" IS NULL'))
            .rows,
        ).toEqual([{ n: 0 }]);
      } finally {
        await target.end();
      }
    } finally {
      await pending?.catch(() => {});
      await sourceSql.query('DROP TRIGGER IF EXISTS recovery_test_delay ON "AuditEvent"');
      await sourceSql.query('DROP FUNCTION IF EXISTS recovery_test_delay()');
      await sourceSql.end();
      await admin.end();
    }
    expect(await fingerprints(source.url)).toEqual(baseline);
  }, 30000);
});
