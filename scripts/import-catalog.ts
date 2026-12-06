/**
 * Initial product catalog load from the store's menu export
 * (UTF-8, semicolon, quoted; headers cardapio;pagina_pdf;categoria;produto;apresentacao;
 * peso_g;volume_ml;quantidade_un;preco_brl;observacoes).
 *
 * Usage (DATABASE_URL must point at the intended database, local or cloud):
 *   node --env-file=<private env> --import tsx scripts/import-catalog.ts <file.csv> --owner <login>
 *   ... add --apply to write. Without --apply it is a dry run that writes nothing.
 *
 * Organization:
 *  - Each menu section becomes a numbered category ("01 · Tortas de frutas"), in menu order.
 *  - Each size/presentation is its own sellable product, because each has its own price.
 *  - Codes are 4 digits: category number + position inside the category (0101, 0102, …, 1562),
 *    so ordering by code follows the menu.
 * Every record goes through the same zod contracts as the Produtos screen and writes the same
 * audit events. Existing categories (same name) are reused; existing product codes are kept
 * unchanged and reported, so running twice does not duplicate anything.
 */
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { categorySchema, nameKey, productCreateSchema } from '@pommier/shared';
import { createDatabase } from '../apps/api/src/database.js';
import { audit } from '../apps/api/src/auth/service.js';
import { AppError } from '../apps/api/src/errors.js';

type Row = {
  line: number;
  menu: string;
  page: string;
  category: string;
  product: string;
  presentation: string;
  quantity: string;
  weight: string;
  price: string;
  notes: string;
};

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index > -1 ? process.argv[index + 1] : undefined;
}

/** Minimal parser for the fully quoted, semicolon-separated export. */
function parseRows(text: string): Row[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const cells = (line: string) => {
    const out: string[] = [];
    let current = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i]!;
      if (quoted) {
        if (c === '"' && line[i + 1] === '"') {
          current += '"';
          i++;
        } else if (c === '"') quoted = false;
        else current += c;
      } else if (c === '"') quoted = true;
      else if (c === ';') {
        out.push(current);
        current = '';
      } else current += c;
    }
    out.push(current);
    return out.map((v) => v.trim());
  };
  const header = cells(lines[0] ?? '');
  const expected = [
    'cardapio',
    'pagina_pdf',
    'categoria',
    'produto',
    'apresentacao',
    'peso_g',
    'volume_ml',
    'quantidade_un',
    'preco_brl',
    'observacoes',
  ];
  if (header.join(';') !== expected.join(';'))
    throw new AppError(400, 'CATALOG_HEADER', 'Cabeçalho do catálogo diferente do esperado.');
  return lines.slice(1).flatMap((line, index) => {
    if (!line.trim()) return [];
    const [menu, page, category, product, presentation, weight, , quantity, price, notes] =
      cells(line);
    return [
      {
        line: index + 2,
        menu: menu ?? '',
        page: page ?? '',
        category: category ?? '',
        product: product ?? '',
        presentation: presentation ?? '',
        quantity: quantity ?? '',
        weight: weight ?? '',
        price: price ?? '',
        notes: notes ?? '',
      },
    ];
  });
}

function cents(value: string): number {
  if (!/^\d{1,6}(,\d{2})?$/.test(value)) return Number.NaN;
  const [reais, centavos = '00'] = value.split(',');
  return Number(reais) * 100 + Number(centavos);
}

const frozen = (row: Row) => row.category === 'Congelados';
const perKg = (row: Row) => row.presentation.toLowerCase() === 'por kg';

function productName(row: Row) {
  const size = perKg(row) ? 'por kg' : row.presentation;
  const base =
    row.category === 'Quiches'
      ? `Quiche ${row.product.charAt(0).toLowerCase()}${row.product.slice(1)}`
      : row.product;
  return `${base}${size ? ` — ${size}` : ''}${frozen(row) ? ' (congelado)' : ''}`;
}

function description(row: Row) {
  const parts: string[] = [];
  if (row.notes) parts.push(row.notes.includes(' / ') ? `Sabores: ${row.notes}` : row.notes);
  if (perKg(row)) parts.push('Preço por quilo.');
  parts.push(`Cardápio ${row.menu}, página ${row.page}.`);
  return parts.map((p) => (/[.!?]$/.test(p) ? p : `${p}.`)).join(' ');
}

/** Keeps menu order, but lists the sizes of one dish by weight (lightest first). */
function byWeight(rows: Row[]) {
  const key = (row: Row) => `${row.category}|${row.product}`;
  const first = new Map<string, number>();
  rows.forEach((row, i) => {
    if (!first.has(key(row))) first.set(key(row), i);
  });
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => {
      const group = first.get(key(a.row))! - first.get(key(b.row))!;
      if (group) return group;
      const wa = Number(a.row.weight) || 0;
      const wb = Number(b.row.weight) || 0;
      return wa && wb ? wa - wb : a.i - b.i;
    })
    .map(({ row }) => row);
}

export function planCatalog(input: Row[]) {
  const rows = byWeight(input);
  const categories: { name: string; number: number }[] = [];
  const counters = new Map<string, number>();
  const products = rows.map((row) => {
    let category = categories.find((c) => c.name.endsWith(` · ${row.category}`));
    if (!category) {
      const number = categories.length + 1;
      category = { name: `${String(number).padStart(2, '0')} · ${row.category}`, number };
      categories.push(category);
    }
    const position = (counters.get(category.name) ?? 0) + 1;
    counters.set(category.name, position);
    if (position > 99)
      throw new AppError(400, 'CATALOG_TOO_LARGE', 'Categoria com mais de 99 itens.');
    return {
      line: row.line,
      categoryName: category.name,
      input: {
        code: `${String(category.number).padStart(2, '0')}${String(position).padStart(2, '0')}`,
        name: productName(row),
        description: description(row),
        origin: row.category === 'Bebidas' ? ('PURCHASED' as const) : ('PRODUCED' as const),
        sellingPriceCents: cents(row.price),
        estimatedCostCents: null,
        active: true,
        storageInstructions: frozen(row) ? 'Manter congelado.' : null,
        shelfLifeReference: null,
        allowZeroPrice: false,
      },
    };
  });
  return { categories, products };
}

async function main() {
  const file = process.argv[2];
  const owner = argument('--owner');
  const apply = process.argv.includes('--apply');
  if (!file || file.startsWith('--') || !owner)
    throw new AppError(
      400,
      'USAGE',
      'Uso: import-catalog.ts <arquivo.csv> --owner <usuário proprietário> [--apply]',
    );
  const url = process.env.DATABASE_URL;
  if (!url) throw new AppError(400, 'DATABASE_REQUIRED', 'Configure DATABASE_URL.');

  const plan = planCatalog(parseRows(readFileSync(file, 'utf8')));
  // Validate everything before touching the database.
  const invalid: string[] = [];
  for (const category of plan.categories)
    if (!categorySchema.safeParse({ name: category.name }).success)
      invalid.push(`categoria ${category.name}`);
  const seenNames = new Set<string>();
  for (const product of plan.products) {
    const parsed = productCreateSchema.safeParse({ ...product.input, categoryId: randomUUID() });
    if (!parsed.success)
      invalid.push(
        `linha ${product.line}: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`,
      );
    const key = nameKey(product.input.name);
    if (seenNames.has(key)) invalid.push(`linha ${product.line}: nome repetido no arquivo`);
    seenNames.add(key);
  }
  if (invalid.length) {
    process.stderr.write(
      `Catálogo com problemas, nada foi gravado:\n  · ${invalid.join('\n  · ')}\n`,
    );
    process.exitCode = 1;
    return;
  }

  const connection = createDatabase(url);
  try {
    const prisma = connection.client;
    if (!prisma) throw new Error('No database client');
    const actor = await prisma.user.findUnique({
      where: { loginIdentifier: owner },
      select: { id: true, role: true, active: true },
    });
    if (!actor || actor.role !== 'OWNER' || !actor.active)
      throw new AppError(
        403,
        'OWNER_REQUIRED',
        'Informe o usuário de um proprietário ativo deste banco.',
      );
    const requestId = randomUUID();
    const now = () => new Date();
    const summary = { categoriesCreated: 0, categoriesReused: 0, created: 0, kept: 0 };
    const notes: string[] = [];

    await prisma.$transaction(
      async (tx) => {
        const categoryIds = new Map<string, string>();
        for (const category of plan.categories) {
          const existing = await tx.category.findUnique({
            where: { nameKey: nameKey(category.name) },
            select: { id: true, active: true },
          });
          if (existing) {
            if (!existing.active)
              throw new AppError(
                409,
                'CATEGORY_INACTIVE',
                `A categoria "${category.name}" existe e está desativada. Reative-a antes.`,
              );
            summary.categoriesReused++;
            categoryIds.set(category.name, existing.id);
            continue;
          }
          summary.categoriesCreated++;
          if (!apply) {
            categoryIds.set(category.name, randomUUID());
            continue;
          }
          const created = await tx.category.create({
            data: { name: category.name, nameKey: nameKey(category.name), active: true },
            select: { id: true },
          });
          await audit(tx, 'CATEGORY_CREATED', requestId, actor.id, created.id, now(), {
            fields: 'name,active',
            active: true,
          });
          categoryIds.set(category.name, created.id);
        }

        for (const product of plan.products) {
          const input = productCreateSchema.parse({
            ...product.input,
            categoryId: categoryIds.get(product.categoryName),
          });
          const existing = await tx.product.findUnique({
            where: { code: input.code },
            select: { nameKey: true },
          });
          if (existing) {
            summary.kept++;
            if (existing.nameKey !== nameKey(input.name))
              notes.push(`código ${input.code} já usado por outro produto; mantido sem alteração`);
            continue;
          }
          summary.created++;
          if (!apply) continue;
          const created = await tx.product.create({
            data: {
              code: input.code,
              name: input.name,
              nameKey: nameKey(input.name),
              categoryId: input.categoryId,
              description: input.description ?? null,
              origin: input.origin,
              sellingPriceCents: input.sellingPriceCents,
              estimatedCostCents: null,
              active: true,
              storageInstructions: input.storageInstructions ?? null,
              shelfLifeReference: null,
            },
            select: { id: true },
          });
          await audit(tx, 'PRODUCT_CREATED', requestId, actor.id, created.id, now(), {
            fields:
              'code,name,categoryId,description,origin,active,storageInstructions,shelfLifeReference',
            active: true,
          });
          await audit(tx, 'PRODUCT_PRICE_CHANGED', requestId, actor.id, created.id, now(), {
            price: input.sellingPriceCents,
            reason: 'INITIAL_PRICE',
          });
        }
      },
      { timeout: 180_000, maxWait: 10_000 },
    );

    process.stdout.write(
      `${apply ? 'Importação concluída' : 'Simulação (nada foi gravado)'}: ` +
        `${summary.categoriesCreated} categorias novas, ${summary.categoriesReused} já existentes; ` +
        `${summary.created} produtos a criar/criados, ${summary.kept} códigos já existentes.\n`,
    );
    for (const note of notes) process.stdout.write(`  · ${note}\n`);
    if (process.argv.includes('--list'))
      for (const category of plan.categories) {
        process.stdout.write(`\n${category.name}\n`);
        for (const p of plan.products.filter((x) => x.categoryName === category.name))
          process.stdout.write(
            `  ${p.input.code}  ${p.input.name}  R$ ${(p.input.sellingPriceCents / 100).toFixed(2).replace('.', ',')}\n`,
          );
      }
  } finally {
    await connection.close();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    error instanceof AppError
      ? `${error.message}\n`
      : 'Importação não concluída. Nenhum produto foi gravado.\n',
  );
  process.exitCode = 1;
});
