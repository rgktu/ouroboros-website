import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowUpRight, Plus, Pencil, Archive } from 'lucide-react';
import {
  resourceMap,
  type Attachment,
  type PageData,
  type RecordData,
} from '../../../shared/resources';
import { useAuth } from '../context/Auth';
import { useQuery } from '../hooks/useQuery';
import { api } from '../services/api';
import { useToast } from '../context/Toast';
import { RecordForm } from '../components/RecordForm';
import { Attachments } from '../components/Attachments';
import { ImageViewer } from '../components/ImageViewer';
import { PersonalSanctions } from './PersonalSanctions';
import { OnlinePage } from './Online';
import { SanctionCatalog } from './SanctionCatalog';
import { usePersonalSanctions } from '../context/PersonalSanctions';
import {
  Badge,
  Confirm,
  Empty,
  ErrorState,
  PageHeading,
  Pagination,
  Skeleton,
  dateTime,
  dateOnly,
  money,
} from '../components/UI';

export const infoSections = [
  { key: 'online', label: 'Online', description: 'Wer ist gerade im Dienst?' },
  { key: 'my-sanctions', label: 'Meine Sanktionen', description: 'Deine persönlichen Sanktionen.' },
  { key: 'routes', label: 'Routen', description: 'Alle Routen, Standorte und Bilder.' },
  { key: 'members', label: 'Mitglieder', description: 'Unser gemeinsames Mitgliederverzeichnis.' },
  { key: 'rules', label: 'Regelwerk', description: 'Regeln und interne Vorgaben.' },
  { key: 'sanctions', label: 'Sanktionsliste', description: 'Übersicht über mögliche Sanktionen.' },
  { key: 'vehicles', label: 'Fahrzeuge', description: 'Unsere Fahrzeuge und deren Informationen.' },
  { key: 'properties', label: 'Anwesen', description: 'Informationen über unsere Anwesen.' },
  { key: 'concept', label: 'Konzept', description: 'Unser Organisationskonzept.' },
];
export function MemberInfo() {
  const { section, id } = useParams();
  const { can } = useAuth();
  const personalSanctions = usePersonalSanctions();
  if (!can(section && section !== 'online' ? `info-${section}.view` : 'memberInfo.view'))
    return <ErrorState message="Keine Berechtigung für diesen Bereich." />;
  if (!section)
    return (
      <>
        <PageHeading
          title="Mitgliederbereich"
          eyebrow="OUROBOROS"
          description="Interne Informationen"
        />
        <div className="workspace-cards info-cards">
          {infoSections
            .filter((s) => can(s.key === 'online' ? 'memberInfo.view' : `info-${s.key}.view`))
            .map((s, i) => (
              <Link className="workspace-card" key={s.key} to={`/member-info/${s.key}`}>
                <span className="eyebrow">0{i + 1}</span>
              <h2>{s.label}{s.key === 'my-sanctions' && personalSanctions.count > 0 && <span className="unread-badge" aria-label={`${personalSanctions.count} offene persönliche Sanktionen`}>{personalSanctions.count}</span>}</h2>
                <p>{s.description}</p>
                <span className="workspace-card-action">
                  Öffnen <ArrowUpRight size={17} />
                </span>
              </Link>
            ))}
        </div>
      </>
    );
  if (section === 'online') return <OnlinePage />;
  if (section === 'sanctions' && !id) return <SanctionCatalog />;
  if (section === 'routes') return <MemberRoutes key={id ?? 'routes'} id={id} />;
  if (section === 'my-sanctions') return <PersonalSanctions key={id ?? 'my-sanctions'} id={id} />;
  if (
    !infoSections.some((s) => s.key === section) ||
    section === 'members' ||
    (section === 'sanctions' && id)
  )
    return <ErrorState message="Seite nicht gefunden." />;
  return <InfoContent key={`${section}/${id ?? ''}`} section={section} id={id} />;
}
function InfoContent({ section, id }: { section: string; id?: string }) {
  const { can } = useAuth();
  const notify = useToast();
  const navigate = useNavigate();
  const resource = resourceMap[`info-${section}`];
  const catalogue = section === 'sanctions';
  const manage = !catalogue && can(`info-${section}.manage`);
  const meta = infoSections.find((s) => s.key === section)!;
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useQuery<PageData | RecordData>(
    catalogue
      ? `/member-info/sanctions?page=${page}`
      : `/${resource.key}${id ? `/${id}` : `?page=${page}`}`,
  );
  const [editing, setEditing] = useState<RecordData | 'new' | null>(null);
  const [removing, setRemoving] = useState<RecordData | null>(null);
  const [busy, setBusy] = useState(false);
  async function remove() {
    if (!removing || busy) return;
    setBusy(true);
    try {
      await api(`/${resource.key}/${removing.id}`, { method: 'DELETE' });
      setRemoving(null);
      notify('Eintrag wurde archiviert.');
      if (id) navigate(`/member-info/${section}`);
      else reload();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  const rows = !data ? [] : id ? [data as RecordData] : (data as PageData).items;
  const actions = (row: RecordData) =>
    manage && (
      <div className="info-actions">
        <button className="button secondary" onClick={() => setEditing(row)}>
          <Pencil size={15} />
          {section === 'concept' ? 'Konzept bearbeiten' : 'Bearbeiten'}
        </button>
        <button
          className="icon-button"
          aria-label={`${row.name} archivieren`}
          onClick={() => setRemoving(row)}
        >
          <Archive size={17} />
        </button>
      </div>
    );
  return (
    <>
      <Link className="text-link" to={id ? `/member-info/${section}` : '/member-info'}>
        ← {id ? meta.label : 'Mitgliederbereich'}
      </Link>
      <PageHeading
        title={id && data ? (data as RecordData).name : meta.label}
        eyebrow="MITGLIEDERBEREICH"
        description={meta.description}
        action={
          manage && !id ? (
            <button className="button secondary" onClick={() => setEditing('new')}>
              <Plus size={16} />
              {section === 'concept' ? 'Konzept hinterlegen' : 'Hinzufügen'}
            </button>
          ) : catalogue && can('sanction-catalog.manage') ? (
            <Link className="button secondary" to="/sanction-catalog">
              Katalog verwalten <ArrowUpRight size={16} />
            </Link>
          ) : undefined
        }
      />
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading ? (
        <Skeleton />
      ) : !rows.length ? (
        <Empty
          title="Noch keine Informationen hinterlegt"
          text="Freigegebene Informationen erscheinen hier."
        />
      ) : (
        <div
          className={
            ['vehicles', 'properties'].includes(section) && !id
              ? 'info-cards workspace-cards'
              : 'info-articles'
          }
        >
          {rows.map((row) => (
            <article className="panel info-article" key={row.id}>
              {['vehicles', 'properties'].includes(section) && !id ? (
                <>
                  {row._cover ? (
                    <Link to={`/member-info/${section}/${row.id}`}>
                      <img
                        className="info-cover"
                        src={`/api/attachments/${String(row._cover)}/file`}
                        alt={row.name}
                      />
                    </Link>
                  ) : null}
                  <Badge value={row.status} />
                  <h2>
                    <Link to={`/member-info/${section}/${row.id}`}>{row.name}</Link>
                  </h2>
                  <p className="info-text">
                    {section === 'vehicles' && row.availableFromRank
                      ? `Verfügbar ab Rang ${String(row.availableFromRank)}`
                      : String(row.description || row.location || row.model || '')}
                  </p>
                  <Link className="text-link" to={`/member-info/${section}/${row.id}`}>
                    Informationen & Bilder <ArrowUpRight size={16} />
                  </Link>
                  {actions(row)}
                </>
              ) : (
                <>
                  <div className="info-article-heading">
                    <div>
                      {section === 'rules' && (
                        <span className="eyebrow">
                          {String(row.position).padStart(2, '0')} · {String(row.category)}
                        </span>
                      )}
                      {!id && <h2>{row.name}</h2>}
                    </div>
                    {actions(row)}
                  </div>
                  {!catalogue && (manage || resource.images) && <Badge value={row.status} />}
                  {row.description ? <p className="info-text">{String(row.description)}</p> : null}
                  {catalogue ? (
                    <dl className="info-facts">
                      <div>
                        <dt>Sanktion</dt>
                        <dd>
                          {money(row.amount)}
                          {row.measure ? ` · ${String(row.measure)}` : ''}
                        </dd>
                      </div>
                      <div>
                        <dt>Kategorie</dt>
                        <dd>{String(row.category || 'Allgemein')}</dd>
                      </div>
                    </dl>
                  ) : (
                    <>
                      {section === 'concept' &&
                        typeof row.url === 'string' &&
                        /^https?:\/\//i.test(row.url) && (
                          <a
                            className="button primary"
                            href={row.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Konzept öffnen <ArrowUpRight size={17} />
                          </a>
                        )}
                      <dl className="info-facts">
                        {resource.fields
                          .filter(
                            (f) =>
                              ![
                                'name',
                                'description',
                                'url',
                                'notes',
                                'status',
                                'position',
                                'category',
                              ].includes(f.key) && row[f.key],
                          )
                          .map((f) => (
                            <div key={f.key}>
                              <dt>{f.label}</dt>
                              <dd>
                                {f.kind === 'date'
                                  ? dateOnly(String(row[f.key]))
                                  : String(row[f.key])}
                              </dd>
                            </div>
                          ))}
                      </dl>
                      {row.notes ? <p className="info-text muted">{String(row.notes)}</p> : null}
                      <p className="info-meta">
                        Erstellt von {String(row.authorName ?? 'Unbekannt')} · Zuletzt bearbeitet{' '}
                        {dateTime(row.updatedAt)}
                      </p>
                      {resource.images && (
                        <Attachments entityType={resource.key} entityId={row.id} manage={manage} />
                      )}
                    </>
                  )}
                </>
              )}
            </article>
          ))}
        </div>
      )}
      {!id && data && !loading && !error && (
        <Pagination
          page={page}
          pageSize={(data as PageData).pageSize}
          total={(data as PageData).total}
          onChange={setPage}
        />
      )}
      {editing && manage && (
        <RecordForm
          resource={resource}
          record={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={(row) => {
            setEditing(null);
            if (resource.images && !id) navigate(`/member-info/${section}/${row.id}`);
            else reload();
          }}
        />
      )}
      {removing && (
        <Confirm
          title="Eintrag archivieren?"
          text={`„${removing.name}“ wird aus dem Mitgliederbereich entfernt.`}
          busy={busy}
          onClose={() => setRemoving(null)}
          onConfirm={() => void remove()}
        />
      )}
    </>
  );
}

interface MemberRoute {
  id: string;
  name: string;
  location: string | null;
  owner: string | null;
  status: string;
  description: string | null;
  notes: string | null;
  updatedAt: string;
  images: Attachment[];
}
function MemberRoutes({ id }: { id?: string }) {
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useQuery<
    MemberRoute | { items: MemberRoute[]; total: number; pageSize: number }
  >(`/member-info/routes${id ? `/${id}` : `?page=${page}`}`);
  const list = data && 'items' in data ? data : undefined;
  const rows = list?.items ?? (data && 'id' in data ? [data] : []);
  return (
    <>
      <Link className="text-link" to={id ? '/member-info/routes' : '/member-info'}>
        ← {id ? 'Routen' : 'Mitgliederbereich'}
      </Link>
      <PageHeading
        title="Routen"
        eyebrow="MITGLIEDERBEREICH"
        description="Alle Routen, Standorte und Bilder · Nur lesen"
      />
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading ? (
        <Skeleton />
      ) : !rows.length ? (
        <Empty
          title="Noch keine Routen vorhanden"
          text="Neu angelegte Routen erscheinen automatisch hier."
        />
      ) : (
        <div className={id ? 'info-articles' : 'workspace-cards info-cards'}>
          {rows.map((route) => (
            <MemberRouteArticle key={route.id} route={route} detail={Boolean(id)} />
          ))}
        </div>
      )}
      {list && (
        <Pagination page={page} pageSize={list.pageSize} total={list.total} onChange={setPage} />
      )}
    </>
  );
}
function MemberRouteArticle({ route, detail }: { route: MemberRoute; detail: boolean }) {
  const [view, setView] = useState<number | null>(null);
  const imageUrl = (image: Attachment) =>
    `/api/member-info/routes/${route.id}/images/${image.id}/file`;
  const images = detail ? route.images : route.images.slice(0, 1);
  return (
    <article className="panel info-article">
      <Badge value={route.status} />
      <h2>
        {detail ? route.name : <Link to={`/member-info/routes/${route.id}`}>{route.name}</Link>}
      </h2>
      <dl className="info-facts">
        <div>
          <dt>Standort</dt>
          <dd>{route.location || 'Nicht angegeben'}</dd>
        </div>
        <div>
          <dt>Routenbesitzer</dt>
          <dd>{route.owner || 'Nicht angegeben'}</dd>
        </div>
      </dl>
      {route.description && <p className="info-text">{route.description}</p>}
      {detail && route.notes && (
        <>
          <h3>Notizen</h3>
          <p className="info-text">{route.notes}</p>
        </>
      )}
      <div className={detail ? 'attachment-grid' : ''}>
        {images.map((image, index) => (
          <button
            key={image.id}
            className="attachment-image"
            aria-label={`${image.originalName} vergrößern`}
            onClick={() => setView(index)}
          >
            <img
              className="info-cover"
              src={imageUrl(image)}
              alt={image.originalName}
              loading="lazy"
            />
          </button>
        ))}
      </div>
      {detail ? (
        <p className="info-meta">Zuletzt bearbeitet: {dateTime(route.updatedAt)}</p>
      ) : (
        <Link className="text-link" to={`/member-info/routes/${route.id}`}>
          Informationen & Bilder <ArrowUpRight size={17} />
        </Link>
      )}
      {view !== null && (
        <ImageViewer
          images={route.images}
          initial={view}
          imageUrl={imageUrl}
          onClose={() => setView(null)}
        />
      )}
    </article>
  );
}
