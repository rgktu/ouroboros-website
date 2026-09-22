import { useEffect, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { useAuth } from '../context/Auth';
import { useQuery } from '../hooks/useQuery';
import { useToast } from '../context/Toast';
import { patch } from '../services/api';
import { ErrorState, PageHeading, Skeleton, Spinner } from '../components/UI';
export function SettingsPage() {
  const { can } = useAuth();
  const notify = useToast();
  const { data, loading, error, reload } = useQuery<Record<string, string>>(
    can('settings.view') ? '/settings' : null,
  );
  const [amount, setAmount] = useState('0');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data) {
      setAmount(data.weeklyAmount ?? '0');
      setNotice(data.notice ?? '');
    }
  }, [data]);
  if (!can('settings.view')) return <ErrorState message="Keine Berechtigung für diesen Bereich." />;
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await patch('/settings', { weeklyAmount: Number(amount), notice });
      notify('Einstellungen wurden gespeichert.');
      reload();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeading
        eyebrow="SYSTEM · GRUNDEINSTELLUNGEN"
        title="Einstellungen"
        description="Gemeinsame Vorgaben für die Verwaltung."
      />
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading ? (
        <Skeleton />
      ) : (
        <section className="panel account-panel">
          <form onSubmit={save}>
            <label>
              Standardbetrag für neue Wochenabgaben
              <input
                type="number"
                min={0}
                step=".01"
                value={amount}
                required
                onChange={(e) => setAmount(e.target.value)}
                disabled={!can('settings.manage')}
              />
            </label>
            <p className="form-hint">
              Gilt als Vorschlag beim Anlegen einer neuen Woche. Bestehende Abgaben bleiben
              erhalten.
            </p>
            <label>
              Hinweis der Führung
              <textarea
                rows={4}
                maxLength={2000}
                value={notice}
                onChange={(e) => setNotice(e.target.value)}
                disabled={!can('settings.manage')}
              />
            </label>
            <p className="form-hint">
              Wird auf der Startseite für angemeldete Mitglieder angezeigt.
            </p>
            {can('settings.manage') && (
              <button className="button primary" disabled={busy}>
                {busy ? <Spinner /> : <Save size={16} />}Einstellungen speichern
              </button>
            )}
          </form>
        </section>
      )}
    </>
  );
}
