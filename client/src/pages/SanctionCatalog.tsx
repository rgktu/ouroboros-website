import { useState } from 'react';
import { Link } from 'react-router-dom';
import { resourceMap, type RecordData, type Resource } from '../../../shared/resources';
import { useAuth } from '../context/Auth';
import { useToast } from '../context/Toast';
import { useQuery } from '../hooks/useQuery';
import { api, post } from '../services/api';
import { RecordForm } from '../components/RecordForm';
import { Confirm, Empty, ErrorState, PageHeading, Skeleton, money } from '../components/UI';

const bloodout = (item: RecordData) => /bloodout/i.test(String(item.category ?? '') + ' ' + String(item.measure ?? ''));
function consequence(item: RecordData) {
  const extra = String(item.measure ?? '').trim();
  if (!Number(item.amount) && extra) return extra;
  return `${money(item.amount)}${extra && extra !== '$' ? ` ${extra}` : ''}`;
}
export function SanctionCatalog({ administration = false }: { administration?: boolean }) {
  const { can } = useAuth();
  const allowed = can(administration ? 'sanction-catalog.view' : 'info-sanctions.view');
  const manage = administration && can('sanction-catalog.manage');
  const { data, error, loading, reload } = useQuery<{ items: RecordData[] }>(allowed ? administration ? '/sanction-catalog/catalog' : '/member-info/sanctions/catalog' : null);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<RecordData | 'new' | null>(null);
  const [removing, setRemoving] = useState<RecordData | null>(null);
  const [busy, setBusy] = useState(false);
  const notify = useToast();
  if (!allowed) return <ErrorState message="Keine Berechtigung für diesen Bereich." />;
  const rows = data?.items ?? [];
  const visible = rows.filter((item) => (filter === 'all' || bloodout(item) === (filter === 'bloodout')) && `${item.name} ${item.category ?? ''} ${item.amount} ${consequence(item)}`.toLocaleLowerCase('de').includes(search.toLocaleLowerCase('de')));
  async function action(item: RecordData, direction?: 'up' | 'down') {
    if (busy) return;
    setBusy(true);
    try {
      if (direction) await post(`/sanction-catalog/${item.id}/move`, { direction });
      else await api(`/sanction-catalog/${item.id}`, { method: 'DELETE' });
      setRemoving(null); reload(); notify(direction ? 'Reihenfolge gespeichert.' : 'Eintrag gelöscht.');
    } catch (e) { notify((e as Error).message, true); }
    finally { setBusy(false); }
  }
  const oldCategory = editing && editing !== 'new' ? String(editing.category ?? '') : '';
  const formResource: Resource = { ...resourceMap['sanction-catalog'], fields: resourceMap['sanction-catalog'].fields.map((field) => field.key === 'category' ? { ...field, kind: 'select', options: [...new Set(['Sanktion', 'Bloodout', ...(oldCategory ? [oldCategory] : [])])], default: 'Sanktion' } : field) };
  const card = (item: RecordData) => <article className="catalog-rule" key={item.id}>
    <div><strong>{item.name}</strong>{item.description ? <p className="muted">{String(item.description)}</p> : null}{administration && <small className="muted">{String(item.category || 'Sanktion')} · {item.status}</small>}</div>
    <strong className="catalog-price">{consequence(item)}</strong>
    {manage && <div className="catalog-actions">
      <button className="icon-button" aria-label={`${item.name} nach oben`} disabled={busy || rows[0]?.id === item.id} onClick={() => void action(item, 'up')}>↑</button>
      <button className="icon-button" aria-label={`${item.name} nach unten`} disabled={busy || rows.at(-1)?.id === item.id} onClick={() => void action(item, 'down')}>↓</button>
      <button className="button secondary" disabled={busy} onClick={() => setEditing(item)}>Bearbeiten</button>
      <button className="button danger" disabled={busy} onClick={() => setRemoving(item)}>Löschen</button>
    </div>}
  </article>;
  return <>
    <PageHeading title={administration ? 'Sanktionsliste verwalten' : 'SANKTIONEN'} eyebrow={administration ? 'VERWALTUNG' : 'MITGLIEDERBEREICH'} description="REGELVERSTÖSSE UND BLOODOUT" action={manage ? <button className="button primary" onClick={() => setEditing('new')}>+ Neuer Eintrag</button> : !administration && can('sanction-catalog.manage') ? <Link className="button secondary" to="/sanction-catalog">Sanktionsliste verwalten</Link> : undefined} />
    <section className="catalog-board">
      {administration && <div className="list-toolbar"><div className="tabs">{[['all', 'Alle'], ['sanction', 'Sanktionen'], ['bloodout', 'Bloodout']].map(([key, label]) => <button key={key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{label}</button>)}</div><input aria-label="Sanktionskatalog durchsuchen" placeholder="Suchen ..." value={search} onChange={(event) => setSearch(event.target.value)} /></div>}
      {error ? <ErrorState message={error} retry={reload} /> : loading ? <Skeleton /> : administration ? <div className="catalog-rules">{visible.map(card)}{!visible.length && <Empty title="Keine Einträge" text="Passe deine Suche an oder lege einen Eintrag an." />}</div> : <div className="catalog-columns">{[false, true].map((blood) => <div key={String(blood)}><h2>{blood ? 'WAS FÜHRT ZU EINEM BLOODOUT?' : 'SANKTIONEN'}</h2><div className="catalog-rules">{rows.filter((item) => bloodout(item) === blood).map(card)}{!rows.some((item) => bloodout(item) === blood) && <p className="muted">Keine Einträge vorhanden.</p>}</div></div>)}</div>}
      <p className="catalog-note">Preise können variieren</p>
    </section>
    {editing && <RecordForm resource={formResource} record={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    {removing && <Confirm title="Sanktion wirklich löschen?" text={`„${removing.name}“ wird archiviert. Bereits zugewiesene Sanktionen bleiben erhalten.`} busy={busy} onClose={() => setRemoving(null)} onConfirm={() => void action(removing)} />}
  </>;
}
