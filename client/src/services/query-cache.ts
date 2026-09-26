// Session-local server data: no persistence to disk and no second query framework.
type Snapshot = { data: unknown; error: string; fetching: boolean };
type Loader = (signal: AbortSignal) => Promise<unknown>;
type Entry = {
  snapshot: Snapshot;
  updated: number;
  touched: number;
  listeners: Set<() => void>;
  loader?: Loader;
  promise?: Promise<void>;
  controller?: AbortController;
};
const entries = new Map<string, Entry>();
export const staleTime = 30_000;
const retention = 5 * 60_000;
const empty: Snapshot = { data: undefined, error: '', fetching: false };
function entry(key: string): Entry {
  let item = entries.get(key);
  if (item && !item.listeners.size && !item.promise && Date.now() - item.touched > retention) {
    entries.delete(key);
    item = undefined;
  }
  if (!item) {
    // Bound memory even when a session visits many filtered lists or chats.
    for (const [path, old] of entries) {
      if (
        !old.listeners.size &&
        !old.promise &&
        (Date.now() - old.touched > retention || entries.size >= 120)
      )
        entries.delete(path);
    }
    item = { snapshot: empty, updated: 0, touched: Date.now(), listeners: new Set() };
    entries.set(key, item);
  }
  return item;
}
function publish(item: Entry, value: Partial<Snapshot>) {
  item.snapshot = { ...item.snapshot, ...value };
  item.listeners.forEach((listener) => listener());
}
export function querySnapshot(key: string | null) {
  return key ? entry(key).snapshot : empty;
}
export function subscribeQuery(key: string | null, listener: () => void) {
  if (!key) return () => {};
  const item = entry(key);
  item.listeners.add(listener);
  item.touched = Date.now();
  return () => {
    item.listeners.delete(listener);
    item.touched = Date.now();
  };
}
export function fetchQuery(key: string, loader: Loader, force = false): Promise<void> {
  const item = entry(key);
  item.loader = loader;
  item.touched = Date.now();
  if (item.promise) return item.promise;
  if (!force && item.updated && Date.now() - item.updated < staleTime) return Promise.resolve();
  const controller = new AbortController();
  item.controller = controller;
  publish(item, { fetching: true, error: '' });
  const pending = loader(controller.signal)
    .then((data) => {
      if (controller.signal.aborted) return;
      item.updated = Date.now();
      publish(item, { data, error: '' });
    })
    .catch((error: Error & { status?: number }) => {
      if (controller.signal.aborted) return;
      publish(item, {
        error: error.message,
        ...([401, 403, 404].includes(error.status ?? 0) ? { data: undefined } : {}),
      });
    })
    .finally(() => {
      if (item.controller !== controller) return;
      item.promise = undefined;
      publish(item, { fetching: false });
    });
  item.promise = pending;
  return pending;
}
export function clearQueryCache() {
  for (const item of entries.values()) {
    item.controller?.abort();
    item.controller = undefined;
    item.promise = undefined;
    item.updated = 0;
    publish(item, { ...empty });
  }
  // Keep subscribed entries until React unmounts; they must still receive notifications.
  for (const [key, item] of entries) if (!item.listeners.size) entries.delete(key);
}
export function invalidateQueries(matches: (key: string) => boolean) {
  for (const [key, item] of entries) {
    if (!matches(key)) continue;
    item.updated = 0;
    item.controller?.abort();
    item.controller = undefined;
    item.promise = undefined;
    if (item.listeners.size && item.loader) void fetchQuery(key, item.loader, true);
  }
}
export function invalidateMutation(path: string) {
  const parts = path.split('?')[0].split('/').filter(Boolean);
  if (parts[0] === 'auth') {
    clearQueryCache();
    return;
  }
  if (parts[0] === 'chats') return; // Messenger maintains its own cursors, not resource lists.
  const resource = parts[0] === 'attachments' ? parts[1] : parts[0];
  invalidateQueries((key) => {
    const root = key.split('?')[0];
    return (
      root === `/${resource}` ||
      root.startsWith(`/${resource}/`) ||
      (parts[0] === 'attachments' &&
        (root === '/attachments' || root.startsWith('/member-info/routes'))) ||
      root === '/dashboard' ||
      root === '/search' ||
      root === '/audit' ||
      root.startsWith(`/options/${resource}`) ||
      (resource === 'sanctions' && root.startsWith('/member-info/my-sanctions')) ||
      (resource === 'sanction-catalog' && root.startsWith('/member-info/sanctions')) ||
      (resource === 'routes' && root.startsWith('/member-info/routes')) ||
      (['members', 'users'].includes(resource) &&
        (root.startsWith('/member-info/members') ||
          root.startsWith('/members') ||
          root.startsWith('/users') ||
          root.startsWith('/options/'))) ||
      (resource === 'settings' && root.startsWith('/contributions'))
    );
  });
}
export function cachedData<T>(key: string): T | undefined {
  const item = entries.get(key);
  return item && Date.now() - item.touched < retention ? (item.snapshot.data as T) : undefined;
}
export function storeQueryData(key: string, data: unknown) {
  const item = entry(key);
  item.updated = item.touched = Date.now();
  publish(item, { data, error: '' });
}
export function optimisticRecord(resource: string, id: string, changes: Record<string, unknown>) {
  const saved: { item: Entry; previous: Snapshot; optimistic: Snapshot }[] = [];
  for (const [key, item] of entries) {
    if (!(key === `/${resource}/${id}` || key.split('?')[0] === `/${resource}`)) continue;
    const data = item.snapshot.data as { id?: string; items?: { id: string }[] } | undefined;
    if (!data) continue;
    const previous = item.snapshot;
    publish(item, {
      data:
        data.id === id
          ? { ...data, ...changes }
          : data.items
            ? {
                ...data,
                items: data.items.map((row) => (row.id === id ? { ...row, ...changes } : row)),
              }
            : data,
    });
    saved.push({ item, previous, optimistic: item.snapshot });
  }
  return () =>
    saved.forEach(({ item, previous, optimistic }) => {
      if (item.snapshot.data === optimistic.data) publish(item, { data: previous.data });
    });
}
export function refreshActiveQueries() {
  for (const [key, item] of entries)
    if (item.listeners.size && item.loader) void fetchQuery(key, item.loader);
}
