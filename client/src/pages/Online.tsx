import { useEffect, useState } from 'react';
import { useQuery } from '../hooks/useQuery';
import { patch } from '../services/api';
import { useToast } from '../context/Toast';
import { Empty, ErrorState, PageHeading, Skeleton, Modal, Pagination } from '../components/UI';

interface DutyMember {
  id: string; name: string; rank: number; rankName: string; self: boolean;
  isOnline: boolean; onlineSince: string | null; onlineLocation: string | null;
}
export function OnlinePage() {
  const { data, loading, error, reload } = useQuery<{ items: DutyMember[] }>('/member-info/online');
  const [search, setSearch] = useState('');
  const [location, setLocation] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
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
          <div className="workspace-cards">{visible.map((item) => <button type="button" className="panel duty-member duty-card" key={item.id} onClick={() => setSelected(item.id)}>
            <span className={`duty-dot ${online ? 'on' : ''}`} /><span className="avatar">{item.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span>
            <div><strong>{item.name}{item.self ? ' (du)' : ''}</strong><p className="muted">{item.rankName} · Rang {item.rank}</p>{online && item.onlineLocation && <p>{item.onlineLocation}</p>}{online && item.onlineSince && <small className="muted">Seit {berlinTime(item.onlineSince)} · Laufend: {duration((now - Date.parse(item.onlineSince)) / 1000)}</small>}</div>
          </button>)}</div>
          {!visible.length && <Empty title="Keine Mitglieder" text={search ? 'Keine passenden Namen oder Ränge.' : 'Hier ist gerade niemand eingetragen.'} />}
        </section>;
      })}
    </>}
    {selected && items.find((item) => item.id === selected) && <DutyDetail key={selected} member={items.find((item) => item.id === selected)!} now={now} onClose={() => setSelected(null)} />}
  </>;
}

const periods = [['today', 'Heute'], ['week', 'Diese Woche'], ['month', 'Dieser Monat'], ['total', 'Gesamt'], ['yesterday', 'Gestern'], ['seven', 'Letzte 7 Tage'], ['thirty', 'Letzte 30 Tage']];
const duration = (seconds: number) => { const minutes = Math.max(0, Math.floor(seconds / 60)); return `${Math.floor(minutes / 60)} Std. ${String(minutes % 60).padStart(2, '0')} Min.`; };
const berlinTime = (date: string) => new Date(date).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
interface DutyData {
  asOf: string;
  windows: { key: string; start: string; end: string; seconds: number; activeFrom: string | null }[];
  items: { id: string; startedAt: string; endedAt: string | null; durationSeconds: number | null; source: string }[];
  total: number; pageSize: number;
}
function DutyDetail({ member, now, onClose }: { member: DutyMember; now: number; onClose: () => void }) {
  const [period, setPeriod] = useState('today');
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useQuery<DutyData>(`/member-info/online/${member.id}/sessions?period=${period}&page=${page}`);
  useEffect(() => { reload(); const timer = window.setInterval(reload, 15000); return () => window.clearInterval(timer); }, [reload, member.isOnline]);
  const selectedWindow = data?.windows.find((item) => item.key === period);
  const seconds = (item: DutyData['windows'][number]) => item.seconds + (item.activeFrom && member.isOnline ? Math.max(0, (now - Date.parse(data!.asOf)) / 1000) : 0);
  return <Modal title={member.name} onClose={onClose} wide>
    <div className="duty-detail">
    <div className="duty-detail-meta"><span className="muted">{member.rankName}</span><span><span className={`duty-dot ${member.isOnline ? 'on' : ''}`} />{member.isOnline ? 'Online' : 'Offline'}{member.isOnline && member.onlineSince ? ` · Seit ${berlinTime(member.onlineSince)}` : ''}</span></div>
    {error ? <ErrorState message={error} retry={reload} /> : loading ? <Skeleton /> : data && <>
      <div className="duty-detail-stats">{periods.slice(0, 4).map(([key, label]) => {
        const value = duration(seconds(data.windows.find((item) => item.key === key)!));
        return <div className="duty-detail-stat" key={key}><span>{label}</span><strong title={value}>{value.replace(' Std. ', 'h ').replace(' Min.', 'm')}</strong></div>;
      })}</div>
      <section className="duty-detail-period">
      <h3>SPIELZEIT / DIENSTZEIT</h3>
      <div className="duty-detail-filters">
        <div className="duty-period-buttons">{periods.slice(0, 4).map(([key, label]) => <button type="button" key={key} aria-pressed={period === key} className={period === key ? 'active' : ''} onClick={() => { setPeriod(key); setPage(1); }}>{label}</button>)}</div>
        <select aria-label="Zeitraum auswählen" value={period} onChange={(event) => { setPeriod(event.target.value); setPage(1); }}>{periods.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      </div>
      <div className="duty-detail-total"><strong>{selectedWindow && duration(seconds(selectedWindow))}</strong><span className="muted">{periods.find(([key]) => key === period)?.[1]} im Dienst</span></div>
      </section>
      <section className="duty-detail-history">
      <h3>SESSIONS <span className="muted">· {periods.find(([key]) => key === period)?.[1]}</span></h3>
      {data.items.map((item) => {
        const end = Math.min(item.endedAt ? Date.parse(item.endedAt) : now, period === 'yesterday' ? Date.parse(selectedWindow!.end) : now);
        const start = Math.max(Date.parse(item.startedAt), Date.parse(selectedWindow!.start));
        return <div className="duty-session" key={item.id}><span>{berlinTime(item.startedAt)} – {item.endedAt ? berlinTime(item.endedAt) : 'Jetzt'}<small className="muted"> · {item.source}</small></span><strong>{duration((end - start) / 1000)}</strong></div>;
      })}
      {!data.items.length && <Empty title="Keine Sessions" text="Für diesen Zeitraum ist keine Dienstzeit gespeichert." />}
      <Pagination page={page} total={data.total} pageSize={data.pageSize} onChange={setPage} />
      </section>
    </>}
    </div>
  </Modal>;
}
