import { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import type { RecordData, PageData } from '../../../shared/resources';
import { useQuery } from '../hooks/useQuery';
import { useToast } from '../context/Toast';
import { api, post, patch } from '../services/api';
import { Confirm, Empty, ErrorState, Modal, Pagination, Skeleton, Spinner } from './UI';
import { Attachments } from './Attachments';

export function FactionClothingSection({
  factionId,
  manage,
}: {
  factionId: string;
  manage: boolean;
}) {
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [editClothing, setEditClothing] = useState<RecordData | null>(null);
  const [deleteClothing, setDeleteClothing] = useState<RecordData | null>(null);
  const [busy, setBusy] = useState(false);
  const notify = useToast();

  const { data, loading, error, reload } = useQuery<PageData>(
    `/faction-clothing?factionId=${factionId}&page=${page}`,
  );

  async function handleDelete() {
    if (!deleteClothing || busy) return;
    setBusy(true);
    try {
      await api(`/faction-clothing/${deleteClothing.id}`, { method: 'DELETE' });
      notify('Kleidung wurde gelöscht.');
      setDeleteClothing(null);
      reload();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel faction-clothing-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">KLEIDUNG & OUTFITS</span>
          <h2>Kleidungsordnung & Outfits</h2>
        </div>
        {manage && (
          <button className="button secondary" onClick={() => setCreateOpen(true)}>
            <Plus size={15} />
            Kleidung hinzufügen
          </button>
        )}
      </div>

      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading ? (
        <Skeleton />
      ) : !data?.items.length ? (
        <Empty
          title="Noch keine Kleidung hinterlegt"
          text="Erfasse hier Standardkleidung, Führungsoutfits, Westen oder Alltagskleidung."
        />
      ) : (
        <div className="clothing-grid">
          {data.items.map((item) => (
            <div key={item.id} className="clothing-card panel">
              <div className="clothing-card-header">
                <h3>{item.name}</h3>
                {manage && (
                  <div className="button-row">
                    <button
                      className="icon-button"
                      aria-label={`${item.name} bearbeiten`}
                      onClick={() => setEditClothing(item)}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label={`${item.name} löschen`}
                      onClick={() => setDeleteClothing(item)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </div>
              {item.description ? <p className="clothing-description">{String(item.description)}</p> : null}
              {item.notes ? <p className="muted clothing-notes">{String(item.notes)}</p> : null}

              <div className="clothing-attachments">
                <Attachments entityType="faction-clothing" entityId={item.id} manage={manage} />
              </div>
            </div>
          ))}
        </div>
      )}

      <Pagination page={page} pageSize={20} total={data?.total ?? 0} onChange={setPage} />

      {(createOpen || editClothing) && (
        <ClothingModal
          factionId={factionId}
          clothing={editClothing}
          onClose={() => {
            setCreateOpen(false);
            setEditClothing(null);
          }}
          onSaved={() => {
            setCreateOpen(false);
            setEditClothing(null);
            reload();
          }}
        />
      )}

      {deleteClothing && (
        <Confirm
          title="Kleidung löschen?"
          text={`„${deleteClothing.name}“ wird aus dieser Fraktion gelöscht.`}
          busy={busy}
          onConfirm={() => void handleDelete()}
          onClose={() => setDeleteClothing(null)}
        />
      )}
    </section>
  );
}

function ClothingModal({
  factionId,
  clothing,
  onClose,
  onSaved,
}: {
  factionId: string;
  clothing: RecordData | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(String(clothing?.name ?? ''));
  const [description, setDescription] = useState(String(clothing?.description ?? ''));
  const [notes, setNotes] = useState(String(clothing?.notes ?? ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const notify = useToast();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');

    try {
      const payload = {
        factionId,
        name,
        description: description.trim() || undefined,
        notes: notes.trim() || undefined,
      };

      if (clothing) {
        await patch(`/faction-clothing/${clothing.id}`, payload);
        notify('Kleidung aktualisiert.');
      } else {
        await post('/faction-clothing', payload);
        notify('Kleidung hinzugefügt.');
      }
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={clothing ? 'Kleidung bearbeiten' : 'Kleidung hinzufügen'}
      onClose={() => !busy && onClose()}
    >
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="form-field full">
            <label htmlFor="clothing-name">
              Bezeichnung <span className="required">*</span>
            </label>
            <input
              id="clothing-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z. B. Standardkleidung, Weste, Führungsoutfit"
            />
          </div>

          <div className="form-field full">
            <label htmlFor="clothing-description">Beschreibung / Notiz (optional)</label>
            <textarea
              id="clothing-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Details zur Kleidung..."
            />
          </div>

          <div className="form-field full">
            <label htmlFor="clothing-notes">Weitere Notizen (optional)</label>
            <input
              id="clothing-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Interne Vermerke..."
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            Abbrechen
          </button>
          <button className="button primary" disabled={busy}>
            {busy && <Spinner />}
            Speichern
          </button>
        </div>
      </form>
    </Modal>
  );
}
