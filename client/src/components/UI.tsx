import { useEffect, useRef, useId, type ReactNode } from 'react';
import { X, Archive, AlertCircle, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';

export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    const previousFocus = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? 'wide' : ''}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-surface">
        <div className="modal-heading">
          <div>
            <span className="eyebrow">OUROBOROS · VERWALTUNG</span>
            <h2 id={titleId}>{title}</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Schließen" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Confirm({
  title,
  text,
  busy,
  onConfirm,
  onClose,
}: {
  title: string;
  text: string;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={() => !busy && onClose()}>
      <p className="muted">{text}</p>
      <div className="modal-actions">
        <button className="button secondary" disabled={busy} onClick={onClose}>
          Abbrechen
        </button>
        <button className="button danger" disabled={busy} onClick={onConfirm}>
          {busy ? <Spinner /> : null}Bestätigen
        </button>
      </div>
    </Modal>
  );
}
export function Spinner() {
  return <Loader2 className="spin" size={16} aria-label="Wird geladen" />;
}
export function Skeleton() {
  return (
    <div className="skeleton-grid" aria-label="Inhalt wird geladen" role="status">
      {[1, 2, 3].map((n) => (
        <div className="skeleton" key={n} />
      ))}
    </div>
  );
}
export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="error-state" role="alert">
      <AlertCircle size={22} />
      <p>{message}</p>
      {retry && (
        <button className="button secondary" onClick={retry}>
          Erneut versuchen
        </button>
      )}
    </div>
  );
}
export function Empty({
  title = 'Noch keine Einträge vorhanden',
  text = 'Hier entsteht der Überblick. Lege den ersten Eintrag an.',
  action,
}: {
  title?: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Archive size={27} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}
export function Badge({ value, sanction = false }: { value: unknown; sanction?: boolean }) {
  const text = String(value ?? '');
  const tone = [
    'AKTIV',
    'ERHALTEN',
    'BEZAHLT',
    'ERLEDIGT',
    'GUT',
    'UMGESETZT',
    'ABGESCHLOSSEN',
  ].includes(text)
    ? 'green'
    : ['KONFLIKT', 'SUSPENDIERT', 'DRINGEND', 'SCHWER', 'ANGESPANNT'].includes(text)
      ? 'red'
      : ['OFFEN', 'TEILWEISE', 'IN ARBEIT', 'HOCH', 'GEPLANT'].includes(text)
        ? 'gold'
        : '';
  return (
    <span className={`badge ${sanction && text === 'OFFEN' ? 'red' : tone}`}>
      <i />
      {text || '—'}
    </span>
  );
}
export function Pagination({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const max = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="pagination">
      <span>
        {total
          ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} von ${total} Einträgen`
          : '0 Einträge'}
      </span>
      <div>
        <button
          className="icon-button"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          aria-label="Vorherige Seite"
        >
          <ChevronLeft size={18} />
        </button>
        <span>
          Seite {page} / {max}
        </span>
        <button
          className="icon-button"
          disabled={page >= max}
          onClick={() => onChange(page + 1)}
          aria-label="Nächste Seite"
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
}
export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}
export const money = (value: unknown) =>
  `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(Number(value ?? 0))} $`;
export const dateTime = (value: unknown) =>
  value
    ? new Date(String(value)).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })
    : '—';
export const dateOnly = (value: unknown) =>
  value ? new Date(String(value)).toLocaleDateString('de-DE') : '—';
