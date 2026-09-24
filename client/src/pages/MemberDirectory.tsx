import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, RefreshCw, Search } from 'lucide-react';
import { useDebounce, useQuery } from '../hooks/useQuery';
import { post, queryString } from '../services/api';
import { useToast } from '../context/Toast';
import { useMessenger } from '../context/Messenger';
import { useAuth } from '../context/Auth';
import type { ChatSummary } from '../../../shared/messenger';
import {
  Badge,
  Empty,
  ErrorState,
  PageHeading,
  Pagination,
  Skeleton,
  dateOnly,
} from '../components/UI';
interface DirectoryMember {
  id: string;
  name: string;
  rank: number;
  rankName: string;
  status: string;
  joinedAt: string | null;
  canMessage: boolean;
  accessLabel: string;
}
export function MemberDirectory() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const search = useDebounce(q);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const navigate = useNavigate();
  const notify = useToast();
  const messenger = useMessenger();
  const { data, loading, error, reload } = useQuery<{ items: DirectoryMember[]; total: number }>(
    can('info-members.view') ? `/member-info/members?${queryString({ page, q: search })}` : null,
  );
  async function message(id: string) {
    if (busy) return;
    setBusy(id);
    try {
      const chat = await post<{ id: string; channel: ChatSummary }>('/chats/direct', { memberId: id });
      messenger.rememberChannel(chat.channel);
      navigate(`/messages/${chat.id}`);
      void messenger.refresh().then(() => messenger.rememberChannel(chat.channel)).catch(() => {});
    } catch (e) {
      notify((e as Error).message, true);
      reload();
    } finally {
      setBusy(null);
    }
  }
  if (!can('info-members.view')) return <ErrorState message="Keine Berechtigung für diesen Bereich." />;
  return (
    <>
      <PageHeading
        title="Mitglieder"
        eyebrow="MITGLIEDERBEREICH"
        description="Das gemeinsame Mitgliederverzeichnis. Private Nachrichten sind mit verknüpftem, aktivem Benutzerkonto für alle Ränge verfügbar."
      />
      <section className="list-section">
        <div className="list-toolbar">
          <div className="search-input">
            <Search size={17} />
            <input
              aria-label="Mitglieder durchsuchen"
              placeholder="IC-Name suchen …"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <button className="button secondary" disabled={loading || busy !== null} onClick={reload}>
            <RefreshCw size={16} />
            Liste aktualisieren
          </button>
        </div>
        {error ? (
          <ErrorState message={error} retry={reload} />
        ) : loading ? (
          <Skeleton />
        ) : !data?.items.length ? (
          <Empty
            title="Noch keine Mitglieder"
            text="Hier erscheinen die eingetragenen Mitglieder."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>IC-Name</th>
                  <th>Rang</th>
                  <th>Status</th>
                  <th>Eintritt</th>
                  <th>Nachricht</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <strong>{member.name}</strong>
                    </td>
                    <td>
                      {member.rank} · {member.rankName}
                    </td>
                    <td>
                      <Badge value={member.status} />
                    </td>
                    <td>{member.joinedAt ? dateOnly(member.joinedAt) : '—'}</td>
                    <td>
                      {member.canMessage ? (
                        <button
                          className="button secondary"
                          disabled={busy !== null}
                          onClick={() => void message(member.id)}
                        >
                          <MessageSquare size={16} />
                          {busy === member.id ? 'Wird geöffnet …' : 'Nachricht senden'}
                        </button>
                      ) : (
                        <span className="muted">{member.accessLabel}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pageSize={20} total={data?.total ?? 0} onChange={setPage} />
      </section>
    </>
  );
}
