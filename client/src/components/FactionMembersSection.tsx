import { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import type { RecordData, PageData } from '../../../shared/resources';
import { useQuery } from '../hooks/useQuery';
import { useToast } from '../context/Toast';
import { api, post, patch } from '../services/api';
import { Confirm, Empty, ErrorState, Modal, Pagination, Skeleton, Spinner } from './UI';

export function FactionMembersSection({
  factionId,
  manage,
}: {
  factionId: string;
  manage: boolean;
}) {
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [editMember, setEditMember] = useState<RecordData | null>(null);
  const [deleteMember, setDeleteMember] = useState<RecordData | null>(null);
  const [busy, setBusy] = useState(false);
  const notify = useToast();

  const { data, loading, error, reload } = useQuery<PageData>(
    `/faction-members?factionId=${factionId}&page=${page}`,
  );

  async function handleDelete() {
    if (!deleteMember || busy) return;
    setBusy(true);
    try {
      await api(`/faction-members/${deleteMember.id}`, { method: 'DELETE' });
      notify('Mitglied wurde entfernt.');
      setDeleteMember(null);
      reload();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel faction-members-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">MITGLIEDER DIESER FRAKTION</span>
          <h2>Bekannte Mitglieder</h2>
        </div>
        {manage && (
          <button className="button secondary" onClick={() => setCreateOpen(true)}>
            <Plus size={15} />
            Mitglied hinzufügen
          </button>
        )}
      </div>

      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading ? (
        <Skeleton />
      ) : !data?.items.length ? (
        <Empty
          title="Noch keine Mitglieder eingetragen"
          text="Verwalte hier bekannte Personen und Kontakte dieser Fraktion."
        />
      ) : (
        <div className="table-wrapper">
          <table className="record-table">
            <thead>
              <tr>
                <th>Vorname</th>
                <th>Nachname</th>
                <th>Telefonnummer</th>
                <th>Rang</th>
                <th>Notiz</th>
                {manage && <th className="actions-header">Aktionen</th>}
              </tr>
            </thead>
            <tbody>
              {data.items.map((m) => {
                const phoneText = m.phone ? String(m.phone) : 'Nicht bekannt';
                const rankText = m.rank ? String(m.rank) : 'Nicht bekannt';
                return (
                  <tr key={m.id}>
                    <td className="bold">{String(m.firstName || '—')}</td>
                    <td className="bold">{String(m.lastName || '—')}</td>
                    <td>
                      <span className={!m.phone ? 'muted italic' : ''}>{phoneText}</span>
                    </td>
                    <td>
                      <span className={!m.rank ? 'muted italic' : ''}>{rankText}</span>
                    </td>
                    <td>{m.notes ? String(m.notes) : '—'}</td>
                    {manage && (
                      <td className="actions-cell">
                        <div className="button-row">
                          <button
                            className="icon-button"
                            aria-label={`${m.firstName} ${m.lastName} bearbeiten`}
                            onClick={() => setEditMember(m)}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={`${m.firstName} ${m.lastName} entfernen`}
                            onClick={() => setDeleteMember(m)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={page} pageSize={20} total={data?.total ?? 0} onChange={setPage} />

      {(createOpen || editMember) && (
        <MemberModal
          factionId={factionId}
          member={editMember}
          onClose={() => {
            setCreateOpen(false);
            setEditMember(null);
          }}
          onSaved={() => {
            setCreateOpen(false);
            setEditMember(null);
            reload();
          }}
        />
      )}

      {deleteMember && (
        <Confirm
          title="Mitglied entfernen?"
          text={`„${deleteMember.firstName} ${deleteMember.lastName}“ wird aus dieser Fraktion entfernt.`}
          busy={busy}
          onConfirm={() => void handleDelete()}
          onClose={() => setDeleteMember(null)}
        />
      )}
    </section>
  );
}

function MemberModal({
  factionId,
  member,
  onClose,
  onSaved,
}: {
  factionId: string;
  member: RecordData | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [firstName, setFirstName] = useState(String(member?.firstName ?? ''));
  const [lastName, setLastName] = useState(String(member?.lastName ?? ''));
  const [phone, setPhone] = useState(String(member?.phone ?? ''));
  const [rank, setRank] = useState(String(member?.rank ?? ''));
  const [notes, setNotes] = useState(String(member?.notes ?? ''));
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
        firstName,
        lastName,
        phone: phone.trim() || undefined,
        rank: rank.trim() || undefined,
        notes: notes.trim() || undefined,
      };

      if (member) {
        await patch(`/faction-members/${member.id}`, payload);
        notify('Mitglied aktualisiert.');
      } else {
        await post('/faction-members', payload);
        notify('Mitglied hinzugefügt.');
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
      title={member ? 'Mitglied bearbeiten' : 'Mitglied hinzufügen'}
      onClose={() => !busy && onClose()}
    >
      <form onSubmit={submit}>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="member-firstname">
              Vorname <span className="required">*</span>
            </label>
            <input
              id="member-firstname"
              type="text"
              required
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Vorname eingeben"
            />
          </div>

          <div className="form-field">
            <label htmlFor="member-lastname">
              Nachname <span className="required">*</span>
            </label>
            <input
              id="member-lastname"
              type="text"
              required
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Nachname eingeben"
            />
          </div>

          <div className="form-field">
            <label htmlFor="member-phone">Telefonnummer (optional)</label>
            <input
              id="member-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="z. B. 555-0192"
            />
          </div>

          <div className="form-field">
            <label htmlFor="member-rank">Rang (optional)</label>
            <input
              id="member-rank"
              type="text"
              value={rank}
              onChange={(e) => setRank(e.target.value)}
              placeholder="z. B. Leader, Og, Mitglied"
            />
          </div>

          <div className="form-field full">
            <label htmlFor="member-notes">Notiz (optional)</label>
            <textarea
              id="member-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Zusätzliche Anmerkungen..."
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
