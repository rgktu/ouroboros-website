import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useAuth } from './Auth';
import { useQuery } from '../hooks/useQuery';

const Context = createContext({ count: 0, refresh: () => {} });
export const usePersonalSanctions = () => useContext(Context);
export function PersonalSanctionsProvider({ children }: { children: ReactNode }) {
  const { can } = useAuth();
  const allowed = can('info-my-sanctions.view');
  const { data, reload } = useQuery<{ count: number }>(
    allowed ? '/member-info/my-sanctions/count' : null,
  );
  useEffect(() => {
    if (!allowed) return;
    const refresh = () => {
      if (!document.hidden) reload();
    };
    const timer = window.setInterval(refresh, 10000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [allowed, reload]);
  return (
    <Context.Provider value={{ count: allowed ? (data?.count ?? 0) : 0, refresh: reload }}>
      {children}
    </Context.Provider>
  );
}
