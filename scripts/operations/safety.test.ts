import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { localTarget, isWithin, OperationError, toolVersion } from './safety.js';
import { guardRestoreTarget } from './restore.js';
import { manifestSchema, requiredSpace, retentionSelection } from './backup.js';
describe('local backup/recovery guards', () => {
  it('requires matching supported PostgreSQL identities and sufficiently recent minor versions', () => {
    expect(toolVersion('pg_dump (PostgreSQL) 17.11\n', 'pg_dump', 170010)).toBe('17.11');
    for (const [output, server] of [
      ['pg_dump (PostgreSQL) 17.9', 170010],
      ['pg_dump (PostgreSQL) 18.1', 170010],
      ['pg_dump (PostgreSQL) 17.11', 180001],
      ['pg_restore (PostgreSQL) 17.11', 170010],
      ['pg_dump (PostgreSQL) 17.11 unexpected', 170010],
    ] as const)
      expect(() => toolVersion(output, 'pg_dump', server)).toThrow('PG_VERSION_INCOMPATIBLE');
  });
  it('normalizes local aliases without accepting URL overrides or leaking credentials', () => {
    expect(localTarget('postgresql://test:p%3Aa@localhost/app?schema=public')).toMatchObject({
      host: 'localhost',
      port: '5432',
      database: 'app',
      password: 'p:a',
    });
    for (const raw of [
      'postgresql://test:secret@remote/app',
      'postgresql://test:secret@localhost/app?host=remote',
      'postgresql://test:secret@localhost/app?options=bad',
      'postgresql://test:p%0Aa@localhost/app',
      'postgresql://test:secret@localhost/../app',
      'oops-secret',
    ]) {
      expect(() => localTarget(raw)).toThrow('LOCAL_DATABASE_REQUIRED');
      try {
        localTarget(raw);
      } catch (e) {
        expect(JSON.stringify(e)).not.toContain('secret');
      }
    }
  });
  it('requires a new explicitly confirmed restore namespace and conservative source separation', () => {
    const source = { database: 'pommier_restore_source', port: '5432' };
    expect(() =>
      guardRestoreTarget(
        source,
        'postgresql://other:secret@[::1]/postgres',
        'pommier_restore_source',
        'pommier_restore_source',
      ),
    ).toThrow('SOURCE_TARGET_COLLISION');
    for (const name of [
      'le_pommier_manual',
      'le_pommier_phase6_preview',
      'le_pommier_test',
      'postgres',
      'pommier_restore_";DROP',
      '../pommier_restore_bad',
    ])
      expect(() =>
        guardRestoreTarget(source, 'postgresql://test@localhost/postgres', name, name),
      ).toThrow();
    expect(() =>
      guardRestoreTarget(
        source,
        'postgresql://test@localhost/postgres',
        'pommier_restore_new',
        'yes',
      ),
    ).toThrow('CONFIRM_TARGET_REQUIRED');
    expect(() =>
      guardRestoreTarget(
        source,
        'postgresql://test@localhost/app',
        'pommier_restore_new',
        'pommier_restore_new',
      ),
    ).toThrow('RESTORE_ADMIN_DATABASE_REQUIRED');
  });
  it('checks whole path boundaries rather than prefix similarity', () => {
    expect(isWithin(path.resolve('web'), path.resolve('web/assets'))).toBe(true);
    expect(isWithin(path.resolve('web'), path.resolve('web-private'))).toBe(false);
    expect(isWithin(path.resolve('web'), path.resolve('elsewhere'))).toBe(false);
  });
  it('uses overflow-safe space arithmetic and rejects negative budgets', () => {
    expect(requiredSpace(9007199254740993n, 0n)).toBe(18014398509481986n + 67108864n);
    expect(() => requiredSpace(-1n, 0n)).toThrow('INVALID_SPACE_BUDGET');
  });
  it('retains the last good backup and latest weekly representatives without input mutation', () => {
    const b = [
      { backupId: 'a', createdAt: '2026-10-18T12:00:00Z' },
      { backupId: 'b', createdAt: '2026-10-17T12:00:00Z' },
      { backupId: 'c', createdAt: '2026-10-10T12:00:00Z' },
    ];
    expect(retentionSelection(b, 1, 0)).toEqual(['b', 'c']);
    expect(retentionSelection(b, 1, 2)).toEqual(['b']);
    expect(retentionSelection(b.slice(0, 1), 1, 0)).toEqual([]);
    expect(b[0]!.backupId).toBe('a');
    expect(() => retentionSelection(b, 0, 0)).toThrow();
  });
  it('rejects missing/unsupported/extra manifest information instead of accepting credentials', () => {
    expect(manifestSchema.safeParse({ formatVersion: 2, status: 'COMPLETE' }).success).toBe(false);
    expect(manifestSchema.safeParse({ formatVersion: 1, password: 'never' }).success).toBe(false);
    expect(new OperationError('TOOL_FAILED').message).toBe('TOOL_FAILED');
  });
});
