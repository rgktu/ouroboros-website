import { setTimeout } from 'node:timers/promises';
import type { PrismaClient } from '@prisma/client';

export function databaseClientUrl(value: string | undefined) {
  if (!value) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection string.');
  }
  const supabase =
    /^db\.[a-z0-9]+\.supabase\.co$/.test(url.hostname) ||
    /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname);
  if (!supabase) return value;
  // Keep explicit settings, credentials, host and port. These defaults also apply to the seed.
  for (const [key, setting] of Object.entries({
    connection_limit: '1',
    connect_timeout: '30',
    pool_timeout: '30',
    sslmode: 'require',
  })) {
    if (!url.searchParams.has(key)) url.searchParams.set(key, setting);
  }
  if (url.port === '6543' && !url.searchParams.has('pgbouncer'))
    url.searchParams.set('pgbouncer', 'true');
  return url.toString();
}

export async function connectForSeed(client: Pick<PrismaClient, '$connect' | '$disconnect'>) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await client.$connect();
      return;
    } catch (error) {
      const details = error as { code?: string; errorCode?: string } | null;
      const code = details?.errorCode ?? details?.code;
      if (!['P1001', 'P1002'].includes(code ?? '') || attempt === 3) throw error;
      // Only retry establishing a connection, never a transaction or business write.
      await client.$disconnect();
      console.warn(
        `Database connection timed out (${code}); retrying seed connection ${attempt + 1}/3.`,
      );
      await setTimeout(attempt * 1000);
    }
  }
}
