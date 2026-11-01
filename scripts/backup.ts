import {
  backupHistory,
  createBackup,
  initializeBackupDirectory,
  retainBackups,
  selectBackup,
} from './operations/backup.js';
import { restoreBackup } from './operations/restore.js';
import { OperationError, refuse } from './operations/safety.js';

const abort = new AbortController();
process.once('SIGINT', () => abort.abort());
process.once('SIGTERM', () => abort.abort());
async function main() {
  if (process.versions.node.split('.')[0] !== '24') refuse('NODE_24_REQUIRED');
  const [command, ...args] = process.argv.slice(2);
  let result: unknown;
  if (command === 'init' && args.join(' ') === '--confirm-private-directory')
    result = await initializeBackupDirectory(process.env.BACKUP_DIRECTORY);
  else if (command === 'create' && !args.length)
    result = await createBackup(process.env, abort.signal);
  else if (command === 'status' && !args.length) result = await backupHistory(process.env);
  else if (command === 'verify' && args.length === 1) {
    const { manifest } = await selectBackup(process.env, args[0]!);
    result = { backupId: manifest.backupId, status: 'VERIFIED', encrypted: false };
  } else if (command === 'retention' && (!args.length || args.join(' ') === '--apply-retention'))
    result = await retainBackups(process.env, args.length > 0);
  else if (command === 'restore' && args.length === 4 && args[2] === '--confirm-target')
    result = await restoreBackup(process.env, args[0]!, args[1]!, args[3]!, abort.signal);
  else refuse('USAGE_REQUIRED');
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}
main().catch((error) => {
  const code = error instanceof OperationError ? error.code : 'OPERATION_FAILED';
  process.stderr.write(
    JSON.stringify({
      status: 'FAILED',
      code,
      message:
        'Operação não concluída. Consulte o guia de backup/recuperação; nenhum erro bruto ou credencial é exibido.',
    }) + '\n',
  );
  process.exitCode = 1;
});
