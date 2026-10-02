import { useState, type FormEvent } from 'react';
import {
  permissionNames,
  ranks,
  resolvePermissions,
  hasPermission,
} from '../../../shared/permissions';
import { resourceMap } from '../../../shared/resources';
import { useAuth } from '../context/Auth';
import { useToast } from '../context/Toast';
import { useQuery } from '../hooks/useQuery';
import { patch } from '../services/api';
import { ErrorState, Skeleton, Spinner } from './UI';

interface PermissionState {
  id: string;
  icName: string;
  rank: number;
  isProtected: boolean;
  rankPermissions: string[];
  additionalPermissions: string[];
  deniedPermissions: string[];
}
const groups = [
  {
    name: 'Mitgliederbereich',
    areas: [
      'memberInfo',
      'info-members',
      'info-rules',
      'info-sanctions',
      'info-vehicles',
      'info-properties',
      'info-concept',
      'info-routes',
      'info-my-sanctions',
    ],
  },
  {
    name: 'Routenverwaltung',
    areas: ['warden', 'routes', 'families', 'civilians', 'contacts', 'agreements', 'warden-tasks'],
  },
  {
    name: 'Sanktionen & Abgaben',
    areas: ['money', 'contributions', 'sanctions', 'sanction-catalog', 'money-tasks'],
  },
  {
    name: 'Leadership',
    areas: [
      'leadership',
      'inventory',
      'members',
      'factions',
      'faction-contacts',
      'faction-businesses',
      'faction-information',
      'faction-routes',
      'faction-members',
      'faction-clothing',
      'users',
      'leadership-tasks',
      'decisions',
      'meetings',
      'notes',
    ],
  },
  { name: 'System', areas: ['home', 'search', 'audit', 'settings', 'accounts'] },
];
const labels: Record<string, string> = {
  memberInfo: 'Übersicht / bisherige Sammelfreigabe',
  'info-members': 'Mitgliederverzeichnis',
  'info-sanctions': 'Sanktionsliste',
  'info-routes': 'Routen (nur lesen)',
  'info-my-sanctions': 'Meine Sanktionen',
  warden: 'Übersicht',
  money: 'Übersicht',
  leadership: 'Übersicht',
  users: 'Benutzerverwaltung',
  home: 'Startseite',
  search: 'Suche',
  audit: 'Verlauf',
  settings: 'Einstellungen',
  accounts: 'Konten und Berechtigungen',
  'leadership-tasks': 'Aufgaben (inaktiv)',
  decisions: 'Entscheidungen (inaktiv)',
  meetings: 'Besprechungen (inaktiv)',
  notes: 'Notizen (inaktiv)',
};
export function MemberPermissions({ userId }: { userId: string | null }) {
  const { user, can } = useAuth();
  const allowed = user!.rank >= 10 && can('accounts.manage');
  const { data, loading, error, reload } = useQuery<PermissionState>(
    allowed && userId ? `/users/${userId}/permissions` : null,
  );
  if (!allowed) return null;
  return (
    <section className="panel member-permissions">
      <div className="section-heading">
        <h2>Individuelle Berechtigungen</h2>
      </div>
      {!userId ? (
        <p className="muted">
          Kein Zugang verknüpft. Berechtigungen gehören zu einem Benutzerkonto.
        </p>
      ) : error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading || !data ? (
        <Skeleton />
      ) : (
        <PermissionForm key={JSON.stringify(data)} data={data} onSaved={reload} />
      )}
    </section>
  );
}
function PermissionForm({ data, onSaved }: { data: PermissionState; onSaved: () => void }) {
  const { user, can } = useAuth();
  const notify = useToast();
  const initial = Object.fromEntries([
    ...data.additionalPermissions.map((p) => [p, 'allow']),
    ...data.deniedPermissions.map((p) => [p, 'deny']),
  ]);
  const [overrides, setOverrides] = useState<Record<string, string>>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const self = user!.id === data.id;
  const readOnly = self || data.isProtected;
  const changed = permissionNames.some((p) => (overrides[p] ?? 'rank') !== (initial[p] ?? 'rank'));
  const effective = {
    permissions: resolvePermissions(
      data.rankPermissions,
      Object.entries(overrides)
        .filter(([, value]) => value !== 'rank')
        .map(([permissionName, value]) => ({ permissionName, allowed: value === 'allow' })),
    ),
  };
  async function save(e: FormEvent) {
    e.preventDefault();
    if (readOnly || busy || !changed) return;
    setBusy(true);
    setError('');
    try {
      await patch(`/users/${data.id}/permissions`, {
        permissions: permissionNames.filter((p) => overrides[p] === 'allow'),
        deniedPermissions: permissionNames.filter((p) => overrides[p] === 'deny'),
      });
      notify('Berechtigungen gespeichert. Der Benutzer muss sich erneut anmelden.');
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const control = (name: string, label: string) => {
    if (!permissionNames.includes(name)) return <span className="muted">—</span>;
    const byRank = data.rankPermissions.includes(name);
    const value = overrides[name] ?? 'rank';
    return (
      <label className="permission-choice">
        <select
          aria-label={`${label}: ${name.endsWith('.view') ? 'Ansehen' : name.endsWith('.lookup') ? 'Auswählen' : 'Bearbeiten'}`}
          value={value}
          disabled={readOnly || busy}
          onChange={(e) => setOverrides((previous) => ({ ...previous, [name]: e.target.value }))}
        >
          <option value="rank">Rang-Standard ({byRank ? 'erlaubt' : 'kein Zugriff'})</option>
          <option value="allow" disabled={!can(name) && value !== 'allow'}>
            Individuell erlaubt
          </option>
          <option value="deny">Individuell gesperrt</option>
        </select>
        <small className={hasPermission(effective, name) ? 'green-text' : 'muted'}>
          {hasPermission(effective, name) ? 'Effektiv erlaubt' : 'Effektiv gesperrt'}
          {name.endsWith('.manage') &&
          effective.permissions.includes(name) &&
          !hasPermission(effective, name)
            ? ' · Ansehen fehlt'
            : ''}
        </small>
      </label>
    );
  };
  return (
    <form onSubmit={save}>
      <p>
        Zugang: <strong>{data.icName}</strong> · Rang {data.rank} · {ranks[data.rank - 1]}
      </p>
      <p className="muted">
        Sperre vor Freigabe vor Rang-Standard. Bearbeiten benötigt auch Ansehen. „Rang-Standard“
        entfernt die individuelle Ausnahme.
      </p>
      {data.isProtected && (
        <p className="form-hint">Die Berechtigungen dieses geschützten Administratorzugangs können nicht geändert werden.</p>
      )}
      {self && !data.isProtected && (
        <p className="form-hint">Die eigenen Berechtigungen können hier nicht geändert werden.</p>
      )}
      {groups.map((group, index) => (
        <details key={group.name} className="member-permission-group" open={index === 0}>
          <summary>
            {group.name}
            <span>
              {
                Object.entries(overrides).filter(
                  ([name, value]) => group.areas.includes(name.split('.')[0]) && value !== 'rank',
                ).length
              }{' '}
              Ausnahmen
            </span>
          </summary>
          <div className="permission-grid permission-head">
            <strong>Bereich</strong>
            <strong>Ansehen</strong>
            <strong>Bearbeiten</strong>
          </div>
          {group.areas.map((area) => {
            const label = labels[area] ?? resourceMap[area]?.label ?? area;
            return (
              <div className="permission-grid" key={area}>
                <span>{label}</span>
                {control(`${area}.view`, label)}
                {control(`${area}.manage`, label)}
              </div>
            );
          })}
        </details>
      ))}
      <details className="member-permission-group">
        <summary>Mitgliederauswahl</summary>
        {control('members.lookup', 'Mitglieder in Formularen auswählen')}
      </details>
      <p className="form-hint">
        Nachrichtengruppen behalten ihre Ranglogik: Allgemein ab Rang 1, Verwaltung ab Rang 8,
        Leadership ab Rang 10.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!readOnly && (
        <button className="button primary" disabled={busy || !changed}>
          {busy && <Spinner />}Berechtigungen speichern
        </button>
      )}
    </form>
  );
}
