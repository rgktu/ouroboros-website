import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
interface Toast {
  id: number;
  message: string;
  error: boolean;
}
const Context = createContext<(message: string, error?: boolean) => void>(() => undefined);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const notify = useCallback((message: string, error = false) => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev, { id, message, error }]);
    setTimeout(() => setItems((prev) => prev.filter((item) => item.id !== id)), 6000);
  }, []);
  return (
    <Context.Provider value={notify}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={`toast ${item.error ? 'error' : ''}`}>
            {item.error ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
            <span>{item.message}</span>
            <button
              className="icon-button"
              aria-label="Meldung schließen"
              onClick={() => setItems((prev) => prev.filter((t) => t.id !== item.id))}
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </Context.Provider>
  );
}
export const useToast = () => useContext(Context);
