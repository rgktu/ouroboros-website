import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Route } from 'lucide-react';
import type { Attachment, RecordData } from '../../../shared/resources';
import { useAuth } from '../context/Auth';
import { useToast } from '../context/Toast';
import { api } from '../services/api';
import { Confirm } from './UI';
import { RouteForm } from './RouteForm';
import { ImageViewer } from './ImageViewer';

export function RouteCards({ rows, onChanged }: { rows: RecordData[]; onChanged?: () => void }) {
  const { can } = useAuth();
  const notify = useToast();
  const [edit, setEdit] = useState<RecordData | null>(null);
  const [remove, setRemove] = useState<RecordData | null>(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [images, setImages] = useState<Attachment[] | null>(null);
  const [changed, setChanged] = useState<Record<string, RecordData>>({});
  const [deleted, setDeleted] = useState<string[]>([]);
  async function view(row: RecordData) {
    if (opening) return;
    setOpening(row.id);
    try {
      const attachments = await api<Attachment[]>(
        `/attachments?entityType=routes&entityId=${row.id}`,
      );
      const pictures = attachments.filter((item) => item.mimeType.startsWith('image/'));
      if (pictures.length) setImages(pictures);
      else {
        notify('Für diese Route sind keine Bilder mehr hinterlegt.');
        onChanged?.();
      }
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setOpening(null);
    }
  }
  async function archive() {
    if (!remove || busy) return;
    setBusy(true);
    try {
      await api(`/routes/${remove.id}`, { method: 'DELETE' });
      setDeleted((previous) => [...previous, remove.id]);
      setRemove(null);
      onChanged?.();
      notify('Route wurde aus der Übersicht entfernt.');
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="route-cards">
        {rows
          .filter((row) => !deleted.includes(row.id))
          .map((original) => {
            const row = changed[original.id] ?? original;
            return (
              <article className="route-card" key={row.id}>
                {row._cover ? (
                  <button
                    type="button"
                    className="route-card-image"
                    aria-label={`${row.name}: Bilder öffnen`}
                    disabled={opening !== null}
                    onClick={() => void view(row)}
                  >
                    <img
                      src={`/api/attachments/${String(row._cover)}/file`}
                      alt={row.name}
                      loading="lazy"
                    />
                  </button>
                ) : (
                  <Link
                    className="route-card-image route-card-empty"
                    to={`/routes/${row.id}`}
                    aria-label={`${row.name}: Akte öffnen`}
                  >
                    <Route size={38} strokeWidth={1} />
                    <span>Keine Bilder hinterlegt</span>
                  </Link>
                )}
                <div className="route-card-body">
                  <div className="route-card-title">
                    <h3>
                      <Link to={`/routes/${row.id}`}>{row.name}</Link>
                    </h3>
                    <span className="route-tag">
                      {row.status === 'AKTIV' ? 'Route' : row.status}
                    </span>
                  </div>
                  <p>
                    <MapPin size={13} />
                    {String(row.location || 'Standort nicht hinterlegt')}
                  </p>
                  {can('routes.manage') && (
                    <></>
                  )}
                  <p>Routenbesitzer: {String(row.owner || 'Nicht angegeben')}</p>
                  {can('routes.manage') && (
                    <div className="route-card-actions">
                      <button className="button secondary" onClick={() => setEdit(row)}>
                        Bearbeiten
                      </button>
                      <button className="button danger" onClick={() => setRemove(row)}>
                        Löschen
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
      </div>
      {edit && (
        <RouteForm
          record={edit}
          onClose={() => {
            setEdit(null);
            onChanged?.();
          }}
          onSaved={(row) => {
            setChanged((previous) => ({ ...previous, [row.id]: row }));
            setEdit(null);
            onChanged?.();
          }}
        />
      )}
      {remove && (
        <Confirm
          title="Route löschen?"
          text={`„${remove.name}“ wird aus der Übersicht entfernt und archiviert. Verknüpfungen und Verlauf bleiben erhalten.`}
          busy={busy}
          onClose={() => setRemove(null)}
          onConfirm={() => void archive()}
        />
      )}
      {images && <ImageViewer images={images} initial={0} onClose={() => setImages(null)} />}
    </>
  );
}
