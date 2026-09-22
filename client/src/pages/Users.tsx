import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Plus,
  Search,
  KeyRound,
  ShieldOff,
  ShieldCheck,
  LogOut,
  Pencil,
  Copy,
  Check,
} from 'lucide-react';
import { ranks, delegablePermissions } from '../../../shared/permissions';
import { resourceMap } from '../../../shared/resources';
import { useAuth } from '../context/Auth';
import { useToast } from '../context/Toast';
import { useDebounce, useQuery } from '../hooks/useQuery';
import { post, patch, queryString } from '../services/api';
import {
  Badge,
  Confirm,
  Empty,
  ErrorState,
  Modal,
  PageHeading,
  Pagination,
  Skeleton,
  Spinner,
  dateTime,
} from '../components/UI';
interface User {
  id: string;
  icName: string;
  rankId: number;
  status: string;
  mustChangePassword: boolean;
  note: string | null;
  lastLogin: string | null;
  createdAt: string;
  permissions?: { permissionName: string }[];
}
interface Credential {
  user: User;
  initialPassword: string;
}
export function UsersPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const { id } = useParams();
  const notify = useToast();
  const [q, setQ] = useState('');
  const search = useDebounce(q);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [rank, setRank] = useState('');
  const [create, setCreate] = useState(false);
  const [edit, setEdit] = useState(false);
  const [credential, setCredential] = useState<Credential | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useQuery<{ items: User[]; total: number }>(
    can('users.view') ? `/users?${queryString({ q: search, page, status, rank })}` : null,
  );
  const detail = useQuery<User>(can('users.view') && id ? `/users/${id}` : null);
  if (!can('users.view')) return <ErrorState message="Keine Berechtigung für diesen Bereich." />;
  const selected = detail.data;
  const manage = can('accounts.manage');
  const actions: Record<string, string> = {
    'reset-password': 'Passwort zurücksetzen',
    disable: 'Zugang deaktivieren',
    enable: 'Zugang reaktivieren',
    'revoke-sessions': 'Alle Sitzungen beenden',
  };
  async function runAction() {
    if (!id || !action || busy) return;
    setBusy(true);
    try {
      const result = await post<Credential>(`/users/${id}/${action}`);
      if (result.initialPassword) setCredential(result);
      notify('Zugang wurde aktualisiert.');
      setAction(null);
      detail.reload();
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
        eyebrow="LEADERSHIP · ZUGANGSVERWALTUNG"
        title="Benutzerverwaltung"
        description="Persönliche Zugänge. Klare Verantwortlichkeiten."
        action={
          manage && (
            <button className="button primary" onClick={() => setCreate(true)}>
              <Plus size={16} />
              Neuer Zugang
            </button>
          )
        }
      />
      <section className="list-section">
        <div className="list-toolbar">
          <div className="search-input">
            <Search size={17} />
            <input
              aria-label="Zugänge suchen"
              placeholder="Nach IC-Name suchen …"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="filter-actions">
            <select
              aria-label="Zugänge nach Rang filtern"
              value={rank}
              onChange={(e) => {
                setRank(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Alle Ränge</option>
              {ranks.map((r, i) => (
                <option value={i + 1} key={r}>
                  {i + 1} · {r}
                </option>
              ))}
            </select>
            <select
              aria-label="Zugänge nach Status filtern"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Alle Status</option>
              <option>AKTIV</option>
              <option>INAKTIV</option>
            </select>
          </div>
        </div>
        {error ? (
          <ErrorState message={error} retry={reload} />
        ) : loading ? (
          <Skeleton />
        ) : data?.items.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Mitglied</th>
                  <th>Rang</th>
                  <th>Status</th>
                  <th>Letzte Anmeldung</th>
                  <th>Zugang</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <button
                        className="row-link text-button"
                        onClick={() => navigate(`/users/${u.id}`)}
                      >
                        <span className="row-monogram">{u.icName.slice(0, 2).toUpperCase()}</span>
                        {u.icName}
                      </button>
                    </td>
                    <td>
                      {u.rankId} · {ranks[u.rankId - 1]}
                    </td>
                    <td>
                      <Badge value={u.status} />
                    </td>
                    <td>{dateTime(u.lastLogin)}</td>
                    <td>
                      {u.mustChangePassword
                        ? 'Passwortwechsel ausstehend'
                        : 'Persönliches Passwort'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Keine Zugänge gefunden"
            text="Passe deine Suche an oder erstelle einen Zugang."
          />
        )}
        <Pagination page={page} total={data?.total ?? 0} pageSize={20} onChange={setPage} />
      </section>
      {id && !edit && !action && !credential && (
        <Modal title={selected?.icName ?? 'Zugang laden'} onClose={() => navigate('/users')} wide>
          {detail.error ? (
            <ErrorState message={detail.error} retry={detail.reload} />
          ) : detail.loading || !selected ? (
            <Skeleton />
          ) : (
            <>
              <dl className="detail-grid">
                <div>
                  <dt>Rang</dt>
                  <dd>
                    {selected.rankId} · {ranks[selected.rankId - 1]}
                  </dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>
                    <Badge value={selected.status} />
                  </dd>
                </div>
                <div>
                  <dt>Erstellt</dt>
                  <dd>{dateTime(selected.createdAt)}</dd>
                </div>
                <div>
                  <dt>Letzte Anmeldung</dt>
                  <dd>{dateTime(selected.lastLogin)}</dd>
                </div>
                <div className="full">
                  <dt>Notiz</dt>
                  <dd>{selected.note || '—'}</dd>
                </div>
              </dl>
              {manage && (
                <div className="account-actions">
                  <button className="button secondary" onClick={() => setEdit(true)}>
                    <Pencil size={16} />
                    Zugang bearbeiten
                  </button>
                  <button className="button secondary" onClick={() => setAction('reset-password')}>
                    <KeyRound size={16} />
                    Passwort zurücksetzen
                  </button>
                  <button className="button secondary" onClick={() => setAction('revoke-sessions')}>
                    <LogOut size={16} />
                    Sitzungen beenden
                  </button>
                  <button
                    className="button secondary"
                    onClick={() => setAction(selected.status === 'AKTIV' ? 'disable' : 'enable')}
                  >
                    {selected.status === 'AKTIV' ? (
                      <ShieldOff size={16} />
                    ) : (
                      <ShieldCheck size={16} />
                    )}
                    Zugang {selected.status === 'AKTIV' ? 'deaktivieren' : 'reaktivieren'}
                  </button>
                </div>
              )}
            </>
          )}
        </Modal>
      )}
      {(create || (edit && selected)) && (
        <AccountForm
          user={edit ? selected : undefined}
          onClose={() => {
            setCreate(false);
            setEdit(false);
          }}
          onSaved={(result) => {
            setCreate(false);
            setEdit(false);
            reload();
            detail.reload();
            if ('initialPassword' in result) setCredential(result);
          }}
        />
      )}{' '}
      {credential && <Credentials data={credential} onClose={() => setCredential(null)} />}{' '}
      {action && (
        <Confirm
          title={`${actions[action]}?`}
          text={
            action === 'reset-password'
              ? 'Ein neues Initialpasswort wird erstellt. Das bisherige Passwort und alle laufenden Sitzungen verlieren ihre Gültigkeit.'
              : 'Die Änderung wird sofort wirksam und im Verlauf dokumentiert.'
          }
          busy={busy}
          onConfirm={() => void runAction()}
          onClose={() => setAction(null)}
        />
      )}
    </>
  );
}
function AccountForm({
  user,
  onClose,
  onSaved,
}: {
  user?: User;
  onClose: () => void;
  onSaved: (result: Credential | User) => void;
}) {
  const [icName, setName] = useState(user?.icName ?? '');
  const [rank, setRank] = useState(user?.rankId ?? 1);
  const [note, setNote] = useState(user?.note ?? '');
  const [automatic, setAutomatic] = useState(true);
  const [password, setPassword] = useState('');
  const [permissions, setPermissions] = useState(
    user?.permissions
      ?.map((p) => p.permissionName)
      .filter((p) => delegablePermissions.includes(p)) ?? [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const result = user
        ? await patch<User>(`/users/${user.id}`, { icName, rank, note, permissions })
        : await post<Credential>('/users', {
            icName,
            rank,
            note,
            ...(!automatic ? { password } : {}),
          });
      onSaved(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={user ? 'Zugang bearbeiten' : 'Neuer Zugang'}
      onClose={() => !busy && onClose()}
      wide
    >
      <form onSubmit={submit}>
        <div className="form-grid">
          <label>
            IC-Name
            <input
              required
              minLength={2}
              maxLength={100}
              value={icName}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Rang
            <select value={rank} onChange={(e) => setRank(Number(e.target.value))}>
              {ranks.map((r, i) => (
                <option key={r} value={i + 1}>
                  {i + 1} · {r}
                </option>
              ))}
            </select>
          </label>
          <label className="full">
            Notiz
            <textarea value={note} maxLength={20000} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
        {!user && (
          <>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={automatic}
                onChange={(e) => setAutomatic(e.target.checked)}
              />
              Passwort automatisch generieren
            </label>
            {!automatic && (
              <label>
                Initialpasswort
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
            )}
            <p className="form-hint">
              Das Initialpasswort wird einmalig angezeigt. Bei der ersten Anmeldung muss ein
              persönliches Passwort festgelegt werden.
            </p>
          </>
        )}
        {user && rank < 8 && (
          <details className="permission-details">
            <summary>Zusätzliche Freigaben</summary>
            <p className="muted">Gezielte Freigaben ergänzen die Rechte des Rangs.</p>
            <div className="permission-grid">
              {delegablePermissions.map((p) => (
                <label className="checkbox" key={p}>
                  <input
                    type="checkbox"
                    checked={permissions.includes(p)}
                    onChange={(e) =>
                      setPermissions((prev) =>
                        e.target.checked ? [...prev, p] : prev.filter((v) => v !== p),
                      )
                    }
                  />
                  {resourceMap[p.split('.')[0]]?.label} ·{' '}
                  {p.endsWith('.manage') ? 'Verwalten' : 'Ansehen'}
                </label>
              ))}
            </div>
          </details>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? <Spinner /> : <Check size={16} />}Zugang {user ? 'speichern' : 'erstellen'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function Credentials({ data, onClose }: { data: Credential; onClose: () => void }) {
  const notify = useToast();
  async function copy(all: boolean) {
    try {
      await navigator.clipboard.writeText(
        all
          ? `OUROBOROS\nIC-Name: ${data.user.icName}\nRang: ${data.user.rankId} · ${ranks[data.user.rankId - 1]}\nInitialpasswort: ${data.initialPassword}`
          : data.initialPassword,
      );
      notify('In die Zwischenablage kopiert.');
    } catch {
      notify('Kopieren nicht möglich. Bitte die Zugangsdaten manuell markieren.', true);
    }
  }
  return (
    <Modal title="Zugang bereit" onClose={onClose}>
      <div className="credential-success">
        <ShieldCheck size={34} />
        <h3>{data.user.icName}</h3>
        <p>
          Rang {data.user.rankId} · {ranks[data.user.rankId - 1]}
        </p>
      </div>
      <label>
        Initialpasswort
        <input
          readOnly
          value={data.initialPassword}
          className="credential-password"
          onFocus={(e) => e.target.select()}
        />
      </label>
      <p className="form-hint">
        Dieses Passwort wird nur jetzt angezeigt. Gib es persönlich an das Mitglied weiter.
      </p>
      <div className="button-row">
        <button className="button secondary" onClick={() => void copy(false)}>
          <Copy size={15} />
          Passwort kopieren
        </button>
        <button className="button secondary" onClick={() => void copy(true)}>
          <Copy size={15} />
          Zugangsdaten kopieren
        </button>
      </div>
      <div className="modal-actions">
        <button className="button primary" onClick={onClose}>
          Fertig
          <Check size={16} />
        </button>
      </div>
    </Modal>
  );
}
