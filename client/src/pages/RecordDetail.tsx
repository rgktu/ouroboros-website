import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Trash2, Check, Plus, Clock3 } from 'lucide-react';
import {
  resourceMap,
  type RecordData,
  type PageData,
  type Resource,
} from '../../../shared/resources';
import { useAuth } from '../context/Auth';
import { useQuery } from '../hooks/useQuery';
import { useToast } from '../context/Toast';
import { api, post } from '../services/api';
import {
  Badge,
  Confirm,
  Empty,
  ErrorState,
  Modal,
  PageHeading,
  Pagination,
  Skeleton,
  dateTime,
  money,
  Spinner,
} from '../components/UI';
import { RecordForm } from '../components/RecordForm';
import { fieldValue, RecordList } from '../components/RecordList';
import { Attachments } from '../components/Attachments';
import { MemberPermissions } from '../components/MemberPermissions';
import { CompleteTaskButton } from '../components/CompleteTaskButton';
import { FactionMembersSection } from '../components/FactionMembersSection';
import { FactionClothingSection } from '../components/FactionClothingSection';
import { FactionColorViewer } from '../components/FactionColorViewer';

export function RecordDetail() {
  const { resource: key, id } = useParams();
  const resource = resourceMap[key!];
  const { can } = useAuth();
  const navigate = useNavigate();
  const notify = useToast();
  const [edit, setEdit] = useState(false);
  const [action, setAction] = useState<'archive' | 'receive' | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [colorViewerIndex, setColorViewerIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('details');
  const allowed = Boolean(resource && can(`${key}.view`));
  const { data, loading, error, reload } = useQuery<RecordData>(allowed ? `/${key}/${id}` : null);
  if (!allowed) return <ErrorState message="Keine Berechtigung für diese Akte." />;
  if (error) return <ErrorState message={error} retry={reload} />;
  if (loading || !data) return <Skeleton />;
  const manage = can(`${key}.manage`);
  const links = relatedResources(key!, id!).filter((r) => can(`${r.resource.key}.view`));
  async function execute() {
    if (busy) return;
    setBusy(true);
    try {
      if (action === 'archive') {
        await api(`/${key}/${id}`, { method: 'DELETE' });
        notify('Eintrag wurde archiviert.');
        navigate(`/${key}`);
      } else {
        await post(`/${key}/${id}/receive`);
        notify(key === 'sanctions' ? 'Sanktion wurde als bezahlt markiert.' : 'Zahlung wurde als erhalten markiert.');
        reload();
      }
      setAction(null);
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Link className="back-link" to={`/${key}`}>
        <ArrowLeft size={15} />
        Zurück zu {resource.label}
      </Link>
      <PageHeading
        eyebrow={`${resource.singular.toUpperCase()} · VERTRAULICHE AKTE`}
        title={
          key === 'sanctions'
            ? (data._labels as Record<string, string> | undefined)?.memberId ?? data.name
            : data.name
        }
        description={`Zuletzt aktualisiert am ${dateTime(data.updatedAt)}`}
        action={
          manage && (
            <div className="button-row">
              <button className="button secondary" onClick={() => setEdit(true)}>
                <Pencil size={16} />
                Bearbeiten
              </button>
              <button
                className="icon-button bordered"
                aria-label="Eintrag archivieren"
                onClick={() => setAction('archive')}
              >
                <Trash2 size={17} />
              </button>
            </div>
          )
        }
      />
      <div className="detail-status">
        {['money-tasks', 'warden-tasks'].includes(key!) && <CompleteTaskButton key={`${data.id}:${data.status}`} resource={key!} task={data} onChanged={reload} />}
        <Badge value={data.status} sanction={resource.key === 'sanctions'} />
        {data.rank ? <span>Rang {String(data.rank)}</span> : null}
        {data.relationship ? <Badge value={data.relationship} /> : null}
        {data.dueAt ? (
          <span>
            <Clock3 size={14} />
            Fällig: {dateTime(data.dueAt)}
          </span>
        ) : null}
        {manage &&
          ['sanctions', 'contributions'].includes(key!) &&
          !['BEZAHLT', 'ERHALTEN', 'BEFREIT', 'ERLEDIGT', 'AUFGEHOBEN'].includes(data.status) && (
            <button className="button primary" onClick={() => setAction('receive')}>
              <Check size={16} />
              {key === 'sanctions' ? 'Als bezahlt markieren' : 'Als erhalten markieren'}
            </button>
          )}
      </div>
      {key === 'sanctions' ? (
        <section className="panel sanction-detail">
          <div className="detail-grid">
            <div>
              <dt>Grund</dt>
              <dd>{String(data.reason || '—')}</dd>
            </div>
            <div>
              <dt>Noch offen</dt>
              <dd className="gold-text">{money(data.outstanding ?? data.amount)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd><Badge value={data.status} sanction={resource.key === 'sanctions'} /></dd>
            </div>
          </div>
          {manage && !['BEZAHLT', 'ERLEDIGT', 'AUFGEHOBEN'].includes(String(data.status)) && (
            <div className="button-row">
              <button className="button secondary" onClick={() => setPaymentOpen(true)}>
                Zahlung eintragen
              </button>
            </div>
          )}
        </section>
      ) : key === 'contributions' ? (
        <div className="stats-grid three">
          <div className="stat">
            <span>Sollbetrag</span>
            <strong>{money(data.expected)}</strong>
          </div>
          <div className="stat">
            <span>Bereits erhalten</span>
            <strong className="green-text">{money(data.received)}</strong>
          </div>
          <div className="stat">
            <span>Noch offen</span>
            <strong className="gold-text">{money(data.outstanding)}</strong>
          </div>
        </div>
      ) : null}
      <div className="tabs" role="tablist" aria-label="Aktenbereiche">
        {(key === 'factions'
          ? [
              ['details', 'Übersicht'],
              ['members', 'Mitglieder'],
              ...(links.length ? [['connections', 'Verbindungen']] : []),
              ['clothing', 'Kleidung'],
              ...(resource.images ? [['files', 'Bilder & Dokumente']] : []),
              ['history', 'Verlauf'],
            ]
          : [
              ['details', 'Übersicht'],
              ...(links.length ? [['connections', 'Verbindungen']] : []),
              ...(resource.images ? [['files', 'Bilder & Dokumente']] : []),
              ['history', 'Verlauf'],
            ]
        ).map(([value, label]) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? 'active' : ''}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'details' && key !== 'sanctions' && (
        <section className="panel">
          <div className="section-heading">
            <h2>Allgemeine Informationen</h2>
            <span className="eyebrow">OUROBOROS</span>
          </div>
          <dl className={`detail-grid ${key === 'factions' ? 'faction-detail-grid' : ''}`}>
            {resource.fields
              .filter(
                (f) =>
                  f.key !== 'name' &&
                  (f.kind !== 'reference' ||
                    can(`${f.ref}.view`) ||
                    (f.ref === 'members' && can('members.lookup'))),
              )
              .flatMap((field) => {
                const element = (
                  <div key={field.key} className={field.kind === 'textarea' ? 'full' : ''}>
                    <dt>{field.label}</dt>
                    <dd>
                      {field.kind === 'reference' && data[field.key] && can(`${field.ref}.view`) ? (
                        <Link to={`/${field.ref}/${data[field.key]}`}>{fieldValue(field, data)}</Link>
                      ) : field.key === 'status' ? (
                        <Badge value={data.status} sanction={resource.key === 'sanctions'} />
                      ) : (
                        fieldValue(field, data)
                      )}
                    </dd>
                  </div>
                );
                if (key === 'factions' && field.key === 'status') {
                  const colorsElement = (
                    <div key="faction-colors">
                      <dt>Farben</dt>
                      <dd>
                        {Array.isArray(data.colors) && data.colors.length > 0 ? (
                          <div className="faction-color-swatches">
                            {(data.colors as { id?: string; name: string; hex: string }[]).map((c, i) => (
                              <div
                                key={c.id || i}
                                className="faction-color-swatch-item clickable"
                                role="button"
                                tabIndex={0}
                                title={`${c.name || 'Farbe'} (${c.hex}) — Klicken für Vorschau`}
                                onClick={() => setColorViewerIndex(i)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setColorViewerIndex(i);
                                  }
                                }}
                              >
                                <span className="color-box" style={{ backgroundColor: c.hex }} />
                                {c.name && <span className="color-label">{c.name}</span>}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </dd>
                    </div>
                  );
                  return [colorsElement, element];
                }
                return [element];
              })}
            {data.receivedAt ? (
              <div>
                <dt>Erhalten am</dt>
                <dd>{dateTime(data.receivedAt)}</dd>
              </div>
            ) : null}
            {data.completedAt ? (
              <div>
                <dt>Abgeschlossen am</dt>
                <dd>{dateTime(data.completedAt)}</dd>
              </div>
            ) : null}
            {data.processedBy ? (
              <div>
                <dt>Eingetragen von</dt>
                <dd>{String(data.processedBy)}</dd>
              </div>
            ) : null}
          </dl>
        </section>
      )}
      {tab === 'details' && key === 'members' && can('accounts.manage') && <MemberPermissions userId={typeof data.userId === 'string' ? data.userId : null} />}
      {tab === 'members' && key === 'factions' && <FactionMembersSection factionId={id!} manage={manage} />}
      {tab === 'connections' && links.map((link) => <Related key={link.resource.key} {...link} />)}
      {tab === 'clothing' && key === 'factions' && <FactionClothingSection factionId={id!} manage={manage} />}
      {tab === 'files' && <Attachments entityType={key!} entityId={id!} manage={manage} />}{' '}
      {tab === 'history' && <EntityHistory resource={key!} id={id!} />}{' '}
      {edit && (
        <RecordForm
          resource={resource}
          record={data}
          onClose={() => setEdit(false)}
          onSaved={() => {
            setEdit(false);
            reload();
          }}
        />
      )}{' '}
      {action && (
        <Confirm
          title={
            action === 'archive'
              ? 'Eintrag archivieren?'
              : key === 'sanctions'
                ? 'Sanktion als bezahlt markieren?'
                : 'Zahlung als erhalten markieren?'
          }
          text={
            action === 'archive'
              ? 'Der Eintrag verschwindet aus der aktiven Übersicht. Der bisherige Verlauf bleibt erhalten.'
              : key === 'sanctions'
                ? 'Der offene Betrag wird auf 0 $ gesetzt. Datum und Bearbeiter werden dokumentiert.'
              : 'Der vollständige Betrag wird als erhalten vermerkt. Datum und Bearbeiter werden dokumentiert.'
          }
          busy={busy}
          onClose={() => setAction(null)}
          onConfirm={() => void execute()}
        />
      )}
      {paymentOpen && (
        <PaymentModal
          outstanding={Number(data.outstanding ?? data.amount ?? 0)}
          onClose={() => setPaymentOpen(false)}
          onSaved={() => {
            setPaymentOpen(false);
            reload();
          }}
        />
      )}
      {colorViewerIndex !== null && Array.isArray(data.colors) && data.colors.length > 0 && (
        <FactionColorViewer
          colors={data.colors as { id?: string; name: string; hex: string }[]}
          initial={colorViewerIndex}
          onClose={() => setColorViewerIndex(null)}
        />
      )}
    </>
  );
}

function PaymentModal({
  outstanding,
  onClose,
  onSaved,
}: {
  outstanding: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { id } = useParams();
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const notify = useToast();
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await post(`/sanctions/${id}/payment`, { amount });
      notify('Zahlung wurde eingetragen.');
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Zahlung eintragen" onClose={() => !busy && onClose()}>
      <form onSubmit={submit}>
        <p className="muted">Noch offen: {money(outstanding)}</p>
        <div className="form-field">
          <label htmlFor="sanction-payment">Gezahlter Betrag</label>
          <input
            id="sanction-payment"
            aria-label="Gezahlter Betrag"
            type="number"
            min="0.01"
            max={outstanding}
            step=".01"
            required
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            Abbrechen
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? <Spinner /> : null}Speichern
          </button>
        </div>
      </form>
    </Modal>
  );
}
function relatedResources(key: string, id: string) {
  const mapping: Record<string, [string, string][]> = {
    routes: [
      ['families', 'routeId'],
      ['civilians', 'routeId'],
      ['agreements', 'routeId'],
      ['contacts', 'routeId'],
      ['warden-tasks', 'routeId'],
    ],
    factions: [
      ['faction-contacts', 'factionId'],
      ['faction-businesses', 'factionId'],
      ['faction-information', 'factionId'],
      ['faction-routes', 'factionId'],
      ['agreements', 'factionId'],
      ['contacts', 'factionId'],
    ],
    families: [
      ['agreements', 'familyId'],
      ['warden-tasks', 'familyId'],
    ],
    civilians: [
      ['agreements', 'civilianId'],
      ['warden-tasks', 'civilianId'],
    ],
    members: [
      ['contributions', 'memberId'],
      ['sanctions', 'memberId'],
      ['money-tasks', 'memberId'],
    ],
  };
  return (mapping[key] ?? []).flatMap(([target, field]) => {
    const resource = resourceMap[target];
    return resource ? [{ resource, field, id }] : [];
  });
}
function Related({ resource, field, id }: { resource: Resource; field: string; id: string }) {
  const [page, setPage] = useState(1);
  const [create, setCreate] = useState(false);
  const { can } = useAuth();
  const { data, error, loading, reload } = useQuery<PageData>(
    `/${resource.key}?${field}=${id}&page=${page}`,
  );
  return (
    <section className="panel related-section">
      <div className="section-heading">
        <h2>{resource.label}</h2>
        {can(`${resource.key}.manage`) && (
          <button className="button secondary" onClick={() => setCreate(true)}>
            <Plus size={15} />
            Hinzufügen
          </button>
        )}
      </div>
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading ? (
        <Skeleton />
      ) : data?.items.length ? (
        <RecordList resource={resource} rows={data.items} />
      ) : (
        <Empty title="Noch keine Einträge verknüpft" text={resource.description} />
      )}
      <Pagination page={page} pageSize={20} total={data?.total ?? 0} onChange={setPage} />
      {create && (
        <RecordForm
          resource={resource}
          defaults={{ [field]: id }}
          onClose={() => setCreate(false)}
          onSaved={() => {
            setCreate(false);
            reload();
          }}
        />
      )}
    </section>
  );
}
interface HistoryData {
  items: {
    id: string;
    description: string;
    actorName: string;
    actorRank: number;
    createdAt: string;
  }[];
  total: number;
}
function EntityHistory({ resource, id }: { resource: string; id: string }) {
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useQuery<HistoryData>(
    `/${resource}/${id}/history?page=${page}`,
  );
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>Änderungsverlauf</h2>
        <span className="eyebrow">LÜCKENLOS DOKUMENTIERT</span>
      </div>
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading ? (
        <Skeleton />
      ) : data?.items.length ? (
        <div className="activity-list">
          {data.items.map((item) => (
            <div className="activity" key={item.id}>
              <span className="activity-icon">
                <Clock3 size={16} />
              </span>
              <div>
                <p>{item.description}</p>
                <span>
                  {item.actorName} · Rang {item.actorRank}
                </span>
              </div>
              <time>{dateTime(item.createdAt)}</time>
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title="Noch kein Verlauf vorhanden"
          text="Änderungen an dieser Akte werden hier dokumentiert."
        />
      )}
      <Pagination page={page} pageSize={20} total={data?.total ?? 0} onChange={setPage} />
    </section>
  );
}
