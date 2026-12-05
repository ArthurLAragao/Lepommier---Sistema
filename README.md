> Current checkpoint: Phase 8 adds real local PostgreSQL backup/isolated recovery, native start/stop/status tooling and operational runbooks. See [PROGRESS](docs/PROGRESS.md) for the actual acceptance gate and [recovery guide](docs/BACKUP_RECOVERY_OPERATOR_GUIDE.pt-BR.md). Phase 9 human pilot remains pending; this is not an operational store release. Existing manual environments are preserved.

# Le Pommier · store management

> **Hosted version (computer + phone):** see [DEPLOY_VERCEL.pt-BR.md](docs/DEPLOY_VERCEL.pt-BR.md) for Vercel + managed PostgreSQL, the brand redesign, and the initial customer import (`npm run customers:import`).

An incremental, local-first implementation of the supplied Le Pommier brief. Interface: Brazilian Portuguese. Developer documentation: English. Business timezone: `America/Fortaleza`.

**Current implementation and evidence:** [docs/PROGRESS.md](docs/PROGRESS.md). This is an implementation in progress, not a production-ready release. Do not enter real customer or financial records until the pilot gates pass.

## Start here

**Phase 9 training:** follow the [Portuguese store-day guide](docs/PILOT_OPERATOR_GUIDE.pt-BR.md) and [human acceptance checklist](docs/PILOT_ACCEPTANCE.pt-BR.md). Use only the isolated training installation, [documented separately for this workstation](docs/MANUAL_TESTING.pt-BR.md). Passing automated checks does not authorize real store use.

**On this existing workstation, use [MANUAL_TESTING.pt-BR.md](docs/MANUAL_TESTING.pt-BR.md). The root .env belongs to the preserved Phase 4 database; do not run the current build/migrations against it using these generic fresh-install instructions.** For a new supported native installation, use [INSTALLATION_UPDATE.pt-BR.md](docs/INSTALLATION_UPDATE.pt-BR.md).

1. Use Node.js 24 LTS and a local PostgreSQL instance. Development/test Compose is optional when Docker is already available; Docker has not been verified on this host. Initial dependency installation requires internet.
2. In this directory run `npm ci`.
3. Copy `.env.example` to `.env`, set a unique database password and update `DATABASE_URL` to match. Never commit `.env`.
4. Start the local database (or `docker compose up -d db` for the supplied development service).
5. On a fresh dedicated database, run `npm run db:generate`, `npm run db:validate`, then `npm run db:migrate`. All eight migrations are applied additively; do not reset databases or delete earlier migrations. Existing databases require a reviewed upgrade and verified backup/restore procedure first; this computer's preserved Phase 4 manual database is intentionally not upgraded.
6. Run `npm run setup:secret` once before starting the app. It exclusively creates a random key in the private gitignored `data/installation-secret` file without printing it. Restrict local filesystem access; Windows ACLs need operator configuration.
7. Run `npm run dev`. Open **http://127.0.0.1:5173**. The API listens on loopback port 3333; Vite proxies `/api`. The authorized installer reads the private key locally and enters it in the masked first-run form, choosing all owner credentials. Setup closes permanently; continue to login. No public registration/default credentials.

The interface gates access while checking installation/session state and shows an actionable error if PostgreSQL/migrations are unavailable. A frontend build alone does not verify persistence. See the [Portuguese access guide](docs/ACCESS_OPERATOR_GUIDE.pt-BR.md) for setup/accounts/recovery, [registry operator guide](docs/REGISTRY_OPERATOR_GUIDE.pt-BR.md) for customers/catalog, [inventory/production guide](docs/INVENTORY_OPERATOR_GUIDE.pt-BR.md), [CSV workflow](docs/CUSTOMER_CSV.md), [privacy policy](docs/CUSTOMER_PRIVACY.md) and [security policy](docs/AUTH_SECURITY.md). Customers, catalog, finished-unit inventory and production are implemented. Owned order reservations, sales, pickup orders, full manual payments/refunds and complete operational cash control are implemented. Operational reports/dashboard are implemented; backup/recovery and native installation tooling are documented in the [installation guide](docs/INSTALLATION_UPDATE.pt-BR.md); the actual synthetic verification scope is in [restore evidence](docs/RESTORE_REHEARSAL.md). Human pilot and owner policy/device acceptance remain pending. The current acceptance evidence is in PROGRESS.md.

For a local production-asset preview, run `npm run build` then `npm start` and open **http://127.0.0.1:3333**. The start command selects production asset serving even if the development `.env` is present. This previews the current foundation; it is not a completed production store release.

Leave PUBLIC_ORIGIN unset for these defaults, or set its exact local origin for the selected mode. Do not mix localhost/IP/IPv6 addresses. HTTP loopback uses HttpOnly/SameSite=Strict cookies without Secure; a reviewed HTTPS origin uses Secure. HTTPS/proxy/LAN deployment is not verified. One current session per account expires after 12 absolute hours; password/role/disabling changes revoke sessions. Sales/orders/manual full payments/refunds are implemented in Phase 5; cash movements, counted closing, review and read-only cash reconciliation extend that foundation in Phase 6. See the [cash operator guide](docs/CASH_OPERATOR_GUIDE.pt-BR.md).

## Commands

| Command                                                  | Purpose                                                      |
| -------------------------------------------------------- | ------------------------------------------------------------ |
| `npm run dev`                                            | Start local frontend and backend                             |
| `npm run typecheck`                                      | Check all workspace TypeScript                               |
| `npm run lint`                                           | ESLint with zero warnings                                    |
| `npm run format:check`                                   | Check source/document formatting                             |
| `npm test`                                               | Unit and API contract tests; no real store data              |
| `npm run test:integration`                               | Dedicated PostgreSQL integration checks                      |
| `npm run test:e2e`                                       | Browser checks using Playwright                              |
| `npm run build`                                          | Build shared contracts, API and local frontend assets        |
| `npm start`                                              | Serve built app and API on the same local origin             |
| `npm run db:generate`                                    | Generate Prisma client                                       |
| `npm run db:validate`                                    | Validate Prisma configuration/schema                         |
| `npm run db:migrate`                                     | Apply migrations to the configured local database            |
| `npm run db:migrate:test`                                | Apply migrations only to a guarded dedicated test database   |
| `npm run setup:secret`                                   | Create the private initial installation key, never overwrite |
| `npm run auth:recover-owner -- --confirm-local-recovery` | Confirmed offline local owner recovery; see operator guide   |
| `npm run dev:fixture -- --confirm-dev-fixture`           | Explicit guarded disposable development account only         |

Stop development with Ctrl+C. Stop PostgreSQL with `docker compose stop db`; **do not run `down -v` on store data**. The computer must remain on and awake for the app to be available. Initial installation and updates may need internet; installed core operations must not.

No cloud publication, remote authentication, external fonts, CDN, payment-provider verification, fiscal integration, or remote mobile access is included. Proposed colors are provisional, and the text wordmark is not an official logo.

See [implementation plan](docs/IMPLEMENTATION_PLAN.md), [architecture](docs/ARCHITECTURE.md), [business rules](docs/BUSINESS_RULES.md), [permissions](docs/PERMISSIONS.md), [metric definitions](docs/METRIC_DEFINITIONS.md), and [assumptions](docs/ASSUMPTIONS.md).

## Supported Phase 8 native operations

Use the [native installation/update guide](docs/INSTALLATION_UPDATE.pt-BR.md) for configurable operator-owned paths, a least-privilege PostgreSQL role, explicit migrations, private secrets and the production local launcher. With a privately selected Node --env-file, scripts/local.ts supports init/start/stop/status; scripts/backup.ts supports init/create/status/verify/retention/restore. npm run local/backup expose the same CLI when environment is already configured. Never infer a database or load an old preview configuration by accident. No restore/backup filesystem endpoint exists in the browser.

Backups are real custom pg_dump archives with strict manifests/SHA-256, private staging/history/explicit retention. They are unencrypted; no separate-device copy, scheduler or store recovery target is silently installed/approved. Restore creates a new isolated pommier_restore_* database only, preserves passwords/setup/business history, revokes restored sessions and requires operational acceptance. No overwrite/drop/reset/force path. See [backup policy](docs/BACKUP_POLICY.md), [format](docs/BACKUP_FORMAT.md), [decisions](docs/PHASE_8_DECISIONS.md) and [support matrix](docs/RUNTIME_SUPPORT.md).

No migration or package dependency was added in Phase 8. Existing development/test Compose is statically reviewed, not a verified production container deployment. Docker/TLS/LAN remain unverified. A successful synthetic restore/restart and blocked-external-request browser rehearsal do not replace Phase 9's human shift/accessibility/offline/recovery pilot or authorize real data entry.
