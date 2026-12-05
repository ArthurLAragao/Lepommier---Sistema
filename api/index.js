// Vercel Function: every /api/* request is rewritten here (see vercel.json).
// The compiled Fastify application lives in apps/api/dist after `npm run build`.
export { hostedHandler as default } from '../apps/api/dist/hosted.js';
