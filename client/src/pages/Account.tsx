import { useState, type FormEvent } from 'react';
import { KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/Auth';
import { useToast } from '../context/Toast';
import { post } from '../services/api';
import { PageHeading, Spinner } from '../components/UI';
import logo from '../assets/logo.webp';
export function Account({ forced = false }: { forced?: boolean }) {
  const { user, refresh, logout } = useAuth();
  const notify = useToast();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (password !== confirm) {
      setError('Die neuen Passwörter stimmen nicht überein.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await post('/auth/change-password', { currentPassword: current, newPassword: password });
      setCurrent('');
      setPassword('');
      setConfirm('');
      await refresh();
      notify('Dein Passwort wurde geändert.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const content = (
    <>
      <PageHeading
        eyebrow="DEIN PERSÖNLICHER ZUGANG"
        title={forced ? 'Neues Passwort festlegen' : 'Mein Account'}
        description={
          forced
            ? 'Lege dein persönliches Passwort fest, um den Kreis zu betreten.'
            : `${user!.icName} · Rang ${user!.rank} · ${user!.rankName}`
        }
      />
      <section className="panel account-panel">
        <div className="section-heading">
          <h2>
            <KeyRound size={19} />
            Persönliches Passwort
          </h2>
          <ShieldCheck size={21} />
        </div>
        <form onSubmit={submit}>
          <label>
            Bisheriges Passwort
            <input
              type="password"
              autoComplete="current-password"
              required
              maxLength={128}
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </label>
          <label>
            Neues Passwort
            <input
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label>
            Neues Passwort wiederholen
            <input
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </label>
          <p className="form-hint">
            Mindestens 12 Zeichen. Nach der Änderung werden deine anderen Sitzungen beendet.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy}>
            {busy ? <Spinner /> : <KeyRound size={16} />}Passwort speichern
          </button>
        </form>
      </section>
      {forced && (
        <button
          className="button secondary"
          onClick={() => void logout().catch((e: Error) => notify(e.message, true))}
        >
          <LogOut size={16} />
          Abmelden
        </button>
      )}
    </>
  );
  return forced ? (
    <main className="forced-account">
      <img src={logo} alt="Ouroboros" />
      {content}
    </main>
  ) : (
    content
  );
}
