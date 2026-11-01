import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { chmod, lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

/** Only these codes reach the terminal. Native stderr can contain SQL and PII. */
export class OperationError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
export function refuse(code: string): never {
  throw new OperationError(code);
}
export function localTarget(raw: string | undefined) {
  try {
    const u = new URL(raw ?? '');
    // WHATWG URL removes dot segments before exposing pathname. Refuse that
    // normalization rather than silently selecting a different maintenance DB.
    const originalPath = raw?.match(/^[^:]+:\/\/[^/?#]+(\/[^?#]*)?(?:[?#]|$)/)?.[1] ?? '';
    const database = decodeURIComponent(u.pathname.slice(1));
    const user = decodeURIComponent(u.username);
    const password = decodeURIComponent(u.password);
    if (
      !['postgres:', 'postgresql:'].includes(u.protocol) ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) ||
      !/^[a-z][a-z0-9_]{0,62}$/.test(database) ||
      decodeURIComponent(originalPath) !== decodeURIComponent(u.pathname) ||
      !user ||
      Number(u.port || '5432') < 1 ||
      /[\r\n\0]/.test(user + password) ||
      u.hash ||
      [...u.searchParams].some(([k, v]) => k !== 'schema' || v !== 'public')
    )
      refuse('LOCAL_DATABASE_REQUIRED');
    return {
      host: u.hostname.replace(/^\[|\]$/g, ''),
      port: u.port || '5432',
      database,
      user,
      password,
    };
  } catch {
    return refuse('LOCAL_DATABASE_REQUIRED');
  }
}
export type Target = ReturnType<typeof localTarget>;
export function client(target: Target, database = target.database) {
  return new pg.Client({
    host: target.host,
    port: Number(target.port),
    database,
    user: target.user,
    password: target.password,
    connectionTimeoutMillis: 3000,
    query_timeout: 30000,
    application_name: 'pommier_local_maintenance',
  });
}
export async function connect(target: Target, database?: string) {
  const c = client(target, database);
  try {
    await c.connect();
    return c;
  } catch {
    await c.end().catch(() => {});
    return refuse('DATABASE_UNAVAILABLE');
  }
}
export async function assertApplicationRole(c: Awaited<ReturnType<typeof connect>>, role?: string) {
  const result = await c.query<{ unsafe: boolean; login: boolean }>(
    `WITH RECURSIVE members AS (
      SELECT oid FROM pg_roles WHERE rolname=COALESCE($1::text,current_user)
      UNION SELECT a.roleid FROM pg_auth_members a JOIN members m ON a.member=m.oid
    ) SELECT bool_or(r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls) unsafe,
      (SELECT rolcanlogin FROM pg_roles WHERE rolname=COALESCE($1::text,current_user)) login
      FROM pg_roles r JOIN members m ON r.oid=m.oid`,
    [role ?? null],
  );
  if (!result.rows[0]?.login || result.rows[0].unsafe) refuse('APPLICATION_ROLE_TOO_PRIVILEGED');
}
export const projectRoot = path.resolve(import.meta.dirname, '../..');
export function isWithin(parent: string, child: string) {
  const r = path.relative(parent, child);
  return !r || (!r.startsWith('..' + path.sep) && r !== '..' && !path.isAbsolute(r));
}
export async function noLinks(value: string) {
  let p = path.resolve(value);
  while (true) {
    const s = await lstat(p);
    if (s.isSymbolicLink()) refuse('LINK_REFUSED');
    const next = path.dirname(p);
    if (next === p) break;
    p = next;
  }
}
export async function privateDirectory(directory: string, create = false) {
  if (create) await mkdir(directory, { mode: 0o700 });
  await noLinks(directory);
  if (!(await lstat(directory)).isDirectory()) refuse('DIRECTORY_REQUIRED');
  if (process.platform === 'win32') {
    const who = await native('whoami.exe', ['/user', '/fo', 'csv', '/nh']);
    const sid = who.match(/S-1-5-\d+(?:-\d+)+/)?.[0];
    if (!sid) refuse('PRIVATE_ACL_FAILED');
    // Fresh operation directories belong only to the current Windows operator.
    await native('icacls.exe', [directory, '/inheritance:r', '/grant:r', `*${sid}:(OI)(CI)F`]);
  } else await chmod(directory, 0o700);
}
export async function checkedDirectory(raw: string | undefined) {
  if (!raw || !path.isAbsolute(raw) || raw.startsWith('\\\\'))
    refuse('PRIVATE_DESTINATION_REQUIRED');
  const p = path.resolve(raw);
  if (p === path.parse(p).root || isWithin(projectRoot, p) || isWithin(p, projectRoot))
    refuse('DESTINATION_REFUSED');
  try {
    await noLinks(p);
    return await realpath(p);
  } catch (error) {
    if (error instanceof OperationError) throw error;
    return refuse('PRIVATE_DESTINATION_UNAVAILABLE');
  }
}
export async function sha256(file: string) {
  const hash = createHash('sha256');
  for await (const data of createReadStream(file)) hash.update(data);
  return hash.digest('hex');
}
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export async function jsonFile(file: string, value: unknown) {
  await writeFile(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
}
export async function jsonRead(file: string) {
  if ((await lstat(file)).size > 128 * 1024) refuse('METADATA_TOO_LARGE');
  await noLinks(file);
  return JSON.parse(await readFile(file, 'utf8')) as unknown;
}
export async function native(
  exe: string,
  args: string[],
  options: { env?: NodeJS.ProcessEnv; signal?: AbortSignal; timeout?: number } = {},
) {
  return new Promise<string>((resolve, reject) => {
    let output = '',
      bytes = 0,
      settled = false,
      failure: string | undefined;
    const child = spawn(exe, args, {
      cwd: projectRoot,
      env: options.env ?? process.env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const finish = (error?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
      if (error) reject(new OperationError(error));
      else resolve(output);
    };
    const abort = () => {
      failure = 'INTERRUPTED';
      child.kill();
    };
    const timer = setTimeout(() => {
      failure = 'TOOL_TIMEOUT';
      child.kill();
    }, options.timeout ?? 600000);
    child.stdout.on('data', (b: Buffer) => {
      bytes += b.length;
      if (bytes > 8 * 1024 * 1024) {
        failure = 'TOOL_OUTPUT_LIMIT';
        child.kill();
      } else output += b.toString('utf8');
    });
    // Drain, never serialize, raw tool errors (including rejected row contents).
    child.stderr.on('data', () => {});
    child.once('error', () => finish('TOOL_UNAVAILABLE'));
    child.once('close', (code) => finish(failure ?? (code === 0 ? undefined : 'TOOL_FAILED')));
    options.signal?.addEventListener('abort', abort, { once: true });
    if (options.signal?.aborted) abort();
  });
}
export function toolVersion(output: string, name: 'pg_dump' | 'pg_restore', serverVersion: number) {
  const match = output.trim().match(new RegExp(`^${name} \\(PostgreSQL\\) (\\d+)\\.(\\d+)$`));
  if (
    !match ||
    Number(match[1]) !== 17 ||
    Math.floor(serverVersion / 10000) !== 17 ||
    Number(match[2]) < serverVersion % 10000
  )
    refuse('PG_VERSION_INCOMPATIBLE');
  return `${match[1]}.${match[2]}`;
}
export async function postgresTools(directory: string | undefined, serverVersion: number) {
  if (!directory || !path.isAbsolute(directory)) refuse('PG_TOOLS_REQUIRED');
  await noLinks(directory);
  const names = ['pg_dump', 'pg_restore'] as const;
  const files = names.map((n) =>
    path.join(directory, n + (process.platform === 'win32' ? '.exe' : '')),
  );
  const versions: string[] = [];
  for (let i = 0; i < files.length; i++) {
    await noLinks(files[i]!);
    const version = (await native(files[i]!, ['--version'], { timeout: 10000 })).trim();
    versions.push(toolVersion(version, names[i]!, serverVersion));
  }
  if (versions[0] !== versions[1]) refuse('PG_VERSION_INCOMPATIBLE');
  return { dump: files[0]!, restore: files[1]!, version: versions[0]! };
}
export async function credentials<T>(
  directory: string,
  t: Target,
  action: (env: NodeJS.ProcessEnv) => Promise<T>,
) {
  const file = path.join(directory, `credential-${randomUUID()}`);
  const escape = (v: string) => v.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
  const { unlink } = await import('node:fs/promises');
  const env = { ...process.env };
  let created = false;
  for (const k of Object.keys(env)) if (/^PG|DATABASE_URL|NODE_OPTIONS/.test(k)) delete env[k];
  try {
    await writeFile(file, [t.host, t.port, '*', t.user, t.password].map(escape).join(':') + '\n', {
      flag: 'wx',
      mode: 0o600,
    });
    created = true;
    env.PGPASSFILE = file;
    env.PGCONNECT_TIMEOUT = '3';
    env.PGAPPNAME = 'pommier_local_maintenance';
    return await action(env);
  } finally {
    if (created)
      try {
        await unlink(file);
      } catch {
        refuse('CREDENTIAL_CLEANUP_FAILED');
      }
  }
}
export function connectionArgs(t: Target) {
  return ['--host', t.host, '--port', t.port, '--username', t.user, '--no-password'];
}
