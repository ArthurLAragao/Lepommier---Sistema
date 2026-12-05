import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';
import { createDatabase } from './database.js';

/**
 * Hosted (Vercel) entry. The same Fastify application and business rules as the local
 * install, configured for one exact HTTPS origin behind the platform proxy.
 * Static pages are served by the platform CDN; only /api reaches this function.
 */
const hostedSchema = z.object({
  DATABASE_URL: z
    .string()
    .url()
    .refine((value) => /^postgres(?:ql)?:/.test(value), 'Use uma conexão PostgreSQL.'),
  PUBLIC_ORIGIN: z
    .string()
    .url()
    .refine((value) => {
      const url = new URL(value);
      return url.origin === value && url.protocol === 'https:';
    }, 'Use a origem HTTPS exata, sem caminho ou barra final.'),
  INSTALLATION_SECRET: z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/)
    .optional(),
});

export function parseHostedConfig(environment: NodeJS.ProcessEnv = process.env) {
  return hostedSchema.parse({
    DATABASE_URL: environment.DATABASE_URL,
    PUBLIC_ORIGIN: environment.PUBLIC_ORIGIN,
    INSTALLATION_SECRET: environment.INSTALLATION_SECRET || undefined,
  });
}

let instance: Promise<FastifyInstance> | undefined;

async function create(): Promise<FastifyInstance> {
  const config = parseHostedConfig();
  const app = await buildApp({
    database: createDatabase(config.DATABASE_URL, { connectionTimeoutMillis: 10000, max: 3 }),
    logger: true,
    origin: config.PUBLIC_ORIGIN,
    apiHost: new URL(config.PUBLIC_ORIGIN).host,
    hosted: true,
    ...(config.INSTALLATION_SECRET ? { installationSecret: config.INSTALLATION_SECRET } : {}),
  });
  await app.ready();
  return app;
}

/**
 * The vercel.json rewrite `/api/:path*` appends its captured segment as a `path` query
 * parameter. Strict query schemas reject unknown keys, so remove exactly that parameter
 * (and only when it equals the request's own path after /api/) before routing.
 */
export function stripRewriteParameter(rawUrl: string): string {
  const url = new URL(rawUrl, 'http://internal');
  const captured = url.pathname.replace(/^\/api\/?/, '');
  const values = url.searchParams.getAll('path');
  if (!values.length || !values.every((value) => value === captured || value === '')) return rawUrl;
  url.searchParams.delete('path');
  const query = url.searchParams.toString();
  return `${url.pathname}${query ? `?${query}` : ''}`;
}

export async function hostedHandler(request: IncomingMessage, response: ServerResponse) {
  if (request.url) request.url = stripRewriteParameter(request.url);
  try {
    instance ??= create();
    const app = await instance;
    app.server.emit('request', request, response);
  } catch {
    // Never echo configuration values. A later request retries initialization.
    instance = undefined;
    response.statusCode = 503;
    response.setHeader('content-type', 'application/json; charset=utf-8');
    response.setHeader('cache-control', 'no-store');
    response.end(
      JSON.stringify({
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'O sistema está iniciando ou sem configuração. Tente novamente em instantes.',
        },
      }),
    );
  }
}
