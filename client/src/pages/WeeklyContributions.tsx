import { useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Check, Plus } from 'lucide-react';
import type { PageData, RecordData } from '../../../shared/resources';
import { currentWeek, isoWeek, weekLabel, weekStart } from '../../../shared/weeks';
import { useAuth } from '../context/Auth';
import { useToast } from '../context/Toast';
import { useDebounce, useQuery } from '../hooks/useQuery';
import { patch, post, queryString } from '../services/api';
import { ReferenceInput } from '../components/RecordForm';
import {
  Badge,
  Empty,
  ErrorState,
  Modal,
  PageHeading,
  Pagination,
  Skeleton,
  Spinner,
  money,
} from '../components/UI';

type Editor = { kind: 'payment' | 'entry' | 'edit' | 'default'; row?: RecordData };
const statuses = [
  ['', 'Alle'],
  ['OFFEN', 'Offen'],
  ['TEILWEISE', 'Teilweise'],
  ['ERHALTEN', 'Bezahlt'],
  ['BEFREIT', 'Befreit'],
];
function memberName(row: RecordData) {
  return (
    (row._labels as Record<string, string> | undefined)?.memberId ??
    row.name.replace(/ · KW .+$/, '')
  );
}
export function WeeklyContributions() {
  const { can } = useAuth();
  const notify = useToast();
  const [week, setWeek] = useState(currentWeek);
  const [q, setQ] = useState('');
  const search = useDebounce(q);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const allowed = can('contributions.view');
  const manage = can('contributions.manage');
  const defaults = useQuery<{ weeklyAmount: string }>(allowed ? '/contributions/defaults' : null);
  const { data, loading, error, reload } = useQuery<PageData>(
    allowed ? `/contributions?${queryString({ ...week, page, q: search, status })}` : null,
  );
  if (!allowed) return <ErrorState message="Keine Berechtigung für diesen Bereich." />;
  function move(direction: number) {
    const next = isoWeek(
      new Date(weekStart(week.year, week.week).getTime() + direction * 7 * 86400000),
    );
    if (next.year < 2020 || next.year > 2200) return;
    setWeek(next);
    setPage(1);
  }
  async function createWeek() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await post<{ created: number }>('/contributions/new-week', week);
      notify(`${result.created} aktive Mitglieder übernommen.`);
      reload();
    } catch (e) {
      notify((e as Error).message, true);
      reload();
    } finally {
      setBusy(false);
    }
  }
  const summary = data?.summary;
  return (
    <>
      <PageHeading
        title="Wochenabgabe"
        eyebrow="FINANZEN"
        description="Woche öffnen · Mitglied sehen · Zahlung eintragen"
        action={
          <div className="button-row">
            {defaults.data && (
              <button
                className="button secondary"
                disabled={!manage}
                onClick={() => setEditor({ kind: 'default' })}
              >
                Standard: {money(defaults.data.weeklyAmount)}
              </button>
            )}
            {manage && (
              <button
                className="button secondary"
                disabled={!defaults.data || loading}
                onClick={() => setEditor({ kind: 'entry' })}
              >
                <Plus size={16} />
                Eintrag
              </button>
            )}
            {manage && !loading && !error && summary?.weekTotal === 0 && (
              <button className="button primary" disabled={busy} onClick={() => void createWeek()}>
                {busy && <Spinner />}Woche anlegen
              </button>
            )}
          </div>
        }
      />
      {defaults.error && <ErrorState message={defaults.error} retry={defaults.reload} />}
      <section className="list-section weekly-contributions">
        <div className="list-toolbar">
          <div className="week-navigation">
            <button
              className="icon-button bordered"
              aria-label="Vorherige Woche"
              disabled={busy}
              onClick={() => move(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <strong>{weekLabel(week.year, week.week)}</strong>
            <button
              className="icon-button bordered"
              aria-label="Nächste Woche"
              disabled={busy}
              onClick={() => move(1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <input
            aria-label="Mitglied suchen"
            placeholder="Mitglied suchen …"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </div>
        {error ? (
          <ErrorState message={error} retry={reload} />
        ) : loading ? (
          <Skeleton />
        ) : (
          <>
            <div className="stats-grid four weekly-totals" aria-label="Wochensummen">
              <div className="stat">
                <span>SOLL</span>
                <strong>{money(summary?.expected ?? 0)}</strong>
              </div>
              <div className="stat">
                <span>EINGEZAHLT</span>
                <strong className="green-text">{money(summary?.received ?? 0)}</strong>
              </div>
              <div className="stat">
                <span>OFFEN</span>
                <strong>{money(summary?.outstanding ?? 0)}</strong>
              </div>
              <div className="stat">
                <span>ERFÜLLT</span>
                <strong className="gold-text">
                  {summary?.weekTotal ? summary.fulfilled.toLocaleString('de-DE') : 0} %
                </strong>
              </div>
            </div>
            <div className="tabs weekly-filters" aria-label="Statusfilter">
              {statuses.map(([value, label]) => (
                <button
                  key={value}
                  className={status === value ? 'active' : ''}
                  aria-pressed={status === value}
                  onClick={() => {
                    setStatus(value);
                    setPage(1);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {!data?.items.length ? (
              <Empty
                title={
                  summary?.weekTotal
                    ? 'Keine passenden Mitglieder'
                    : 'Für diese Woche gibt es noch keine Einträge'
                }
                text={
                  summary?.weekTotal
                    ? 'Passe die Suche oder den Filter an.'
                    : 'Mit „Woche anlegen“ werden alle aktiven Mitglieder übernommen.'
                }
              />
            ) : (
              <div className="table-scroll">
                <table className="data-table weekly-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Rang</th>
                      <th>Soll</th>
                      <th>Bezahlt</th>
                      <th>Offen</th>
                      <th>Status</th>
                      <th>Aktion</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((row) => (
                      <tr
                        key={row.id}
                        className={row.status === 'ERHALTEN' ? 'contribution-paid' : ''}
                      >
                        <td>
                          <strong>{memberName(row)}</strong>
                        </td>
                        <td>{String(row.rank)}</td>
                        <td>
                          {manage ? (
                            <button
                              className="text-link"
                              aria-label={`Sollbetrag für ${memberName(row)} bearbeiten`}
                              onClick={() => setEditor({ kind: 'edit', row })}
                            >
                              {money(row.expected)}
                            </button>
                          ) : (
                            money(row.expected)
                          )}
                        </td>
                        <td className="green-text">{money(row.received)}</td>
                        <td>{money(row.outstanding)}</td>
                        <td>
                          <Badge value={row.status === 'ERHALTEN' ? 'BEZAHLT' : row.status} />
                        </td>
                        <td>
                          {row.status === 'ERHALTEN' ? (
                            <span className="payment-done">
                              <Check size={16} />
                              Erledigt
                            </span>
                          ) : row.status === 'BEFREIT' ? (
                            <span className="muted">Keine Zahlung nötig</span>
                          ) : manage ? (
                            <button
                              className="button secondary"
                              onClick={() => setEditor({ kind: 'payment', row })}
                            >
                              Zahlung eintragen
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination
              page={page}
              pageSize={data?.pageSize ?? 20}
              total={data?.total ?? 0}
              onChange={setPage}
            />
          </>
        )}
      </section>
      {editor && (
        <ContributionEditor
          editor={editor}
          week={week}
          standard={defaults.data?.weeklyAmount ?? '50000'}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            reload();
            defaults.reload();
          }}
        />
      )}
    </>
  );
}

function ContributionEditor({
  editor,
  week,
  standard,
  onClose,
  onSaved,
}: {
  editor: Editor;
  week: { week: number; year: number };
  standard: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { kind, row } = editor;
  const notify = useToast();
  const [amount, setAmount] = useState(kind === 'payment' ? '' : String(row?.expected ?? standard));
  const [member, setMember] = useState('');
  const [note, setNote] = useState(kind === 'edit' ? String(row?.notes ?? '') : '');
  const [exempt, setExempt] = useState(row?.status === 'BEFREIT');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(complete = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (kind === 'payment')
        await post(`/contributions/${row!.id}/payment`, {
          ...(complete ? { complete: true } : { amount: Number(amount) }),
          note,
        });
      else if (kind === 'default')
        await patch('/contributions/defaults', { weeklyAmount: Number(amount) });
      else if (kind === 'edit')
        await patch(`/contributions/${row!.id}`, {
          expected: Number(amount),
          status: exempt ? 'BEFREIT' : 'OFFEN',
          notes: note,
        });
      else
        await post('/contributions', {
          ...week,
          memberId: member,
          expected: Number(amount),
          notes: note,
        });
      notify(kind === 'payment' ? 'Zahlung gespeichert.' : 'Gespeichert.');
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void save();
  }
  return (
    <Modal
      title={
        {
          payment: 'Zahlung eintragen',
          entry: 'Mitglied zur Woche hinzufügen',
          edit: 'Sollbetrag bearbeiten',
          default: 'Standard-Wochenabgabe',
        }[kind]
      }
      onClose={() => !busy && onClose()}
    >
      <form onSubmit={submit}>
        {kind === 'default' && (
          <p className="muted">
            Gilt für neu angelegte Wochen und Einträge. Bestehende Sollbeträge bleiben erhalten.
          </p>
        )}
        {kind === 'entry' && <p className="muted">{weekLabel(week.year, week.week)}</p>}
        {row && (
          <div className="payment-summary">
            <p>
              Mitglied: <strong>{memberName(row)}</strong>
            </p>
            <dl>
              <div>
                <dt>Soll</dt>
                <dd>{money(row.expected)}</dd>
              </div>
              <div>
                <dt>Bereits bezahlt</dt>
                <dd>{money(row.received)}</dd>
              </div>
              <div>
                <dt>Noch offen</dt>
                <dd>{money(row.outstanding)}</dd>
              </div>
            </dl>
          </div>
        )}
        <fieldset disabled={busy} className="contribution-fields">
          {kind === 'entry' && (
            <div>
              <label>Mitglied</label>
              <ReferenceInput
                field={{
                  key: 'memberId',
                  label: 'Mitglied',
                  kind: 'reference',
                  ref: 'members',
                  required: true,
                }}
                value={member}
                onChange={setMember}
              />
            </div>
          )}
          <label>
            {kind === 'payment' ? 'Betrag ($)' : 'Sollbetrag ($)'}
            <input
              type="number"
              min={kind === 'payment' ? 0.01 : kind === 'edit' ? Number(row!.received) : 0}
              max={kind === 'payment' ? Number(row!.outstanding) : 999999999999.99}
              step="0.01"
              required
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          {kind !== 'default' && (
            <label>
              Notiz (optional)
              <textarea
                maxLength={2000}
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          )}
          {kind === 'edit' && (
            <label className="checkbox">
              <input
                type="checkbox"
                checked={exempt}
                onChange={(e) => setExempt(e.target.checked)}
              />
              Für diese Woche befreit
            </label>
          )}
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button className="button secondary" type="button" disabled={busy} onClick={onClose}>
            Abbrechen
          </button>
          {kind === 'payment' && (
            <button
              className="button secondary"
              type="button"
              disabled={busy}
              onClick={() => void save(true)}
            >
              Komplett bezahlt
            </button>
          )}
          <button className="button primary" disabled={busy}>
            {busy && <Spinner />}
            {kind === 'payment' ? 'Zahlung speichern' : 'Speichern'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
