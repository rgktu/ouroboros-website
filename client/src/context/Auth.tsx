import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { hasPermission, type SessionUser } from '../../../shared/permissions';
import { api, post } from '../services/api';
interface AuthValue {
  user: SessionUser | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  login: (name: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  can: (permission: string) => boolean;
}
const AuthContext = createContext<AuthValue | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try {
      const result = await api<{ user: SessionUser }>('/auth/me');
      setUser(result.user);
      setError('');
    } catch (e) {
      setUser(null);
      if (!(e instanceof Error && 'status' in e && e.status === 401))
        setError(e instanceof Error ? e.message : 'Verbindung fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const expired = () => setUser(null);
    window.addEventListener('session-expired', expired);
    return () => window.removeEventListener('session-expired', expired);
  }, [refresh]);
  const login = async (icName: string, password: string) => {
    await post('/auth/login', { icName, password });
    await refresh();
  };
  const logout = async () => {
    await post('/auth/logout');
    setUser(null);
  };
  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        refresh,
        login,
        logout,
        can: (permission) => Boolean(user && hasPermission(user, permission)),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider missing');
  return value;
}
