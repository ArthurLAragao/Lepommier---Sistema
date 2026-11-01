# Phase 8 isolated restore rehearsal

This file records synthetic verification, not a store disaster-recovery promise. Final executed results and dates are in PROGRESS.md. No real customer records or manual database were copied, restored over, reset or migrated.

## Reproducible scope

The public `scripts/rehearse-recovery.ts` is an explicitly opted-in verification command, never an installation seed. It reuses the guarded PostgreSQL fixture harness and genuine registry/inventory/sales/cash services. Its private plan/password/key/config and archives live outside the repository. A task-local orchestration helper owns only the separate PostgreSQL 17.11 cluster at 127.0.0.1:55439 and restored production app at 127.0.0.1:3337; the shared manual cluster is 55438, and regression tests use 55437. No test database is dropped or reused as an ordinary store DB.

Configure `RECOVERY_REHEARSAL=I_UNDERSTAND_SYNTHETIC_ONLY`, a **new** absolute `RECOVERY_REHEARSAL_DIRECTORY`, guarded `TEST_DATABASE_URL` ending in `_test` on the separately owned server, `PG_TOOLS_DIRECTORY` and an optional `PLAYWRIGHT_EXECUTABLE_PATH`. Prepare generated/shared/production outputs through the normal build first. The test role needs CREATE DATABASE; it is not the application role. Do not point the fixture at a manual/store target.

```powershell
# Use a privately prepared rehearsal configuration; it is not committed.
& $pommierNode "--env-file=$pommierRehearsalConfig" --import tsx scripts/rehearse-recovery.ts prepare
& $pommierNode "--env-file=$pommierGeneratedAppConfig" --import tsx scripts/local.ts start
& $pommierNode "--env-file=$pommierRehearsalConfig" --import tsx scripts/rehearse-recovery.ts verify-browser
& $pommierNode "--env-file=$pommierRehearsalConfig" --import tsx scripts/rehearse-recovery.ts capture
& $pommierNode "--env-file=$pommierGeneratedAppConfig" --import tsx scripts/local.ts stop
# Stop/restart ONLY the explicitly owned isolated cluster with pg_ctl.
# Never stop a shared manual cluster for this test.
& $pommierNode "--env-file=$pommierGeneratedAppConfig" --import tsx scripts/local.ts start
& $pommierNode "--env-file=$pommierRehearsalConfig" --import tsx scripts/rehearse-recovery.ts verify-persistence
& $pommierNode "--env-file=$pommierGeneratedAppConfig" --import tsx scripts/local.ts status
& $pommierNode "--env-file=$pommierGeneratedAppConfig" --import tsx scripts/local.ts stop
```

The generated application config is `application.env` inside the private rehearsal directory. It contains the least-privilege restored database connection and must remain private. The operator supplies actual verified Node/tool paths, not the developer's cache path as an installation requirement.

## What the checks establish

- Synthetic source includes all four account roles, closed setup, customer marketing transitions, anonymization/cleared collection text, active/inactive/repriced catalog, production, purchased receipt, expiry batches, waste/adjustments, draft/confirmed/fulfilled/cancelled orders, owned reservations/allocations, cash/Pix/debit/credit payments, full refunds, open/closed cash, movements, count discrepancy, review, audit and idempotency.
- Real custom pg_dump archive plus strict complete manifest, component sizes/SHA-256, application/migration/runtime metadata. EDB 17.11 clients operate with 17.10 integration and 17.11 rehearsal servers. No filesystem uploads exist or were exercised.
- Restore into a new isolated database compares **25 stable public tables**, including migration metadata. Source fingerprints remain unchanged. Sessions and audit are compared separately because revocation and one maintenance audit event are intentional. Later browser writes/login/cleanup are likewise expected changes, not ignored business loss.
- Real PostgreSQL recovery tests separately check all migration checksums; old audit preservation; account passwords/roles/setup; no usable restored session; sequence continuation; append-only/financial/stock/permanent-setup SQL guards; inventory and cash consistency; independently specified daily totals. The new database remains maintenance-owned with no application-role CONNECT until revocation commits; an actual delayed audit transaction tests this access boundary. Completed ownership then passes to the dedicated non-admin app role.
- Restored application starts through the portable production launcher and checks local URL/readiness/CSP. The browser rejects the old cookie and uses normal login. All requests go through the browser network stack, not a connector/API client that bypasses interception. A separate external navigation sentinel proves the route guard blocks requests; app requests to external origins must remain zero. CSP is preserved.
- Customer creation and POS are exercised through UI. Production completion, purchased receipt, WhatsApp confirmation/full Pix payment/preparation/ready/handover, cash addition/counted close/new opening, reconciliation and historical reports use the same guarded local browser fetch stack. Fresh eligible synthetic batches are received before new sales, so historical test batches may expire naturally without bypassing expiry or changing the server clock.
- Capture after genuine writes, graceful app stop, owned PostgreSQL fast-stop/restart, app restart and stable-table fingerprint comparison prove the recorded synthetic state persists. Login/setup, cash reconciliation and historical report totals are rechecked. Owned app/cluster are stopped at completion; databases and evidence remain private.

## Independent expected values

Historical 14 October 2026 report: three fulfilled orders, gross 5,000 centavos, discount 200, fulfilled net 4,800, received 6,800 and refunds 2,000. Closed cash session expected 12,000, counted 11,950, difference -50 with preserved review. Later open cash expected 3,200 after a cash refund from the earlier session. New restored cash sale adds its 2,000 payment, not tendered 2,500; genuine addition adds 100, producing **5,300** counted/expected. New Pix payment is reported electronically and does not inflate physical cash. New sessions/records continue sequence identities without modifying historical sources.

## Failure and evidence limits

The recovery integration suite covers tool identity/version/missing files, strict destinations/URL options/dot-segment aliases/junctions, real Windows ACL write denial, high-reserve space-preflight simulation, exclusive operation locks, abort/nonzero pg_dump, corruption, absent/unsupported manifests/components, existing/protected/colliding targets, administrative/inherited roles, credential cleanup, a valid-hash invalid archive, quarantined failed new DB and explicit retention dry-run/pruning/last-good preservation. Tests deliberately change only isolated synthetic archives/DBs and restore their source protections. A failed new target has connections disabled; no automatic cleanup drops it.

A same-page external fetch sentinel initially demonstrated CSP refusal before interception, so it was replaced with a separate intercepted navigation. An ACL write denial can fail at path resolution on current Windows; that is serialized as a safe destination error rather than leaking its path. The local URL guard rejects dot-segment normalization instead of silently selecting another database. These fixes preserve protections and tests.

Observed backup/restore milliseconds are a small synthetic test measurement recorded in PROGRESS.md, excluding installation, incident response, device copying and store-volume performance. They establish no store RPO/RTO. Backups are unencrypted, scheduling is documented only, and no separate-device copy/PITR, physical disconnect, network-adapter change, second-machine installation, Docker/TLS/LAN or human pilot is claimed. Phase 9 must validate operator policy/capacity/device custody and a realistic human store/recovery exercise.

## Final executed checkpoint — 1 November 2026

Node 24.22.1; real PostgreSQL 17.10 integration and owned 17.11 rehearsal; pg_dump/pg_restore 17.11; installed Edge. Full recovery suite: **21 passed** inside the **238-test** PostgreSQL run. All **140** unit/API and **95** production-browser regressions passed. Standalone final rehearsal passed: **25** stable table fingerprints, source unchanged, **2,208 ms** observed backup+restore, old cookie rejected, normal login/setup closure, **64 local browser requests / zero app external requests**, production/receipt/POS/pickup/cash/reconciliation/report workflows, graceful app and owned-cluster restart/persistence, final owned process shutdown. Public backup CLI status/verify/retention dry-run passed; actual restored Prisma status current, diff empty. The observed time is not a store recovery commitment. Full command/limitation/manual preservation evidence is in PROGRESS.md.
