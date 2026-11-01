import { appendFileSync, existsSync, renameSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';

/** Directory is initialized/validated privately by the launcher, never an HTTP path. */
export function rotatingLog(directory: string, limit = 5 * 1024 * 1024) {
  const log = path.join(directory, 'application.log');
  return (data: Buffer) => {
    if (data.length > Math.min(limit, 1024 * 1024)) return;
    if (existsSync(log) && statSync(log).size + data.length > limit) {
      if (existsSync(log + '.4')) unlinkSync(log + '.4');
      for (let i = 3; i >= 1; i--)
        if (existsSync(log + '.' + i)) renameSync(log + '.' + i, log + '.' + (i + 1));
      renameSync(log, log + '.1');
    }
    appendFileSync(log, data, { mode: 0o600 });
  };
}
