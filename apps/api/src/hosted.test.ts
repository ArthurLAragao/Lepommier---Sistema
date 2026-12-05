import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';
import { parseHostedConfig } from './hosted.js';
import type { DatabaseProbe } from './database.js';

const apps: FastifyInstance[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

const probe: DatabaseProbe = {
  check: async () => ({ status: 'not_configured', checkedAt: '2026-12-05T12:00:00.000Z' }),
  close: async () => {},
};
const origin = 'https://lepommier.example.test';

async function hosted() {
  const app = await buildApp({
    database: probe,
    origin,
    apiHost: 'lepommier.example.test',
    hosted: true,
  });
  apps.push(app);
  return app;
}

describe('hosted (Vercel) configuration', () => {
  it('accepts only an exact HTTPS origin and a PostgreSQL URL', () => {
    const base = { DATABASE_URL: 'postgresql://u:p@db.example.test/le_pommier' };
    expect(parseHostedConfig({ ...base, PUBLIC_ORIGIN: origin }).PUBLIC_ORIGIN).toBe(origin);
    for (const PUBLIC_ORIGIN of ['http://lepommier.example.test', `${origin}/`, `${origin}/app`])
      expect(() => parseHostedConfig({ ...base, PUBLIC_ORIGIN })).toThrow();
    expect(() =>
      parseHostedConfig({ DATABASE_URL: 'mysql://db.example.test/x', PUBLIC_ORIGIN: origin }),
    ).toThrow();
    expect(() =>
      parseHostedConfig({ ...base, PUBLIC_ORIGIN: origin, INSTALLATION_SECRET: 'short' }),
    ).toThrow();
  });

  it('keeps host/origin protection and sends HSTS', async () => {
    const app = await hosted();
    const ok = await app.inject({
      method: 'GET',
      url: '/api/health/live',
      headers: { host: 'lepommier.example.test' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['strict-transport-security']).toContain('max-age=31536000');
    const foreignHost = await app.inject({
      method: 'GET',
      url: '/api/auth/state',
      headers: { host: 'other.example.test' },
    });
    expect(foreignHost.statusCode).toBe(403);
    const foreignOrigin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: {
        host: 'lepommier.example.test',
        origin: 'https://other.example.test',
        'content-type': 'application/json',
        'x-pommier-csrf': '1',
      },
      payload: { loginIdentifier: 'pessoa', password: 'x'.repeat(12) },
    });
    expect(foreignOrigin.statusCode).toBe(403);
  });

  it('keeps first-owner setup loopback-only outside hosted mode', async () => {
    const local = await buildApp({ database: probe });
    apps.push(local);
    const response = await local.inject({
      method: 'POST',
      url: '/api/auth/setup',
      remoteAddress: '203.0.113.9',
      headers: {
        host: '127.0.0.1:3333',
        origin: 'http://127.0.0.1:3333',
        'content-type': 'application/json',
        'x-pommier-csrf': '1',
      },
      payload: {},
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('SETUP_LOCAL_ONLY');
  });
});

describe('Vercel rewrite parameter', () => {
  it('removes only the path segment appended by the rewrite', async () => {
    const { stripRewriteParameter } = await import('./hosted.js');
    expect(stripRewriteParameter('/api/customers?page=1&status=active&path=customers')).toBe(
      '/api/customers?page=1&status=active',
    );
    expect(stripRewriteParameter('/api/orders/abc/items?path=orders%2Fabc%2Fitems')).toBe(
      '/api/orders/abc/items',
    );
    expect(stripRewriteParameter('/api/health/live')).toBe('/api/health/live');
    expect(stripRewriteParameter('/api/customers?path=other')).toBe('/api/customers?path=other');
  });
});
