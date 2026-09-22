import { useRef, useState } from 'react';
import { FileText, Upload, Trash2, Expand } from 'lucide-react';
import type { Attachment } from '../../../shared/resources';
import { useQuery } from '../hooks/useQuery';
import { useToast } from '../context/Toast';
import { api } from '../services/api';
import { Confirm, Empty, ErrorState, Skeleton, Spinner } from './UI';
import { ImageViewer } from './ImageViewer';
export function Attachments({
  entityType,
  entityId,
  manage,
}: {
  entityType: string;
  entityId: string;
  manage: boolean;
}) {
  const { data, loading, error, reload } = useQuery<Attachment[]>(
    `/attachments?entityType=${entityType}&entityId=${entityId}`,
  );
  const input = useRef<HTMLInputElement>(null);
  const notify = useToast();
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState<Attachment | null>(null);
  const [view, setView] = useState<number | null>(null);
  const images = data?.filter((a) => a.mimeType.startsWith('image/')) ?? [];
  async function upload(files: FileList | null) {
    if (!files || busy) return;
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        if (file.size > 10 * 1024 * 1024) throw new Error('Höchstens 10 MB pro Datei.');
        const body = new FormData();
        body.append('file', file);
        await api(`/attachments/${entityType}/${entityId}`, { method: 'POST', body });
      }
      notify('Dateien wurden hinzugefügt.');
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
      reload();
    }
  }
  async function deleteFile() {
    if (!remove || busy) return;
    setBusy(true);
    try {
      await api(`/attachments/${remove.id}`, { method: 'DELETE' });
      setRemove(null);
      notify('Datei wurde entfernt.');
      reload();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">DIE AKTE VERVOLLSTÄNDIGEN</span>
          <h2>Bilder & Dokumente</h2>
        </div>
        {manage && (
          <>
            <input
              ref={input}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,application/pdf"
              hidden
              onChange={(e) => void upload(e.target.files)}
            />
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              {busy ? <Spinner /> : <Upload size={16} />}Hochladen
            </button>
          </>
        )}
      </div>
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading ? (
        <Skeleton />
      ) : !data?.length ? (
        <Empty
          title="Noch keine Dateien hinterlegt"
          text="Bilder und Dokumente ergänzen diese Akte. JPEG, PNG, WEBP oder PDF · bis 10 MB."
        />
      ) : (
        <div className="attachment-grid">
          {data.map((item) => (
            <div className="attachment" key={item.id}>
              {item.mimeType.startsWith('image/') ? (
                <button
                  className="attachment-image"
                  onClick={() => setView(images.findIndex((i) => i.id === item.id))}
                  aria-label={`${item.originalName} vergrößern`}
                >
                  <img
                    src={`/api/attachments/${item.id}/file`}
                    alt={item.originalName}
                    loading="lazy"
                  />
                  <span>
                    <Expand size={18} />
                  </span>
                </button>
              ) : (
                <a
                  className="attachment-document"
                  href={`/api/attachments/${item.id}/file`}
                  download
                >
                  <FileText size={38} />
                  <span>Dokument herunterladen</span>
                </a>
              )}
              <div className="attachment-caption">
                <span title={item.originalName}>{item.originalName}</span>
                {manage && (
                  <button
                    className="icon-button"
                    aria-label={`${item.originalName} entfernen`}
                    onClick={() => setRemove(item)}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {view !== null && (
        <ImageViewer images={images} initial={view} onClose={() => setView(null)} />
      )}{' '}
      {remove && (
        <Confirm
          title="Datei entfernen?"
          text={`„${remove.originalName}“ wird aus dieser Akte entfernt.`}
          busy={busy}
          onConfirm={() => void deleteFile()}
          onClose={() => setRemove(null)}
        />
      )}
    </section>
  );
}
