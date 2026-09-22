import { useState } from 'react';
import { Search, History } from 'lucide-react';
import { resources } from '../../../shared/resources';
import { useAuth } from '../context/Auth';
import { useDebounce, useQuery } from '../hooks/useQuery';
import { queryString } from '../services/api';
import {
  Empty,
  ErrorState,
  Modal,
  PageHeading,
  Pagination,
  Skeleton,
  dateTime,
} from '../components/UI';
interface Event {
  id: string;
  actorName: string;
  actorRank: number;
  action: string;
  area: string;
  description: string;
  createdAt: string;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  entityId: string;
  entityType: string;
}
const labels = Object.fromEntries(resources.flatMap((r) => r.fields.map((f) => [f.key, f.label])));
export function AuditPage() {
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const search = useDebounce(q);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Event | null>(null);
  const { data, loading, error, reload } = useQuery<{ items: Event[]; total: number }>(
    can('audit.view') ? `/audit-logs?${queryString({ page, q: search, ...filters })}` : null,
  );
  if (!can('audit.view')) return <ErrorState message="Keine Berechtigung für diesen Bereich." />;
  const filter = (key: string, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };
  return (
    <>
      <PageHeading
        eyebrow="SYSTEM · CHRONIK"
        title="Verlauf"
        description="Jede Änderung. Jede Entscheidung. Nachvollziehbar dokumentiert."
      />
      <section className="list-section">
        <div className="list-toolbar">
          <div className="search-input">
            <Search size={17} />
            <input
              aria-label="Verlauf durchsuchen"
              placeholder="Verlauf durchsuchen …"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <select
            aria-label="Bereich filtern"
            value={filters.area ?? ''}
            onChange={(e) => filter('area', e.target.value)}
          >
            <option value="">Alle Bereiche</option>
            {resources.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
            <option value="users">Zugänge</option>
            <option value="accounts">Anmeldungen</option>
            <option value="settings">Einstellungen</option>
          </select>
        </div>
        <details className="audit-filter-details">
          <summary>Weitere Filter</summary>
          <div className="advanced-filters">
            <label>
              Person
              <input
                value={filters.actor ?? ''}
                onChange={(e) => filter('actor', e.target.value)}
              />
            </label>
            <label>
              Aktion
              <select
                value={filters.action ?? ''}
                onChange={(e) => filter('action', e.target.value)}
              >
                <option value="">Alle Aktionen</option>
                {[
                  ['CREATE', 'Erstellt'],
                  ['UPDATE', 'Aktualisiert'],
                  ['DELETE', 'Entfernt'],
                  ['LOGIN', 'Angemeldet'],
                  ['LOGOUT', 'Abgemeldet'],
                  ['PASSWORD', 'Passwort geändert'],
                  ['RANK_CHANGE', 'Rang geändert'],
                  ['RECEIVED', 'Abgabe erhalten'],
                  ['PAID', 'Sanktion bezahlt'],
                  ['DISABLE', 'Zugang deaktiviert'],
                  ['ENABLE', 'Zugang reaktiviert'],
                  ['UPLOAD', 'Datei hinzugefügt'],
                ].map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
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
            <label>
              Von
              <input
                type="date"
                value={filters.from ?? ''}
                onChange={(e) => filter('from', e.target.value)}
              />
            </label>
            <label>
              Bis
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
        </details>
        {error ? (
          <ErrorState message={error} retry={reload} />
        ) : loading ? (
          <Skeleton />
        ) : data?.items.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Zeitpunkt</th>
                  <th>Person</th>
                  <th>Bereich</th>
                  <th>Vorgang</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((event) => (
                  <tr key={event.id}>
                    <td className="nowrap">{dateTime(event.createdAt)}</td>
                    <td>
                      <strong>{event.actorName}</strong>
                      <small className="cell-sub">Rang {event.actorRank}</small>
                    </td>
                    <td>
                      {resources.find((r) => r.key === event.area)?.label ??
                        (event.area === 'accounts'
                          ? 'Anmeldung'
                          : event.area === 'users'
                            ? 'Zugänge'
                            : 'System')}
                    </td>
                    <td>
                      <button
                        className="text-button audit-description"
                        onClick={() => setSelected(event)}
                      >
                        {event.description}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="Keine Vorgänge gefunden" text="Passe deine Suche oder die Filter an." />
        )}
        <Pagination page={page} pageSize={30} total={data?.total ?? 0} onChange={setPage} />
      </section>
      {selected && (
        <Modal title="Vorgang im Detail" onClose={() => setSelected(null)} wide>
          <p className="audit-event-title">
            <History size={19} />
            {selected.description}
          </p>
          <p className="muted">
            {selected.actorName} · Rang {selected.actorRank} · {dateTime(selected.createdAt)}
          </p>
          <button
            className="button secondary"
            onClick={() => {
              filter('entityId', selected.entityId);
              setSelected(null);
            }}
          >
            Nur diese Akte im Verlauf anzeigen
          </button>
          <div className="audit-comparison">
            {[
              ['Vorher', selected.beforeData],
              ['Nachher', selected.afterData],
            ].map(([title, snapshot]) => (
              <div key={String(title)}>
                <h3>{String(title)}</h3>
                <dl>
                  {snapshot && typeof snapshot === 'object' ? (
                    Object.entries(snapshot)
                      .filter(
                        ([key]) =>
                          !['id', 'createdBy', 'deletedAt'].includes(key) && !key.endsWith('Id'),
                      )
                      .map(([key, value]) => (
                        <div key={key}>
                          <dt>
                            {labels[key] ??
                              (
                                {
                                  icName: 'IC-Name',
                                  rankId: 'Rang',
                                  status: 'Status',
                                  createdAt: 'Erstellt',
                                  updatedAt: 'Aktualisiert',
                                  mustChangePassword: 'Passwortwechsel erforderlich',
                                  permissions: 'Zusätzliche Freigaben',
                                } as Record<string, string>
                              )[key] ??
                              'Angabe'}
                          </dt>
                          <dd>
                            {value === null
                              ? '—'
                              : typeof value === 'boolean'
                                ? value
                                  ? 'Ja'
                                  : 'Nein'
                                : typeof value === 'object'
                                  ? 'Verknüpfte Angaben aktualisiert'
                                  : String(value)}
                          </dd>
                        </div>
                      ))
                  ) : (
                    <p className="muted">Keine Angaben</p>
                  )}
                </dl>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
