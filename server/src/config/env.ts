import dotenv from 'dotenv';
import { resolve, basename } from 'node:path';
import { z } from 'zod';

export const projectRoot =
  basename(process.cwd()) === 'server' ? resolve(process.cwd(), '..') : process.cwd();
dotenv.config({ path: resolve(projectRoot, '.env'), quiet: true });
const schema = z.object({
  DATABASE_URL: z.string().startsWith('postgresql://'),
  SESSION_SECRET: z.string().min(32),
  CLIENT_URL: z.string().url().default('http://localhost:5173'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().default(process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  UPLOAD_DIR: z.string().default('server/uploads'),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
});
export const env = schema.parse(process.env);
if (
  env.NODE_ENV === 'production' &&
  (!env.CLIENT_URL.startsWith('https://') || env.SESSION_SECRET.includes('REPLACE_'))
) {
  throw new Error('Production requires HTTPS and a random SESSION_SECRET.');
}
export const uploadDirectory = resolve(projectRoot, env.UPLOAD_DIR);
