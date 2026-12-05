import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'apps/api/prisma/schema.prisma',
  migrations: { path: 'apps/api/prisma/migrations' },
  // Generation must work before installing PostgreSQL. Runtime config requires a URL.
  datasource: {
    // Hosted Postgres (Neon via Vercel) exposes a direct URL for migrations next to the pooled one.
    url:
      process.env.DATABASE_URL_UNPOOLED ??
      process.env.DATABASE_URL ??
      'postgresql://unconfigured@127.0.0.1:5432/le_pommier',
  },
});
