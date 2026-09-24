import { useState, type FormEvent } from 'react';
import { ArrowRight, LockKeyhole, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/Auth';
import { Spinner } from '../components/UI';
import logo from '../assets/logo-transparent.webp';
export function Login() {
  const { login, error: connectionError } = useAuth();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await login(name, password);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <div className="login-top">
        <span>OUROBOROS</span>
        <span>
          GESCHÜTZTER ZUGANG <span className="online-dot" />
        </span>
      </div>
      <div className="login-atmosphere" aria-hidden="true">
        <div className="orbit one" />
        <div className="orbit two" />
        <div className="orbit three" />
      </div>
      <div className="login-card">
        <img src={logo} alt="Ouroboros" className="login-logo" />
        <span className="eyebrow">ORDNUNG. LOYALITÄT. BESTÄNDIGKEIT.</span>
        <h1>OUROBOROS</h1>
        <p className="login-subtitle">INTERNES VERWALTUNGSSYSTEM</p>
        <div className="gold-divider">
          <span>Nur für Mitglieder</span>
        </div>
        <form onSubmit={submit}>
          <label htmlFor="icName">IC-Name</label>
          <input
            id="icName"
            autoComplete="username"
            required
            maxLength={100}
            placeholder="Dein vollständiger Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <label htmlFor="password">Passwort</label>
          <div className="password-field">
            <input
              id="password"
              autoComplete="current-password"
              required
              maxLength={128}
              type={visible ? 'text' : 'password'}
              placeholder="Dein persönliches Passwort"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="icon-button"
              aria-label={visible ? 'Passwort verbergen' : 'Passwort anzeigen'}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {(error || connectionError) && (
            <p className="form-error" role="alert">
              {error || connectionError}
            </p>
          )}
          <button className="button primary login-submit" disabled={busy}>
            {busy ? <Spinner /> : <LockKeyhole size={16} />}
            <span>ANMELDEN</span>
            <ArrowRight size={18} />
          </button>
        </form>
        <p className="login-help">Deinen Zugang erhältst du von der Führung.</p>
      </div>
      <footer className="login-footer">
        <span>DER KREIS BLEIBT GESCHLOSSEN.</span>
        <span>
          <ShieldCheck size={14} /> Vertraulich · Nur für den internen Gebrauch
        </span>
      </footer>
    </main>
  );
}
