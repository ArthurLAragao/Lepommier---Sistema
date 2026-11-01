/** Explicit synthetic verification only. Never called by installation/startup. */
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect, type Page } from '@playwright/test';
import { z } from 'zod';
import { reportQuery, customerCreateSchema, marketingSchema, pickupLocalOf } from '@pommier/shared';
import { freshDatabase } from '../apps/api/test/database.js';
import { seedReportScenario } from '../apps/api/test/report-scenario.js';
import { AuthService } from '../apps/api/src/auth/service.js';
import { RegistryService } from '../apps/api/src/registry/service.js';
import { CashService } from '../apps/api/src/cash/service.js';
import { createDatabase } from '../apps/api/src/database.js';
import { createBackup, initializeBackupDirectory } from './operations/backup.js';
import { restoreBackup } from './operations/restore.js';
import { initializeLocalState } from './operations/local.js';
import {
  connect,
  jsonFile,
  jsonRead,
  localTarget,
  noLinks,
  OperationError,
  privateDirectory,
  refuse,
} from './operations/safety.js';

const planSchema = z.object({
  sourceUrl: z.string(),
  restoredUrl: z.string(),
  backupId: z.uuid(),
  password: z.string(),
  secret: z.string(),
  oldToken: z.string(),
  session1: z.uuid(),
  session2: z.uuid(),
  productId: z.uuid(),
  customerId: z.uuid(),
  origin: z.literal('http://127.0.0.1:3337'),
});
type Plan = z.infer<typeof planSchema>;
let verificationStep = 'initialization';
async function directory() {
  if (process.env.RECOVERY_REHEARSAL !== 'I_UNDERSTAND_SYNTHETIC_ONLY')
    refuse('SYNTHETIC_OPT_IN_REQUIRED');
  const p = process.env.RECOVERY_REHEARSAL_DIRECTORY;
  if (!p || !path.isAbsolute(p)) refuse('REHEARSAL_DIRECTORY_REQUIRED');
  await noLinks(path.dirname(p));
  return p;
}
async function fingerprints(url: string) {
  const c = await connect(localTarget(url));
  try {
    const tables = (
      await c.query<{ tablename: string }>(
        "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
      )
    ).rows;
    const values: Record<string, { count: number; hash: string }> = {};
    for (const t of tables) {
      if (['Session', 'AuditEvent', 'LoginThrottle'].includes(t.tablename)) continue;
      if (!/^[A-Za-z_]+$/.test(t.tablename)) refuse('UNEXPECTED_TABLE');
      const rows = (
        await c.query<{ row: string }>(
          `SELECT row_to_json(t)::text AS row FROM public."${t.tablename}" t ORDER BY row_to_json(t)::text`,
        )
      ).rows;
      values[t.tablename] = {
        count: rows.length,
        hash: createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
      };
    }
    return values;
  } finally {
    await c.end();
  }
}
async function prepare(folder: string) {
  await privateDirectory(folder, true);
  const db = await freshDatabase();
  const timeline = { now: new Date('2026-10-13T18:00:00Z') };
  const password = randomBytes(24).toString('base64url'),
    secret = randomBytes(32).toString('base64url');
  try {
    const auth = new AuthService(db.client, () => timeline.now, secret);
    await auth.setup(
      {
        loginIdentifier: 'recovery-owner',
        displayName: 'Synthetic recovery owner',
        password,
        installationSecret: secret,
      },
      'synthetic-recovery-setup',
    );
    const login = await auth.login(
      'recovery-owner',
      password,
      undefined,
      'synthetic-recovery-login',
    );
    const s = await auth.session(login.token),
      p = { userId: s.userId, sessionId: s.id };
    const scenario = await seedReportScenario(db.client, p, timeline);
    for (const role of ['MANAGER', 'CASHIER', 'PRODUCTION'] as const)
      await auth.create(
        p,
        {
          loginIdentifier: 'recovery-' + role.toLowerCase(),
          displayName: 'Synthetic restored ' + role,
          password,
          role,
        },
        'synthetic-recovery-role',
      );
    const registry = new RegistryService(auth, () => timeline.now);
    const customer = (
      await registry.createCustomer(
        p,
        customerCreateSchema.parse({ name: 'Synthetic recovery retained customer' }),
        'synthetic-recovery-customer',
      )
    ).customer;
    await registry.marketing(
      p,
      customer.id,
      marketingSchema.parse({
        version: 1,
        state: 'OPTED_IN',
        source: 'IN_PERSON',
        reason: 'CUSTOMER_REQUEST',
      }),
      'synthetic-recovery-marketing',
    );
    await registry.marketing(
      p,
      customer.id,
      marketingSchema.parse({
        version: 2,
        state: 'OPTED_OUT',
        source: 'CUSTOMER_REQUEST',
        reason: 'CUSTOMER_REQUEST',
      }),
      'synthetic-recovery-marketing',
    );
    await new CashService(auth, () => timeline.now).review(
      p,
      randomUUID(),
      {
        sessionId: scenario.session1,
        reviewVersion: 0,
        decision: 'NEEDS_ATTENTION',
        note: 'Synthetic cash difference recovery review',
      },
      'synthetic-recovery-review',
    );
    const backups = path.join(folder, 'archives');
    await initializeBackupDirectory(backups);
    const adminUrl = new URL(db.url);
    adminUrl.pathname = '/postgres';
    const admin = await connect(localTarget(adminUrl.toString()));
    const role = 'recovery_app_' + randomUUID().replaceAll('-', '').slice(0, 12),
      rolePassword = randomBytes(32).toString('base64url');
    try {
      await admin.query(
        `CREATE ROLE "${role}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '${rolePassword}'`,
      );
    } finally {
      await admin.end();
    }
    const env = {
      ...process.env,
      DATABASE_URL: db.url,
      BACKUP_DIRECTORY: backups,
      RESTORE_ADMIN_DATABASE_URL: adminUrl.toString(),
      RESTORE_OWNER_ROLE: role,
    };
    const before = await fingerprints(db.url);
    const started = Date.now();
    const backup = await createBackup(env);
    const name = 'pommier_restore_' + randomUUID().replaceAll('-', '').slice(0, 16);
    await restoreBackup(env, backup.backupId, name, name);
    const observedMilliseconds = Date.now() - started;
    const restored = new URL(db.url);
    restored.pathname = '/' + name;
    restored.username = role;
    restored.password = rolePassword;
    expect(await fingerprints(restored.toString())).toEqual(before);
    expect(await fingerprints(db.url)).toEqual(before);
    const state = path.join(folder, 'runtime');
    await initializeLocalState(state);
    const keyFile = path.join(folder, 'installation-secret');
    await writeFile(keyFile, secret, { flag: 'wx', mode: 0o600 });
    const plan: Plan = {
      sourceUrl: db.url,
      restoredUrl: restored.toString(),
      backupId: backup.backupId,
      password,
      secret,
      oldToken: login.token,
      session1: scenario.session1,
      session2: scenario.session2,
      productId: scenario.b.id,
      customerId: customer.id,
      origin: 'http://127.0.0.1:3337',
    };
    await jsonFile(path.join(folder, 'plan.json'), plan);
    const values = {
      DATABASE_URL: restored.toString(),
      HOST: '127.0.0.1',
      PORT: '3337',
      PUBLIC_ORIGIN: plan.origin,
      NODE_ENV: 'production',
      INSTALLATION_SECRET_FILE: keyFile,
      LOCAL_STATE_DIRECTORY: state,
      WEB_DIST: 'apps/web/dist',
    };
    await writeFile(
      path.join(folder, 'application.env'),
      Object.entries(values)
        .map(([k, v]) => k + '=' + JSON.stringify(v.replaceAll('\\', '/')))
        .join('\n'),
      { flag: 'wx', mode: 0o600 },
    );
    await jsonFile(path.join(folder, 'backup-evidence.json'), {
      backupId: backup.backupId,
      observedBackupAndRestoreMilliseconds: observedMilliseconds,
      businessTablesCompared: Object.keys(before).length,
      representative: [
        'roles',
        'setup',
        'customerMarketing',
        'anonymization',
        'catalog',
        'inventory',
        'production',
        'receipts',
        'waste',
        'adjustments',
        'orders',
        'reservations',
        'paymentMethods',
        'refunds',
        'cashMovements',
        'closingDifference',
        'review',
        'audit',
        'idempotency',
      ],
      sourceUnchanged: true,
      restore: 'PASSED',
      storeRpoRto: 'NOT_ESTABLISHED',
    });
    return {
      step: 'prepare',
      restored: true,
      businessFingerprintsMatched: Object.keys(before).length,
      sessions: 'REVOKED',
      source: 'UNCHANGED',
      observedBackupAndRestoreMilliseconds: observedMilliseconds,
    };
  } finally {
    await db.connection.close();
  }
}
/** Every API action below goes through the browser network stack and its route guard. */
async function request(page: Page, method: string, suffix: string, body?: unknown, expected = 200) {
  const result = await page.evaluate(
    async ({ method, suffix, body }) => {
      const r = await fetch('/api' + suffix, {
        method,
        headers: { 'content-type': 'application/json', 'x-pommier-csrf': '1' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: r.status, value: await r.json() };
    },
    { method, suffix, body },
  );
  expect(result.status, 'same-origin browser workflow HTTP status').toBe(expected);
  return result.value;
}
async function browserVerify(folder: string, p: Plan) {
  verificationStep = 'browser-launch';
  const browser = await chromium.launch({
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
      : {}),
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    timezoneId: 'Asia/Tokyo',
    serviceWorkers: 'block',
  });
  let externalAttempts = 0,
    localRequests = 0;
  await context.route('**/*', (route) => {
    if (new URL(route.request().url()).origin === p.origin) {
      localRequests++;
      return route.continue();
    }
    externalAttempts++;
    return route.abort('blockedbyclient');
  });
  try {
    const page = await context.newPage();
    await page.goto(p.origin);
    // This sentinel is deliberately blocked, proving the route guard is live.
    verificationStep = 'external-request-sentinel';
    const sentinel = await context.newPage();
    expect(
      await sentinel.goto('https://offline-check.invalid/sentinel').then(
        () => false,
        () => true,
      ),
    ).toBe(true);
    await sentinel.close();
    verificationStep = 'restored-session-and-setup';
    await context.addCookies([
      {
        name: 'pommier_session',
        value: p.oldToken,
        url: p.origin,
        httpOnly: true,
        sameSite: 'Strict',
      },
    ]);
    await request(page, 'GET', '/auth/me', undefined, 401);
    expect(await request(page, 'GET', '/auth/state')).toMatchObject({
      initialized: true,
      setupAvailable: false,
    });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Entrar no sistema' })).toBeVisible();
    await page.getByLabel('Usuário', { exact: true }).fill('recovery-owner');
    await page.getByLabel('Senha', { exact: true }).fill(p.password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Sair', exact: true })).toBeVisible();
    verificationStep = 'customer-ui';
    await page.goto(p.origin + '/#customers');
    await page.getByRole('button', { name: 'Novo cliente', exact: true }).first().click();
    const customerName = 'Synthetic offline recovered ' + randomUUID().slice(0, 8);
    await page.getByLabel('Nome do cliente', { exact: true }).fill(customerName);
    await page.getByRole('button', { name: 'Salvar cliente', exact: true }).click();
    await expect(page.getByRole('heading', { name: customerName, exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    const product = (await request(page, 'GET', '/products/' + p.productId)).product as {
      id: string;
      code: string;
      name: string;
      version: number;
      sellingPriceCents: number;
    };
    // Historic batches may now be expired. Receive genuinely eligible synthetic
    // units through normal workflows before new checkout; never bypass expiry.
    const command = (suffix: string, payload: unknown) =>
      request(page, 'POST', suffix, { key: randomUUID(), payload });
    verificationStep = 'production-receipt-and-batch-sequence';
    const day = (await request(page, 'GET', '/system/status')).businessDate;
    const plan = await command('/production', {
      productId: product.id,
      plannedQuantity: 2,
      plannedDate: day,
    });
    await command('/production/' + plan.targetId + '/transition', { version: 1, action: 'START' });
    await command('/production/' + plan.targetId + '/complete', {
      version: 2,
      actualQuantity: 2,
      batch: {
        reference: 'Synthetic restored production ' + randomUUID().slice(0, 8),
        expiresAt: '2099-01-01',
      },
    });
    await command('/inventory/receipts', {
      productId: product.id,
      quantity: 2,
      supplierReference: 'Synthetic restored supplier',
      batch: {
        reference: 'Synthetic restored purchased ' + randomUUID().slice(0, 8),
        expiresAt: '2099-01-01',
      },
    });
    verificationStep = 'pos-ui';
    await page.goto(p.origin + '/#sales');
    await page.getByRole('button', { name: 'Nova venda de balcão', exact: true }).click();
    await page
      .getByRole('dialog')
      .getByRole('searchbox', { name: 'Buscar produto para venda' })
      .fill(product.name);
    await page
      .getByRole('dialog')
      .getByRole('button', { name: `Adicionar ${product.name}`, exact: true })
      .click();
    await page.getByLabel('Forma de pagamento', { exact: true }).selectOption('CASH');
    await page.getByLabel('Dinheiro recebido em R$').fill('25,00');
    await page
      .getByLabel('Confirmo que o valor integral foi recebido e conferido fora do sistema.')
      .check();
    await page
      .getByRole('button', { name: 'Confirmar venda, pagamento e entrega', exact: true })
      .click();
    await expect(
      page.getByRole('dialog').getByRole('heading', { name: /Pedido PED-/ }),
    ).toBeVisible();
    await expect(page.getByRole('dialog')).toContainText('Entregue');
    await page.keyboard.press('Escape');
    verificationStep = 'whatsapp-payment-pickup';
    const draft = await command('/orders', {
      source: 'WHATSAPP',
      customerId: p.customerId,
      pickupLocal: pickupLocalOf(new Date(Date.now() + 7200000)),
      lines: [
        {
          productId: product.id,
          productVersion: product.version,
          unitPriceCents: product.sellingPriceCents,
          quantity: 1,
        },
      ],
    });
    await command('/orders/' + draft.targetId + '/confirm', {
      version: 1,
      expectedTotalCents: String(product.sellingPriceCents),
    });
    await command('/orders/' + draft.targetId + '/payment', {
      version: 2,
      payment: {
        method: 'PIX',
        amountCents: String(product.sellingPriceCents),
        manuallyConfirmed: true,
      },
    });
    let order = (await request(page, 'GET', '/orders/' + draft.targetId)).order;
    await command('/orders/' + draft.targetId + '/progress', {
      version: order.version,
      to: 'PREPARING',
    });
    order = (await request(page, 'GET', '/orders/' + draft.targetId)).order;
    await command('/orders/' + draft.targetId + '/progress', {
      version: order.version,
      to: 'READY',
    });
    order = (await request(page, 'GET', '/orders/' + draft.targetId)).order;
    await command('/orders/' + draft.targetId + '/handover', { version: order.version });
    for (const route of ['products', 'inventory', 'production', 'orders', 'cash', 'reports']) {
      await page.goto(p.origin + '/#' + route);
      await expect(page.getByRole('button', { name: 'Sair', exact: true })).toBeVisible();
    }
    verificationStep = 'cash-closing-and-reconciliation';
    await command('/cash/movements', {
      sessionId: p.session2,
      kind: 'CASH_ADDITION',
      amountCents: '100',
      reason: 'Synthetic offline physical addition',
    });
    const cash = await request(page, 'GET', '/cash/sessions/' + p.session2);
    expect(cash.totals.expectedCents).toBe('5300'); // 3200 + cash sale 2000 + addition 100; Pix excluded
    await command('/cash/close', {
      sessionId: p.session2,
      activityVersion: cash.session.activityVersion,
      countedCents: '5300',
      confirmed: true,
    });
    await command('/cash-sessions', { openingFloatCents: '1000' });
    const rec = await request(page, 'GET', '/inventory/products/' + product.id + '/reconciliation');
    expect(rec.consistent).toBe(true);
    const closed = await request(page, 'GET', '/cash/sessions/' + p.session2);
    expect(closed.reconciliation.consistent).toBe(true);
    const reports = await request(
      page,
      'GET',
      '/reports/daily?' + new URLSearchParams({ from: '2026-10-14', to: '2026-10-15' }),
    );
    expect(
      reports.items.find((r: { cells: { day: string } }) => r.cells.day === '2026-10-14').cells.net,
    ).toBe('4800');
    verificationStep = 'external-request-summary';
    expect(externalAttempts).toBe(1); // deliberate blocked sentinel only; no app remote dependency
    expect(localRequests).toBeGreaterThan(40);
    await jsonFile(path.join(folder, 'browser-evidence.json'), {
      restoredLogin: true,
      restoredCookieRejected: true,
      setupClosed: true,
      externalRequestGuard: 'ACTIVE',
      externalSentinelBlocked: true,
      appExternalAttempts: 0,
      localRequests,
      workflows: [
        'customer-ui',
        'pos-ui',
        'production-start-complete',
        'purchased-receipt',
        'whatsapp-confirm-pay-pickup',
        'cash-addition-close-open',
        'inventory-reconciliation',
        'historical-report',
      ],
      physicalCashExpected: '5300',
      physicalDisconnectPilot: 'NOT_EXECUTED',
    });
    return { step: 'verify-browser', passed: true, localRequests, appExternalAttempts: 0 };
  } finally {
    await context.close();
    await browser.close();
  }
}
async function main() {
  const folder = await directory();
  const step = process.argv[2];
  if (step === 'prepare') return prepare(folder);
  await noLinks(folder);
  const p = planSchema.parse(await jsonRead(path.join(folder, 'plan.json')));
  if (step === 'verify-browser') return browserVerify(folder, p);
  if (step === 'capture') {
    await jsonFile(
      path.join(folder, 'persistence-fingerprints.json'),
      await fingerprints(p.restoredUrl),
    );
    return { step, state: 'CAPTURED' };
  }
  if (step === 'verify-persistence') {
    expect(await fingerprints(p.restoredUrl)).toEqual(
      await jsonRead(path.join(folder, 'persistence-fingerprints.json')),
    );
    const db = createDatabase(p.restoredUrl);
    try {
      const auth = new AuthService(db.client!, () => new Date(), p.secret);
      expect((await auth.state()).initialized).toBe(true);
      const login = await auth.login(
        'recovery-owner',
        p.password,
        undefined,
        'synthetic-post-restart-login',
      );
      const session = await auth.session(login.token),
        principal = { userId: session.userId, sessionId: session.id };
      for (const id of [p.session1, p.session2])
        expect(
          (
            await new CashService(auth, () => new Date()).reconcile(
              principal,
              id,
              'synthetic-post-restart-reconcile',
            )
          ).consistent,
        ).toBe(true);
      const { ReportingService } = await import('../apps/api/src/reports/service.js');
      const report = await new ReportingService(auth, () => new Date()).table(
        principal,
        'daily',
        reportQuery.parse({ from: '2026-10-14', to: '2026-10-15' }),
      );
      expect(report.items.find((r) => r.cells.day === '2026-10-14')!.cells.net).toBe('4800');
    } finally {
      await db.close();
    }
    return {
      step,
      fingerprints: 'MATCH',
      setup: 'CLOSED',
      login: 'PASSED',
      cash: 'RECONCILED',
      report: 'MATCH',
    };
  }
  if (step === 'status')
    return {
      prepared: true,
      backupId: p.backupId,
      evidenceFiles: (await readdir(folder)).filter((n) => n.endsWith('-evidence.json')),
      origin: p.origin,
    };
  refuse('USAGE_REQUIRED');
}
main()
  .then((result) => process.stdout.write(JSON.stringify(result, null, 2) + '\n'))
  .catch((error) => {
    process.stderr.write(
      JSON.stringify({
        status: 'FAILED',
        code: error instanceof OperationError ? error.code : 'REHEARSAL_FAILED',
        step: verificationStep,
      }) + '\n',
    );
    process.exitCode = 1;
  });
