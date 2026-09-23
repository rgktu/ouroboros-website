import { useEffect, useState, useCallback, useSyncExternalStore } from 'react';
import { api } from '../services/api';
import { fetchQuery, querySnapshot, subscribeQuery, refreshActiveQueries } from '../services/query-cache';
if (typeof window !== 'undefined') {
  window.addEventListener('focus', refreshActiveQueries);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshActiveQueries(); });
}
export function useQuery<T>(path: string | null) {
  const subscribe = useCallback((listener: () => void) => subscribeQuery(path, listener), [path]);
  const snapshot = useCallback(() => querySnapshot(path), [path]);
  const state = useSyncExternalStore(subscribe, snapshot);
  const reload = useCallback(() => { if (path) void fetchQuery(path, signal => api(path, { signal }), true); }, [path]);
  useEffect(() => {
    if (path) void fetchQuery(path, signal => api(path, { signal }));
  }, [path]);
  return { data: state.data as T | undefined, error: state.error, loading: Boolean(path && state.data === undefined && !state.error), refreshing: state.fetching, reload };
}
export function useDebounce(value: string, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
