import { afterEach, expect, it, vi } from 'vitest';
import {
  cachedData,
  clearQueryCache,
  fetchQuery,
  invalidateMutation,
  optimisticRecord,
  querySnapshot,
  staleTime,
  storeQueryData,
  subscribeQuery,
} from '../client/src/services/query-cache.js';
afterEach(() => {
  clearQueryCache();
  vi.restoreAllMocks();
});
it('deduplicates concurrent loads and returns fresh cached navigation without another request', async () => {
  const loader = vi.fn(async () => ({ items: [1] }));
  await Promise.all([fetchQuery('/routes?page=1', loader), fetchQuery('/routes?page=1', loader)]);
  await fetchQuery('/routes?page=1', loader);
  expect(loader).toHaveBeenCalledTimes(1);
  expect(cachedData('/routes?page=1')).toEqual({ items: [1] });
  await fetchQuery('/routes?page=2', loader);
  expect(loader).toHaveBeenCalledTimes(2);
});
it('revalidates stale data in the background without clearing the visible content', async () => {
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now);
  await fetchQuery('/inventory?page=1', async () => ({ items: [1] }));
  vi.mocked(Date.now).mockReturnValue(now + staleTime + 1);
  let resolve!: (value: unknown) => void;
  const pending = fetchQuery(
    '/inventory?page=1',
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  expect(querySnapshot('/inventory?page=1')).toMatchObject({
    data: { items: [1] },
    fetching: true,
  });
  resolve({ items: [2] });
  await pending;
  expect(cachedData('/inventory?page=1')).toEqual({ items: [2] });
});
it('invalidates affected records only and ignores reads superseded by a mutation', async () => {
  let resolve!: (value: unknown) => void;
  const loader = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    )
    .mockResolvedValue({ id: 'a', quantity: 2 });
  const stop = subscribeQuery('/inventory/a', () => {});
  const old = fetchQuery('/inventory/a', loader);
  storeQueryData('/routes?page=1', { items: ['keep'] });
  invalidateMutation('/inventory/a/movements');
  await fetchQuery('/inventory/a', loader);
  resolve({ id: 'a', quantity: 1 });
  await old;
  expect(cachedData('/inventory/a')).toMatchObject({ quantity: 2 });
  expect(cachedData('/routes?page=1')).toEqual({ items: ['keep'] });
  stop();
});
it('rolls optimistic completion back but never overwrites a newer server result', () => {
  storeQueryData('/warden-tasks?page=1', { items: [{ id: 'a', status: 'OFFEN' }] });
  const rollback = optimisticRecord('warden-tasks', 'a', { status: 'ERLEDIGT' });
  expect(cachedData('/warden-tasks?page=1')).toEqual({ items: [{ id: 'a', status: 'ERLEDIGT' }] });
  rollback();
  expect(cachedData('/warden-tasks?page=1')).toEqual({ items: [{ id: 'a', status: 'OFFEN' }] });
  const older = optimisticRecord('warden-tasks', 'a', { status: 'ERLEDIGT' });
  storeQueryData('/warden-tasks?page=1', { items: [{ id: 'a', status: 'IN_BEARBEITUNG' }] });
  older();
  expect(cachedData('/warden-tasks?page=1')).toEqual({
    items: [{ id: 'a', status: 'IN_BEARBEITUNG' }],
  });
});
it('clears protected data on session changes and denied revalidation', async () => {
  storeQueryData('/members?page=1', { private: true });
  await fetchQuery(
    '/members?page=1',
    async () => {
      throw Object.assign(new Error('Forbidden'), { status: 403 });
    },
    true,
  );
  expect(querySnapshot('/members?page=1').data).toBeUndefined();
  let resolve!: (value: unknown) => void;
  const pending = fetchQuery(
    '/members?page=1',
    () =>
      new Promise((r) => {
        resolve = r;
      }),
    true,
  );
  invalidateMutation('/auth/logout');
  resolve({ private: true });
  await pending;
  expect(cachedData('/members?page=1')).toBeUndefined();
});
