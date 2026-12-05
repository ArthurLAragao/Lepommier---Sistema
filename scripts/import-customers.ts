/**
 * Initial customer load from the store's own spreadsheet, exported as the system CSV template
 * (UTF-8, semicolon, headers name;phone;email;birthday;cpf;address;notes).
 *
 * Usage (DATABASE_URL must point at the intended database, local or cloud):
 *   node --env-file=<private env> --import tsx scripts/import-customers.ts <file.csv> --owner <login>
 *   ... add --apply to write. Without --apply it is a dry run that writes nothing.
 *
 * Every row goes through the same validation as the in-app import (customerCreateSchema).
 * Existing customers are never changed: a row that matches an existing CPF, phone, e-mail or
 * name is skipped and reported, so running the command twice does not duplicate anyone.
 * Output shows only line numbers, counts and field names: never names, phones or documents.
 */
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { businessDateOf, importFields, type ImportMapping } from '@pommier/shared';
import { createDatabase } from '../apps/api/src/database.js';
import { AuthService } from '../apps/api/src/auth/service.js';
import { RegistryService } from '../apps/api/src/registry/service.js';
import { parseCustomerCsv, mapCsvRows, fileDuplicates } from '../apps/api/src/registry/csv.js';
import { AppError } from '../apps/api/src/errors.js';

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index > -1 ? process.argv[index + 1] : undefined;
}

async function main() {
  const file = process.argv[2];
  const owner = argument('--owner');
  const apply = process.argv.includes('--apply');
  if (!file || file.startsWith('--') || !owner)
    throw new AppError(
      400,
      'USAGE',
      'Uso: import-customers.ts <arquivo.csv> --owner <usuário proprietário> [--apply]',
    );
  const url = process.env.DATABASE_URL;
  if (!url) throw new AppError(400, 'DATABASE_REQUIRED', 'Configure DATABASE_URL.');

  const clock = () => new Date();
  const parsed = parseCustomerCsv(readFileSync(file, 'utf8'), ';');
  const mapping = Object.fromEntries(
    importFields.filter((field) => parsed.headers.includes(field)).map((f) => [f, f]),
  ) as ImportMapping;
  const rows = mapCsvRows(parsed, mapping, businessDateOf(clock()));
  fileDuplicates(rows);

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
    const registry = new RegistryService(new AuthService(prisma, clock, undefined), clock);
    const requestId = randomUUID();
    const summary = { created: 0, invalid: 0, duplicateInFile: 0, alreadyRegistered: 0 };
    const notes: string[] = [];

    await prisma.$transaction(
      async (tx) => {
        for (const row of rows) {
          const line = row.row + 1; // header is line 1
          if (!row.customer) {
            summary.invalid++;
            notes.push(
              `linha ${line}: inválida (${row.errors.map((e) => e.split(':')[0]).join(', ')})`,
            );
            continue;
          }
          if (row.duplicates.length) {
            summary.duplicateInFile++;
            notes.push(`linha ${line}: repete a linha ${row.duplicates[0]?.row ?? '?'} do arquivo`);
            continue;
          }
          const cpfTaken = row.customer.cpf
            ? await tx.customer.findFirst({
                where: { cpf: row.customer.cpf },
                select: { id: true },
              })
            : null;
          const matches = await registry.duplicates(tx, row.customer, 'OWNER');
          if (cpfTaken || matches.length) {
            summary.alreadyRegistered++;
            notes.push(
              `linha ${line}: já cadastrado (${cpfTaken ? 'CPF' : [...new Set(matches.map((m) => m.type))].join('/')}); mantido sem alteração`,
            );
            continue;
          }
          if (apply) await registry.createRecord(tx, row.customer, actor.id, requestId);
          summary.created++;
        }
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
    report(summary, notes, apply);
  } finally {
    await connection.close();
  }

  function report(summary: Record<string, number>, notes: string[], applied: boolean) {
    process.stdout.write(
      `${applied ? 'Importação concluída' : 'Simulação (nada foi gravado)'}: ` +
        `${summary.created} a criar/criados, ${summary.alreadyRegistered} já existentes, ` +
        `${summary.duplicateInFile} repetidos no arquivo, ${summary.invalid} inválidos.\n`,
    );
    for (const note of notes) process.stdout.write(`  · ${note}\n`);
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    error instanceof AppError
      ? `${error.message}\n`
      : 'Importação não concluída. Nenhum cliente foi gravado.\n',
  );
  process.exitCode = 1;
});
