import { mkdtemp, readFile, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { rotatingLog } from './logs.js';

it('bounds log history to five files and discards an oversized chunk', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'pommier-log-test-'));
  const log = rotatingLog(directory, 100);
  for (let i = 0; i < 12; i++) log(Buffer.from(String(i).padStart(2, '0') + 'x'.repeat(78)));
  expect((await readdir(directory)).sort()).toEqual([
    'application.log',
    'application.log.1',
    'application.log.2',
    'application.log.3',
    'application.log.4',
  ]);
  for (const name of await readdir(directory))
    expect((await stat(path.join(directory, name))).size).toBeLessThanOrEqual(100);
  const latest = await readFile(path.join(directory, 'application.log'), 'utf8');
  log(Buffer.from('x'.repeat(101)));
  expect(await readFile(path.join(directory, 'application.log'), 'utf8')).toBe(latest);
  expect(latest.startsWith('11')).toBe(true);
});
