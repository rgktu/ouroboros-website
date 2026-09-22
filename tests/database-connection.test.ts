import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectForSeed, databaseClientUrl } from '../server/src/database/connection.js';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Supabase database connection', () => {
  const pooled =
    'postgresql://postgres.abcdefghijklmnopqrst:p%40ss%2Fword@aws-1-eu-west-1.pooler.supabase.com:5432/postgres?schema=public';

  it('limits connections and allows a slow handshake without changing credentials or the target', () => {
    const before = new URL(pooled);
    const after = new URL(databaseClientUrl(pooled)!);
    for (const key of ['username', 'password', 'hostname', 'port', 'pathname'] as const)
      expect(after[key]).toBe(before[key]);
    expect(Object.fromEntries(after.searchParams)).toEqual({
      schema: 'public',
      connection_limit: '1',
      connect_timeout: '30',
      pool_timeout: '30',
      sslmode: 'require',
    });
  });

  it('preserves explicit connection settings', () => {
    const configured = `${pooled}&connection_limit=2&connect_timeout=45&pool_timeout=60&sslmode=verify-full`;
    const result = new URL(databaseClientUrl(configured)!);
    expect(result.searchParams.get('connection_limit')).toBe('2');
    expect(result.searchParams.get('connect_timeout')).toBe('45');
    expect(result.searchParams.get('pool_timeout')).toBe('60');
    expect(result.searchParams.get('sslmode')).toBe('verify-full');
  });

  it('supports direct and transaction-pooler URLs without switching ports', () => {
    const direct = new URL(
      databaseClientUrl(
        'postgresql://postgres:password@db.abcdefghijklmnopqrst.supabase.co:5432/postgres',
      )!,
    );
    expect(direct.searchParams.get('connect_timeout')).toBe('30');
    expect(direct.searchParams.has('pgbouncer')).toBe(false);
    const transaction = new URL(databaseClientUrl(pooled.replace(':5432/', ':6543/'))!);
    expect(transaction.port).toBe('6543');
    expect(transaction.searchParams.get('pgbouncer')).toBe('true');
  });

  it('does not alter local or unrelated connections and does not reveal malformed values', () => {
    for (const url of [
      'postgresql://user:password@localhost:55432/ouroboros_test',
      'postgresql://user:password@unrelated.example/postgres',
    ])
      expect(databaseClientUrl(url)).toBe(url);
    expect(databaseClientUrl(undefined)).toBeUndefined();
    expect(() => databaseClientUrl('private-invalid-value')).toThrow(
      'DATABASE_URL must be a valid PostgreSQL connection string.',
    );
  });
});

describe('Seed connection recovery', () => {
  it('reconnects after a temporary timeout, then stops retrying on success', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const client = {
      $connect: vi.fn().mockRejectedValueOnce({ errorCode: 'P1001' }).mockResolvedValue(undefined),
      $disconnect: vi.fn().mockResolvedValue(undefined),
    };
    const connected = connectForSeed(client);
    await vi.runAllTimersAsync();
    await connected;
    expect(client.$connect).toHaveBeenCalledTimes(2);
    expect(client.$disconnect).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('2/3'));
  });

  it('fails after three attempts instead of hiding a permanently unavailable database', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = { code: 'P1002' };
    const client = {
      $connect: vi.fn().mockRejectedValue(error),
      $disconnect: vi.fn().mockResolvedValue(undefined),
    };
    const check = expect(connectForSeed(client)).rejects.toBe(error);
    await vi.runAllTimersAsync();
    await check;
    expect(client.$connect).toHaveBeenCalledTimes(3);
  });

  it('does not retry authentication or configuration errors', async () => {
    const error = { errorCode: 'P1000' };
    const client = {
      $connect: vi.fn().mockRejectedValue(error),
      $disconnect: vi.fn().mockResolvedValue(undefined),
    };
    await expect(connectForSeed(client)).rejects.toBe(error);
    expect(client.$connect).toHaveBeenCalledTimes(1);
    expect(client.$disconnect).not.toHaveBeenCalled();
  });
});
