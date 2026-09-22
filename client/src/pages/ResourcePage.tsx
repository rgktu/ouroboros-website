import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, Search, SlidersHorizontal, CalendarPlus } from 'lucide-react';
import { resourceMap, type PageData } from '../../../shared/resources';
import { useAuth } from '../context/Auth';
import { useToast } from '../context/Toast';
import { useDebounce, useQuery } from '../hooks/useQuery';
import { post, queryString } from '../services/api';
import { RecordForm, ReferenceInput } from '../components/RecordForm';
import { RecordList } from '../components/RecordList';
import {
  Empty,
  ErrorState,
  Modal,
  PageHeading,
  Pagination,
  Skeleton,
  Spinner,
  money,
} from '../components/UI';

export function ResourcePage({ resourceKey }: { resourceKey?: string }) {
  const params = useParams();
  const resource = resourceMap[resourceKey ?? params.resource!];
  const { can } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const search = useDebounce(q);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [advanced, setAdvanced] = useState(false);
  const [create, setCreate] = useState(false);
  const [week, setWeek] = useState(false);
  const allowed = Boolean(resource && can(`${resource.key}.view`));
  const { data, error, loading, reload } = useQuery<PageData>(
    allowed ? `/${resource.key}?${queryString({ page, q: search, ...filters })}` : null,
  );
  if (!allowed) return <ErrorState message="Keine Berechtigung für diesen Bereich." />;
  const manage = can(`${resource.key}.manage`);
  const filter = (key: string, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };
  return (
    <>
      <PageHeading
        eyebrow={
          resource.group === 'warden'
            ? 'WARDEN · ROUTENVERWALTUNG'
            : resource.group === 'money'
              ? 'MONEY TAKER · SANKTIONEN & ABGABEN'
              : 'LEADERSHIP · INTERNER KREIS'
        }
        title={resource.label}
        description={resource.description}
        action={
          manage && (
            <div className="button-row">
              {resource.key === 'contributions' && (
                <button className="button secondary" onClick={() => setWeek(true)}>
                  <CalendarPlus size={17} />
                  Neue Woche
                </button>
              )}
              <button className="button primary" onClick={() => setCreate(true)}>
                <Plus size={17} />
                {resource.key === 'routes'
                  ? 'Route'
                  : resource.key === 'sanctions'
                    ? 'Sanktion'
                  : resource.singular === 'Aufgabe'
                    ? 'Neue Aufgabe'
                    : 'Neuer Eintrag'}
              </button>
            </div>
          )
        }
      />
      {data?.summary && (
        <div className="stats-grid four">
          <div className="stat">
            <span>Offene Abgaben</span>
            <strong>{data.summary.open}</strong>
          </div>
          <div className="stat">
            <span>Erhaltene Abgaben</span>
            <strong>{data.summary.completed}</strong>
          </div>
          <div className="stat">
            <span>Offener Gesamtbetrag</span>
            <strong className="gold-text">{money(data.summary.outstanding)}</strong>
          </div>
          <div className="stat">
            <span>Erhaltener Gesamtbetrag</span>
            <strong className="green-text">{money(data.summary.received)}</strong>
          </div>
        </div>
      )}
      <section className="list-section">
        <div className="list-toolbar">
          <div className="search-input">
            <Search size={17} />
            <input
              aria-label={`${resource.label} suchen`}
              placeholder={`${resource.label} suchen …`}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="filter-actions">
            <select
              aria-label="Nach Status filtern"
              value={filters.status ?? ''}
              onChange={(e) => filter('status', e.target.value)}
            >
              <option value="">Alle Status</option>
              {resource.fields
                .find((f) => f.key === 'status')
                ?.options?.map((v) => (
                  <option key={v}>{v}</option>
                ))}
            </select>
            <button
              className={`button secondary ${advanced ? 'selected' : ''}`}
              aria-expanded={advanced}
              onClick={() => setAdvanced(!advanced)}
            >
              <SlidersHorizontal size={15} />
              Filter
            </button>
          </div>
        </div>
        {advanced && (
          <div className="advanced-filters">
            {resource.fields
              .filter((f) => ['week', 'year', 'relationship'].includes(f.key))
              .map((field) => (
                <label key={field.key}>
                  {field.label}
                  {field.options ? (
                    <select
                      value={filters[field.key] ?? ''}
                      onChange={(e) => filter(field.key, e.target.value)}
                    >
                      <option value="">Alle</option>
                      {field.options.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="number"
                      value={filters[field.key] ?? ''}
                      onChange={(e) => filter(field.key, e.target.value)}
                    />
                  )}
                </label>
              ))}
            {['sanctions', 'contributions', 'members'].includes(resource.key) && (
              <label>
                Rang
                <select value={filters.rank ?? ''} onChange={(e) => filter('rank', e.target.value)}>
                  <option value="">Alle Ränge</option>
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i} value={i + 1}>
                      Rang {i + 1}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {resource.fields
              .filter((f) => ['memberId', 'routeId'].includes(f.key))
              .map((field) => (
                <div key={field.key}>
                  <label>{field.label}</label>
                  <ReferenceInput
                    field={{ ...field, required: false }}
                    value={filters[field.key] ?? ''}
                    onChange={(v) => filter(field.key, v)}
                  />
                </div>
              ))}
            {resource.key === 'factions' && (
              <>
                <label>
                  Kontakt vorhanden
                  <select
                    value={filters.hasContact ?? ''}
                    onChange={(e) => filter('hasContact', e.target.value)}
                  >
                    <option value="">Alle</option>
                    <option value="yes">Ja</option>
                    <option value="no">Nein</option>
                  </select>
                </label>
                <label>
                  Geschäft bekannt
                  <select
                    value={filters.hasBusiness ?? ''}
                    onChange={(e) => filter('hasBusiness', e.target.value)}
                  >
                    <option value="">Alle</option>
                    <option value="yes">Ja</option>
                    <option value="no">Nein</option>
                  </select>
                </label>
              </>
            )}
            <label>
              Erstellt ab
              <input
                type="date"
                value={filters.from ?? ''}
                onChange={(e) => filter('from', e.target.value)}
              />
            </label>
            <label>
              Erstellt bis
              <input
                type="date"
                value={filters.to ?? ''}
                onChange={(e) => filter('to', e.target.value)}
              />
            </label>
            <button
              className="button secondary"
              onClick={() => {
                setFilters({});
                setPage(1);
              }}
            >
              Zurücksetzen
            </button>
          </div>
        )}
        {error ? (
          <ErrorState message={error} retry={reload} />
        ) : loading ? (
          <Skeleton />
        ) : data?.items.length ? (
          <RecordList resource={resource} rows={data.items} onChanged={reload} />
        ) : (
          <Empty
            title={
              q || Object.values(filters).some(Boolean)
                ? 'Keine passenden Einträge'
                : `Noch keine ${resource.label} vorhanden`
            }
            text={
              q || Object.values(filters).some(Boolean)
                ? 'Passe deine Suche oder die Filter an.'
                : 'Mit dem ersten Eintrag beginnt die Übersicht.'
            }
            action={
              manage && (
                <button className="button secondary" onClick={() => setCreate(true)}>
                  <Plus size={16} />
                  Eintrag anlegen
                </button>
              )
            }
          />
        )}
        <Pagination page={page} pageSize={20} total={data?.total ?? 0} onChange={setPage} />
      </section>
      {create && (
        <RecordForm
          resource={resource}
          onClose={() => setCreate(false)}
          onSaved={(row) => {
            if (resource.key === 'routes') {
              setCreate(false);
              reload();
            } else navigate(`/${resource.key}/${row.id}`);
          }}
        />
      )}{' '}
      {week && (
        <NewWeek
          onClose={() => setWeek(false)}
          onSaved={() => {
            setWeek(false);
            reload();
          }}
        />
      )}
    </>
  );
}
function NewWeek({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  now.setDate(now.getDate() + 3 - ((now.getDay() + 6) % 7));
  const isoYear = now.getFullYear();
  const isoWeek = Math.ceil(
    ((now.getTime() - new Date(isoYear, 0, 1).getTime()) / 86400000 + 1) / 7,
  );
  const [year, setYear] = useState(isoYear);
  const [week, setWeek] = useState(isoWeek);
  const [amount, setAmount] = useState(0);
  const [copy, setCopy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const notify = useToast();
  const defaults = useQuery<{ weeklyAmount: string }>('/contributions/defaults');
  useEffect(() => {
    if (defaults.data) setAmount(Number(defaults.data.weeklyAmount));
  }, [defaults.data]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const data = await post<{ created: number }>('/contributions/new-week', {
        year,
        week,
        expected: amount,
        copyPrevious: copy,
      });
      notify(`${data.created} Wochenabgaben wurden angelegt.`);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Neue Woche anlegen" onClose={() => !busy && onClose()}>
      <form onSubmit={submit}>
        <p className="muted">
          Abgaben für aktive und abwesende Mitglieder anlegen. Zahlungen beginnen bei null.
        </p>
        <div className="form-grid">
          <label>
            Kalenderwoche
            <input
              type="number"
              min={1}
              max={53}
              required
              value={week}
              onChange={(e) => setWeek(Number(e.target.value))}
            />
          </label>
          <label>
            Jahr
            <input
              type="number"
              min={2020}
              max={2200}
              required
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            />
          </label>
          <label className="full">
            Sollbetrag je Mitglied
            <input
              type="number"
              min={0}
              step=".01"
              required
              value={amount}
              disabled={copy}
              onChange={(e) => setAmount(Number(e.target.value))}
            />
          </label>
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} />
          Mitglieder und Sollbeträge aus der Vorwoche übernehmen
        </label>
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
            {busy && <Spinner />}Woche anlegen
          </button>
        </div>
      </form>
    </Modal>
  );
}
