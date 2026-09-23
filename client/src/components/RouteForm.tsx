import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ZodError } from 'zod';
import { X } from 'lucide-react';
import { resourceMap, type RecordData } from '../../../shared/resources';
import { resourceSchema } from '../../../shared/validation';
import { api, patch, post } from '../services/api';
import { Modal, Spinner } from './UI';
import { Attachments } from './Attachments';
import { useToast } from '../context/Toast';

interface PendingImage {
  key: string;
  file: File;
  url: string;
}
export function RouteForm({
  record,
  onClose,
  onSaved,
}: {
  record?: RecordData;
  onClose: () => void;
  onSaved: (record: RecordData) => void;
}) {
  const prefix = useId();
  const notify = useToast();
  const [name, setName] = useState(record?.name ?? '');
  const [location, setLocation] = useState(String(record?.location ?? ''));
  const [notes, setNotes] = useState(String(record?.notes ?? ''));
  const [description, setDescription] = useState(String(record?.description ?? ''));
  const [status, setStatus] = useState(record?.status ?? 'AKTIV');
  const [memberPublication, setMemberPublication] = useState(String(record?.memberPublication ?? 'INTERN'));
  const [memberTitle, setMemberTitle] = useState(String(record?.memberTitle ?? ''));
  const [memberDescription, setMemberDescription] = useState(String(record?.memberDescription ?? ''));
  const [pending, setPending] = useState<PendingImage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Keep a partially saved route so a failed upload can be retried without duplicates.
  const saved = useRef<RecordData | undefined>(record);
  const uploaded = useRef(new Set<string>());
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const activeUrls = urls.current;
    return () => {
      for (const url of activeUrls) URL.revokeObjectURL(url);
    };
  }, []);

  function choose(files: FileList | null) {
    if (!files) return;
    const selected = Array.from(files);
    if (
      selected.some(
        (file) =>
          !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
          file.size > 10 * 1024 * 1024,
      )
    ) {
      setError('Bitte JPEG-, PNG- oder WEBP-Bilder mit höchstens 10 MB pro Bild auswählen.');
      return;
    }
    setError('');
    const added = selected.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { key: crypto.randomUUID(), file, url };
    });
    setPending((previous) => [...previous, ...added]);
  }
  function remove(image: PendingImage) {
    URL.revokeObjectURL(image.url);
    urls.current.delete(image.url);
    setPending((previous) => previous.filter((item) => item.key !== image.key));
  }
  function close() {
    if (busy) return;
    if (saved.current && !record) onSaved(saved.current);
    else onClose();
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const input = resourceSchema(resourceMap.routes).parse({
        name,
        location,
        notes,
        description,
        status,
        memberPublication, memberTitle, memberDescription,
      });
      const route = saved.current
        ? await patch<RecordData>(`/routes/${saved.current.id}`, input)
        : await post<RecordData>('/routes', input);
      saved.current = route;
      for (const image of pending) {
        if (uploaded.current.has(image.key)) continue;
        const body = new FormData();
        body.append('file', image.file);
        await api(`/attachments/routes/${route.id}`, { method: 'POST', body });
        uploaded.current.add(image.key);
        setPending((previous) => previous.filter((item) => item.key !== image.key));
      }
      const refreshed = await api<RecordData>(`/routes/${route.id}`);
      notify('Route wurde gespeichert.');
      onSaved(refreshed);
    } catch (e) {
      const message = e instanceof ZodError ? e.issues[0].message : (e as Error).message;
      setError(
        saved.current
          ? `Die Route ist gespeichert. ${message} Noch nicht übertragene Bilder bleiben ausgewählt; du kannst erneut speichern.`
          : message,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={record ? 'Route bearbeiten' : 'Neue Route'} onClose={close} wide>
      <form className="route-form" onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="form-grid">
            <label htmlFor={`${prefix}-name`}>
              Routenname{' '}
              <span className="required" aria-hidden="true">
                *
              </span>
              <input
                id={`${prefix}-name`}
                aria-label="Routenname"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="z. B. Meth Route"
                maxLength={200}
                required
                autoFocus
              />
            </label>
            <label htmlFor={`${prefix}-location`}>
              Standort
              <input
                id={`${prefix}-location`}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="z. B. Sandy Shores"
                maxLength={200}
              />
            </label>
            <div className="full">
              <label htmlFor={`${prefix}-images`}>Routenbilder</label>
              <input
                id={`${prefix}-images`}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => {
                  choose(e.target.files);
                  e.target.value = '';
                }}
              />
              <p className="form-hint">
                Mehrere Bilder möglich. JPEG, PNG oder WEBP · bis 10 MB pro Bild.
              </p>
              {pending.length > 0 && (
                <div className="route-image-selection">
                  {pending.map((image) => (
                    <div key={image.key}>
                      <img src={image.url} alt={image.file.name} />
                      <span>{image.file.name}</span>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`${image.file.name} aus Auswahl entfernen`}
                        onClick={() => remove(image)}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <label className="full" htmlFor={`${prefix}-notes`}>
              Notiz
              <textarea
                id={`${prefix}-notes`}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Kurzer Hinweis …"
                rows={3}
                maxLength={20000}
              />
            </label>
          </div>
          <details className="route-extra">
            <summary>Freigabe für Mitglieder</summary>
            <p className="form-hint">Mitglieder sehen ausschließlich den hier eingetragenen Titel und Informationstext. Interne Angaben und Bilder bleiben geschützt.</p>
            <div className="form-grid">
              <label>Mitgliederansicht<select value={memberPublication} onChange={(e) => setMemberPublication(e.target.value)}><option value="INTERN">Nicht freigegeben</option><option value="FREIGEGEBEN">Für Mitglieder freigegeben</option></select></label>
              <label>Titel für Mitglieder<input value={memberTitle} onChange={(e) => setMemberTitle(e.target.value)} maxLength={200} required={memberPublication === 'FREIGEGEBEN'} /></label>
              <label className="full">Informationen für Mitglieder<textarea value={memberDescription} onChange={(e) => setMemberDescription(e.target.value)} maxLength={20000} rows={3} /></label>
            </div>
          </details>
          <details className="route-extra">
            <summary>Weitere Angaben</summary>
            <div className="form-grid">
              <label htmlFor={`${prefix}-status`}>
                Status
                <select
                  id={`${prefix}-status`}
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {resourceMap.routes.fields
                    .find((f) => f.key === 'status')!
                    .options!.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                </select>
              </label>
              <label className="full" htmlFor={`${prefix}-description`}>
                Beschreibung
                <textarea
                  id={`${prefix}-description`}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  maxLength={20000}
                />
              </label>
            </div>
          </details>
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={close}>
            Abbrechen
          </button>
          <button className="button primary" disabled={busy}>
            {busy && <Spinner />}Speichern
          </button>
        </div>
      </form>
      {record && <Attachments entityType="routes" entityId={record.id} manage={!busy} />}
    </Modal>
  );
}
