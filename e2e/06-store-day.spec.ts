import { randomUUID } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { cashDetailDto, dashboardResult, pickupLocalOf, shiftBusinessDate } from '@pommier/shared';
import { ensureOwner, mutationHeaders } from './auth-fixture.js';

async function read(page: Page, route: string) {
  const response = await page.request.get('/api' + route);
  expect(response.status(), route).toBe(200);
  return response.json();
}

async function post(page: Page, route: string, data: unknown, status = 200) {
  const response = await page.request.post('/api' + route, { headers: mutationHeaders, data });
  expect(response.status(), route).toBe(status);
  return response.json();
}

const command = (page: Page, route: string, payload: unknown, key = randomUUID()) =>
  post(page, route, { key, payload });

async function confirm(page: Page, name: string) {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name, exact: true }).click();
  await expect(dialog.getByRole('heading', { name, exact: true })).toBeVisible();
  await dialog.getByRole('button', { name, exact: true }).click();
}

test('one store day reconciles production, sales, pickup, refund, cash and owner dashboard', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  await ensureOwner(page);
  const suffix = randomUUID().slice(0, 8);
  const before = dashboardResult.parse(await read(page, '/reports/dashboard'));
  const today = before.businessDate;
  const expiresAt = shiftBusinessDate(today, 5);
  // The regression suite may leave its own unrelated cash session open. Isolate the shift.
  if (before.cash) {
    const previous = cashDetailDto.parse(await read(page, '/cash/sessions/' + before.cash.id));
    await command(page, '/cash/close', {
      sessionId: previous.session.id,
      activityVersion: previous.session.activityVersion,
      countedCents: previous.totals.expectedCents,
      confirmed: true,
    });
  }
  await page.goto('/#cash');
  const openCash = page.getByRole('button', { name: 'Abrir caixa', exact: true });
  await openCash.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const float = dialog.getByLabel('Fundo inicial contado em R$');
  await expect(float).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Cancelar', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(float).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(openCash).toBeFocused();
  await page.keyboard.press('Enter');
  await dialog.getByLabel('Fundo inicial contado em R$').fill('100,00');
  await dialog.getByRole('button', { name: 'Confirmar abertura' }).press('Enter');
  await expect(dialog).not.toBeVisible();
  const sessionId = (await read(page, '/cash/current')).session.id as string;

  // Catalog and source setup use supported APIs; the sale, pickup and close use the UI.
  const categoryId = (
    await post(page, '/categories', { name: `Simulação do turno ${suffix}` }, 201)
  ).category.id;
  const product = async (code: string, name: string, sellingPriceCents: number, origin: string) =>
    (
      await post(
        page,
        '/products',
        {
          categoryId,
          code: `P9-${code}-${suffix}`,
          name: `${name} teste ${suffix}`,
          origin,
          sellingPriceCents,
        },
        201,
      )
    ).product as {
      id: string;
      code: string;
      name: string;
      version: number;
      sellingPriceCents: number;
    };
  const made = await product('A', 'Bolo', 1250, 'PRODUCED');
  const bought = await product('B', 'Quiche', 1800, 'PURCHASED');
  const customer = (await post(page, '/customers', { name: `Cliente fictício ${suffix}` }, 201))
    .customer;
  const plan = await command(page, '/production', {
    productId: made.id,
    plannedQuantity: 12,
    plannedDate: today,
  });
  await command(page, `/production/${plan.targetId}/transition`, { version: 1, action: 'START' });
  const stockKey = randomUUID();
  const complete = {
    version: 2,
    actualQuantity: 10,
    batch: { reference: `FAB-${suffix}`, expiresAt },
  };
  const madeLot = await command(page, `/production/${plan.targetId}/complete`, complete, stockKey);
  expect(await command(page, `/production/${plan.targetId}/complete`, complete, stockKey)).toEqual(
    madeLot,
  );
  await command(page, '/inventory/receipts', {
    productId: bought.id,
    quantity: 6,
    supplierReference: 'Fornecedor fictício',
    batch: { reference: `REC-${suffix}`, expiresAt },
  });
  const batches = async (id: string) =>
    (await read(page, `/inventory/products/${id}/batches`)).items;
  expect(await batches(made.id)).toHaveLength(1);
  const batch = (await batches(made.id))[0];
  await command(page, '/inventory/waste', {
    productId: made.id,
    batchId: batch.id,
    version: batch.version,
    quantity: 1,
    reason: 'DAMAGED',
  });

  const add = async (p: typeof made) => {
    await dialog.getByRole('searchbox', { name: 'Buscar produto para venda' }).fill(p.name);
    await dialog.getByRole('button', { name: `Adicionar ${p.name}`, exact: true }).click();
  };
  const pay = async (method: 'CASH' | 'PIX' | 'DEBIT_CARD') => {
    await dialog.getByLabel('Forma de pagamento', { exact: true }).selectOption(method);
    await dialog
      .getByLabel('Confirmo que o valor integral foi recebido e conferido fora do sistema.')
      .check();
  };
  const sale = async () => {
    await page.goto('/#sales');
    await page.getByRole('button', { name: 'Nova venda de balcão', exact: true }).click();
    await add(made);
  };
  const submitSale = dialog.getByRole('button', {
    name: 'Confirmar venda, pagamento e entrega',
    exact: true,
  });
  await sale();
  await dialog.getByLabel(`Quantidade de ${made.name}`, { exact: true }).fill('2');
  await pay('CASH');
  await dialog.getByLabel('Dinheiro recebido em R$').fill('30,00');
  await expect(dialog).toContainText('R$\u00a05,00');
  await expect(page.getByRole('dialog')).toBeInViewport();
  await submitSale.press('Enter');
  await expect(dialog).toContainText('Comprovante interno não fiscal');
  await page.keyboard.press('Escape');

  await page.goto('/#orders');
  await page.getByRole('button', { name: 'Novo pedido manual' }).click();
  await add(bought);
  await dialog.getByLabel(`Quantidade de ${bought.name}`, { exact: true }).fill('2');
  await dialog.getByRole('searchbox', { name: 'Buscar cliente para o pedido' }).fill(customer.name);
  await dialog.getByLabel('Cliente do pedido', { exact: true }).selectOption(customer.id);
  await dialog
    .getByLabel('Retirada agendada (horário de Fortaleza)')
    .fill(pickupLocalOf(new Date(Date.now() + 7_200_000)));
  await dialog.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(dialog).toContainText('Rascunho sem reserva');
  await confirm(page, 'Confirmar pedido e reservar');
  await expect(dialog).toContainText('Reservas verificadas');
  expect((await batches(bought.id))[0]).toMatchObject({ physical: '6', reserved: '2' });
  await confirm(page, 'Iniciar preparação');
  await confirm(page, 'Marcar como pronto');
  await expect(dialog.getByRole('button', { name: 'Entregar pedido', exact: true })).toBeDisabled();
  const payButton = dialog.getByRole('button', {
    name: 'Registrar pagamento integral',
    exact: true,
  });
  await payButton.click();
  await pay('DEBIT_CARD');
  await payButton.click();
  await expect(dialog.getByRole('button', { name: 'Entregar pedido', exact: true })).toBeEnabled();
  await confirm(page, 'Entregar pedido');
  await expect(dialog).toContainText('Reserva consumida na entrega');
  await page.keyboard.press('Escape');

  const pending = await command(page, '/orders', {
    source: 'WHATSAPP',
    customerId: customer.id,
    pickupLocal: pickupLocalOf(new Date(Date.now() + 7_200_000)),
    lines: [
      { productId: made.id, productVersion: made.version, unitPriceCents: 1250, quantity: 1 },
    ],
  });
  const path = `/orders/${pending.targetId}`;
  const version = async () => (await read(page, path)).order.version;
  await command(page, path + '/confirm', { version: await version(), expectedTotalCents: '1250' });
  await command(page, path + '/payment', {
    version: await version(),
    payment: { method: 'PIX', amountCents: '1250', manuallyConfirmed: true },
  });
  expect((await batches(made.id))[0]).toMatchObject({ physical: '7', reserved: '1' });
  await command(page, path + '/cancel', {
    version: await version(),
    reason: 'CUSTOMER_REQUEST',
    externalRefundConfirmed: true,
  });
  const cancelled = (await read(page, path)).order;
  expect(cancelled.refund).toMatchObject({ method: 'PIX', amountCents: '1250' });

  await sale();
  await pay('PIX');
  // The server commits; only the browser's first response is interrupted.
  await page.route(
    '**/api/sales/checkout',
    async (route) => {
      expect((await route.fetch()).status()).toBe(200);
      await route.abort('failed');
    },
    { times: 1 },
  );
  await submitSale.press('Enter');
  await expect(
    dialog.getByRole('heading', { name: 'Resultado ainda não confirmado' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Verificar resultado', exact: true }).click();
  await expect(dialog).toContainText('Comprovante interno não fiscal');
  await page.keyboard.press('Escape');

  const cashPath = `/cash/sessions/${sessionId}`;
  await command(page, '/cash/movements', {
    sessionId,
    kind: 'CASH_ADDITION',
    amountCents: '1000',
    reason: 'Suprimento fictício do turno',
  });
  await command(page, '/cash/movements', {
    sessionId,
    kind: 'CASH_WITHDRAWAL',
    amountCents: '500',
    reason: 'Sangria fictícia do turno',
  });
  await page.goto('/#cash');
  await expect(page.getByLabel('Valores físicos do caixa')).toContainText('R$\u00a0130,00');
  await page.getByRole('button', { name: 'Fechar caixa', exact: true }).click();
  await dialog.getByLabel('Valor contado em R$').fill('129,50');
  await dialog.getByLabel('Confirmo a contagem e o fechamento definitivo desta sessão.').check();
  const close = dialog.getByRole('button', { name: 'Confirmar fechamento', exact: true });
  const reason = dialog.getByLabel('Justificativa da diferença', { exact: true });
  await close.press('Enter');
  await expect(reason).toBeFocused();
  expect(await reason.evaluate((field: HTMLTextAreaElement) => field.validity.valueMissing)).toBe(
    true,
  );
  await reason.fill('Diferença fictícia de cinquenta centavos');
  await close.press('Enter');
  await expect(page.getByRole('heading', { name: 'Fechamento preservado' })).toBeVisible();
  const closed = cashDetailDto.parse(await read(page, cashPath));
  expect(closed.totals.expectedCents).toBe('13000');
  expect(closed.payments.total).toBe(4);
  expect(closed.refunds.total).toBe(1);
  expect(closed.reconciliation).toMatchObject({
    consistent: true,
    operationalDifferenceCents: '-50',
  });
  expect((await batches(made.id))[0]).toMatchObject({ physical: '6', reserved: '0' });
  expect((await batches(bought.id))[0]).toMatchObject({ physical: '4', reserved: '0' });
  await page.screenshot({ path: info.outputPath('synthetic-close-1366x768.png'), fullPage: true });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'O dia da loja' })).toBeVisible();
  const after = dashboardResult.parse(await read(page, '/reports/dashboard'));
  expect(after.businessDate).toBe(today);
  for (const [key, delta] of Object.entries({
    fulfilled: 3,
    net: 7350,
    received: 8600,
    refunded: 1250,
    receiptsNet: 7350,
    produced: 10,
    purchased: 6,
    wasted: 1,
  }) as [keyof typeof after.metrics, number][]) {
    expect(BigInt(after.metrics[key]) - BigInt(before.metrics[key]), key).toBe(BigInt(delta));
  }
  expect(after.latestClosed).toMatchObject({
    id: sessionId,
    differenceCents: '-50',
    consistent: true,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect(
    (
      await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    ).violations.map((v) => v.id),
  ).toEqual([]);
  await page.screenshot({
    path: info.outputPath('synthetic-dashboard-1366x768.png'),
    fullPage: true,
  });
});
