import { useEffect, useState } from 'react';
import { useQuery } from '../hooks/useQuery';
import { patch } from '../services/api';
import { useToast } from '../context/Toast';
import { Empty, ErrorState, PageHeading, Skeleton } from '../components/UI';

interface DutyMember {
  id: string; name: string; rank: number; rankName: string; self: boolean;
  isOnline: boolean; onlineSince: string | null; onlineLocation: string | null;
}
export function OnlinePage() {
  const { data, loading, error, reload } = useQuery<{ items: DutyMember[] }>('/member-info/online');
  const [search, setSearch] = useState('');
  const [location, setLocation] = useState('');
  const [busy, setBusy] = useState(false);
  const notify = useToast();
  const self = data?.items.find((item) => item.self);
  useEffect(() => { setLocation(self?.onlineLocation ?? ''); }, [self?.onlineLocation]);
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) reload(); }, 15000);
    return () => window.clearInterval(timer);
  }, [reload]);
  async function save(isOnline: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      await patch('/member-info/online', { isOnline, onlineLocation: location });
      reload();
      notify(isOnline ? 'Dein Dienststatus wurde gespeichert.' : 'Du bist jetzt offline.');
    } catch (e) { notify((e as Error).message, true); }
    finally { setBusy(false); }
  }
  const items = data?.items ?? [];
  const matches = (item: DutyMember) => `${item.name} ${item.rankName} ${item.rank}`.toLocaleLowerCase('de').includes(search.trim().toLocaleLowerCase('de'));
  return <>
    <PageHeading eyebrow="DIENST" title="Online" description="Trag dich ein, wenn du im Dienst bist – alle sehen live, wer gerade da ist." />
    {error ? <ErrorState message={error} retry={reload} /> : loading ? <Skeleton /> : <>
      <section className="panel duty-status">
        <div><span className="eyebrow">DEIN STATUS</span><h2><span className={`duty-dot ${self?.isOnline ? 'on' : ''}`} />{self?.isOnline ? 'Online' : 'Offline'}</h2></div>
        {self ? <form onSubmit={(event) => { event.preventDefault(); void save(true); }}>
          <input aria-label="Wo bist du? (optional)" placeholder="Wo bist du? (optional)" maxLength={120} value={location} onChange={(event) => setLocation(event.target.value)} />
          {self.isOnline && <button className="button secondary" disabled={busy}>Standort speichern</button>}
          <button type="button" className="button primary" disabled={busy} onClick={() => void save(!self.isOnline)}>{busy ? 'Speichern …' : self.isOnline ? 'Offline gehen' : 'Online gehen'}</button>
        </form> : <p className="muted">Kein aktives Mitglied mit deinem Konto verknüpft.</p>}
      </section>
      <div className="list-toolbar"><h2>Mitglieder im Dienst</h2><input aria-label="Name oder Rang suchen" placeholder="Name suchen ..." value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      {[true, false].map((online) => {
        const group = items.filter((item) => item.isOnline === online);
        const visible = group.filter(matches);
        return <section className="duty-group" key={String(online)}>
          <h2><span className={`duty-dot ${online ? 'on' : ''}`} />{online ? 'Online' : 'Offline'} · {group.length}</h2>
          <div className="workspace-cards">{visible.map((item) => <article className="panel duty-member" key={item.id}>
            <span className={`duty-dot ${online ? 'on' : ''}`} /><span className="avatar">{item.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span>
            <div><strong>{item.name}{item.self ? ' (du)' : ''}</strong><p className="muted">{item.rankName} · Rang {item.rank}</p>{online && item.onlineLocation && <p>{item.onlineLocation}</p>}{online && item.onlineSince && <small className="muted">Seit {new Date(item.onlineSince).toLocaleString('de-DE')}</small>}</div>
          </article>)}</div>
          {!visible.length && <Empty title="Keine Mitglieder" text={search ? 'Keine passenden Namen oder Ränge.' : 'Hier ist gerade niemand eingetragen.'} />}
        </section>;
      })}
    </>}
  </>;
}
