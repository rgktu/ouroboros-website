import { describe, expect, it } from 'vitest';
import { parseEnvironment } from '../server/src/config/env-schema.js';

const production = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://user:private-password@db.example.test/postgres',
  SESSION_SECRET: 'test-secret-with-at-least-32-characters',
  CLIENT_URL: 'https://ouroboros.example.test',
  SUPABASE_URL: 'https://project.example.test',
  SUPABASE_SERVICE_ROLE_KEY: 'test-storage-secret-only-for-validation',
};

describe('Deployment configuration', () => {
  it('reports the missing session secret without disclosing other credentials', () => {
    try {
      parseEnvironment({ ...production, SESSION_SECRET: undefined });
      expect.fail('Missing session secret must be rejected');
    } catch (error) {
      expect(String(error)).toContain('SESSION_SECRET');
      expect(String(error)).not.toContain('private-password');
      expect(String(error)).not.toContain(production.SUPABASE_SERVICE_ROLE_KEY);
    }
  });

  it('rejects missing production storage instead of silently using local disk', () => {
    expect(() => parseEnvironment({ ...production, SUPABASE_SERVICE_ROLE_KEY: '' })).toThrow(
      'SUPABASE_SERVICE_ROLE_KEY',
    );
    expect(() => parseEnvironment({ ...production, CLIENT_URL: 'http://localhost:5173' })).toThrow(
      'CLIENT_URL',
    );
  });

  it('accepts complete production settings and defaults to the Vercel proxy', () => {
    expect(parseEnvironment({ ...production, VERCEL: '1' }).TRUST_PROXY).toBe(1);
    expect(parseEnvironment({ ...production, VERCEL: '1', TRUST_PROXY: '0' }).TRUST_PROXY).toBe(0);
    expect(parseEnvironment(production).TRUST_PROXY).toBe(0);
  });

  it('keeps optional local storage and rejects incomplete pairs', () => {
    const local = {
      ...production,
      NODE_ENV: 'development',
      SUPABASE_URL: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
    };
    expect(parseEnvironment(local).SUPABASE_URL).toBeUndefined();
    expect(() => parseEnvironment({ ...local, SUPABASE_URL: production.SUPABASE_URL })).toThrow(
      'Set both storage variables together',
    );
  });

  it('validates PostgreSQL URLs and rejects placeholder secrets', () => {
    expect(
      parseEnvironment({
        ...production,
        DATABASE_URL: production.DATABASE_URL.replace('postgresql:', 'postgres:'),
      }).DATABASE_URL,
    ).toMatch(/^postgres:/);
    expect(() =>
      parseEnvironment({ ...production, DATABASE_URL: 'invalid-private-value' }),
    ).toThrow('DATABASE_URL');
    expect(() =>
      parseEnvironment({
        ...production,
        SESSION_SECRET: 'REPLACE_WITH_AT_LEAST_32_RANDOM_CHARACTERS',
      }),
    ).toThrow('SESSION_SECRET');
  });
});
