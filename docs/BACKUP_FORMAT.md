# Backup format v1

CLI: npm run backup -- init/create/status/verify/retention/restore (see Portuguese runbook for exact arguments/environment). No HTTP filesystem/restore API exists.

Storage has an exclusive storage.json marker, operation.lock while busy and directories:

```text
backup-<UUID>/
  database.dump
  recovery.json
  manifest.json
incomplete-<UUID>/
  attempt.json
  [database.dump, recovery.json, manifest.json, failure.json]
restore-<UUID>/
  attempt.json
  result.json OR failure.json
```

Only backup-UUID with a strict valid COMPLETE manifest, both required components, exact sizes/SHA-256, correct recovery metadata and matching ID is successful. There is no raw CSV, upload, environment or secret file component. Archive is PostgreSQL custom format compressed level 6, not JSON, not encrypted. Do not hand-edit metadata or copy a partial staging directory into a success directory.

Manifest fields: formatVersion 1; COMPLETE status; random backupId; UTC createdAt; numeric serverVersion; toolVersion; applicationVersion, Git applicationCommit and applicationDirty (null when unavailable in a packaged build); source local host/port/database **without credentials**; ordered migration names/checksums; components [name, bytes, sha256]; uploads NONE_IMPLEMENTED; encrypted false. A dirty worktree does not identify an exact published build. recovery.json defines Node 24, PostgreSQL 17, Fortaleza timezone, same-origin loopback, excluded secret classes and restored-session revocation. No configuration value implies an external provider or asset store.

Migration names/checksums must match the local immutable migration prefix (at least identity). Thus backup can preserve an older four/five-migration manual DB without migrating it. Starting the current app against that restored DB is separately refused until a reviewed isolated upgrade. Current operational runtime requires all eight migrations. No schema migration was added in Phase 8.

Failure history contains bounded safe codes, timestamps and operation IDs, not native errors, request bodies, passwords, SQL or rows. Status validates archives each time; large archives make this an intentionally disk-reading command, not cheap database readiness. An uncleared crash lock is shown explicitly. No public download URL, background dashboard or claim of separate-device copy exists.

At creation the shared snapshot covers both migration inspection and dumped schema/data. Size preflight is twice database size plus 64 MiB plus BACKUP_RESERVE_BYTES (default 256 MiB); this conservative estimate is not a reservation or a guarantee against later disk exhaustion. Real write/native failures leave incomplete state. Child output is bounded, raw stderr is suppressed and execution has a ten-minute ceiling. Graceful interrupt waits for the owned child to stop before releasing lock/credentials. Power loss requires manual staging/lock inspection.

Restore does not include PostgreSQL globals/role passwords/server configuration. A separately provisioned dedicated login role owns restored objects, supported extensions are restricted to plpgsql, and public DB CONNECT is revoked. All restored sessions are intentionally revoked and one audit event added before CLI completion. Original session digests/rows are not tokens usable after revocation. Earlier audit/business rows are preserved. No setup reopen, default administrator or password change occurs.

Retention is only count/week selection among validated backups. Dry-run lists IDs, apply unlinks the three allowlisted files and their directory; it never recursively follows paths or deletes incomplete/unknown files. A newly failed attempt never deletes the last good backup. Inspect incomplete diagnostics/credentials and available disk space separately; no hidden cleanup or automatic repair exists. Backups can contain old PII even after active-row anonymization. See CUSTOMER_PRIVACY.md and BACKUP_POLICY.md.
