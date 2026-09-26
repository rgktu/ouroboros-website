import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import { CheckCircle2, AlertCircle, X, Bell, MessageSquare, AlertTriangle } from 'lucide-react';

export interface ToastOptions {
  title?: string;
  subtitle?: string;
  error?: boolean;
  kind?: 'success' | 'error' | 'message' | 'sanction' | 'info';
  onClick?: () => void;
  duration?: number;
}

export interface ToastItem {
  id: number;
  message: string;
  title?: string;
  subtitle?: string;
  error: boolean;
  kind?: 'success' | 'error' | 'message' | 'sanction' | 'info';
  onClick?: () => void;
}

export interface NotifyFn {
  (message: string, error?: boolean): void;
  (options: ToastOptions & { message?: string }): void;
}

const Context = createContext<NotifyFn>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const notify: NotifyFn = useCallback(
    (arg1: string | (ToastOptions & { message?: string }), arg2?: boolean) => {
      const id = Date.now() + Math.random();
      let item: ToastItem;

      if (typeof arg1 === 'string') {
        item = { id, message: arg1, error: Boolean(arg2) };
      } else {
        item = {
          id,
          message: arg1.message ?? arg1.subtitle ?? '',
          title: arg1.title,
          subtitle: arg1.subtitle,
          error: Boolean(arg1.error || arg1.kind === 'error'),
          kind: arg1.kind,
          onClick: arg1.onClick,
        };
      }

      setItems((prev) => [...prev, item]);
      const duration = typeof arg1 === 'object' && arg1.duration ? arg1.duration : 6000;
      setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), duration);
    },
    [],
  );

  return (
    <Context.Provider value={notify}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((item) => {
          const isRich = Boolean(item.title || item.kind === 'message' || item.kind === 'sanction');
          const isClickable = Boolean(item.onClick);

          return (
            <div
              key={item.id}
              className={`toast ${item.error ? 'error' : ''} ${isRich ? 'toast-rich' : ''} ${
                isClickable ? 'toast-clickable' : ''
              }`}
              onClick={() => {
                if (item.onClick) {
                  item.onClick();
                  setItems((prev) => prev.filter((t) => t.id !== item.id));
                }
              }}
              role={isClickable ? 'button' : undefined}
              tabIndex={isClickable ? 0 : undefined}
              onKeyDown={(e) => {
                if (isClickable && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  item.onClick?.();
                  setItems((prev) => prev.filter((t) => t.id !== item.id));
                }
              }}
            >
              <div className="toast-icon">
                {item.kind === 'message' ? (
                  <MessageSquare size={18} className="gold-text" />
                ) : item.kind === 'sanction' ? (
                  <AlertTriangle size={18} className="gold-text" />
                ) : item.error ? (
                  <AlertCircle size={18} />
                ) : (
                  <CheckCircle2 size={18} />
                )}
              </div>
              <div className="toast-content">
                {(item.kind === 'message' || item.kind === 'sanction' || item.kind === 'info') && <div className="eyebrow">OUROBOROS</div>}
                {item.title && <div className="toast-title">{item.title}</div>}
                {(item.message || item.subtitle) && (
                  <div className="toast-body">{item.subtitle || item.message}</div>
                )}
              </div>
              <button
                className="icon-button toast-close"
                aria-label="Meldung schließen"
                onClick={(e) => {
                  e.stopPropagation();
                  setItems((prev) => prev.filter((t) => t.id !== item.id));
                }}
              >
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>
    </Context.Provider>
  );
}

export const useToast = () => useContext(Context);
