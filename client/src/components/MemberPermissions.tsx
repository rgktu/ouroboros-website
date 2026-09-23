import { useState, type FormEvent } from 'react';
import { permissionNames, ranks } from '../../../shared/permissions';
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
  rankPermissions: string[];
  additionalPermissions: string[];
}
const groups = [
  { name: 'Mitglieder', areas: ['members', 'memberInfo'] },
  {
    name: 'Routenverwaltung',
    areas: ['routes', 'families', 'civilians', 'contacts', 'agreements', 'warden-tasks'],
  },
  {
    name: 'Sanktionen & Abgaben',
    areas: ['sanctions', 'sanction-catalog', 'contributions', 'money-tasks'],
  },
  {
    name: 'Fraktionen',
    areas: [
      'factions',
      'faction-contacts',
      'faction-businesses',
      'faction-information',
      'faction-routes',
    ],
  },
  {
    name: 'Leadership',
    areas: ['leadership', 'leadership-tasks', 'decisions', 'meetings', 'notes'],
  },
  { name: 'Verlauf / System', areas: ['audit', 'users', 'accounts', 'settings'] },
];
const special: Record<string, [string, string]> = {
  'members.lookup': [
    'Mitglieder auswählen',
    'Namen und Rang in Auswahlfeldern sehen, etwa bei Abgaben und Sanktionen.',
  ],
  'memberInfo.view': [
    'Mitgliederbereich ansehen',
    'Freigegebene interne Informationen und den Sanktionskatalog lesen.',
  ],
  'memberInfo.manage': [
    'Mitgliederinformationen verwalten',
    'Regelwerk, Fahrzeuge, Anwesen und Konzept bearbeiten.',
  ],
  'accounts.manage': [
    'Konten und Berechtigungen verwalten',
    'Benutzerkonten, Ränge, Zusatzrechte, Passwörter und Sitzungen verwalten.',
  ],
  'audit.view': [
    'Verlauf ansehen',
    'Den globalen Änderungsverlauf mit Bearbeitern und Änderungen lesen.',
  ],
  'users.manage': [
    'Benutzer-Verwaltungsrecht',
    'Bestehendes Benutzerrecht. Konto- und Rechteänderungen benötigen zusätzlich „Konten und Berechtigungen verwalten“.',
  ],
  'leadership.view': [
    'Leadership öffnen',
    'Den Leadership-Bereich öffnen; einzelne Akten benötigen ihre eigenen Leserechte.',
  ],
  'leadership.manage': [
    'Leadership-Verwaltungsrecht',
    'Bestehende Leadership-Freigabe; Verwaltungsaktionen benötigen die jeweiligen Fachrechte.',
  ],
};
function description(name: string): [string, string] {
  if (special[name]) return special[name];
  const [area, action] = name.split('.');
  const label =
    resourceMap[area]?.label ??
    (area === 'users'
      ? 'Benutzerkonten'
      : area === 'settings'
        ? 'Einstellungen'
        : area === 'leadership-tasks'
          ? 'Leadership-Aufgaben (derzeit kein aktiver Bereich)'
          : area);
  return action === 'view'
    ? [`${label} ansehen`, 'Einträge, Details und den zugehörigen Verlauf lesen.']
    : [
        `${label} verwalten`,
        'Einträge erstellen, bearbeiten und archivieren; zugehörige Dateien verwalten, soweit verfügbar.',
      ];
}
export function MemberPermissions({ userId }: { userId: string | null }) {
  const { data, loading, error, reload } = useQuery<PermissionState>(
    userId ? `/users/${userId}/permissions` : null,
  );
  return (
    <section className="panel member-permissions">
      <div className="section-heading">
        <h2>Individuelle Berechtigungen</h2>
      </div>
      {!userId ? (
        <p className="muted">
          Kein Zugang verknüpft. Zusatzrechte gehören zu einem bestehenden Benutzerkonto.
        </p>
      ) : error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading || !data ? (
        <Skeleton />
      ) : (
        <PermissionForm
          key={`${data.id}:${data.additionalPermissions.join(',')}`}
          data={data}
          onSaved={reload}
        />
      )}
    </section>
  );
}
function PermissionForm({ data, onSaved }: { data: PermissionState; onSaved: () => void }) {
  const { user, can } = useAuth();
  const notify = useToast();
  const [selected, setSelected] = useState(data.additionalPermissions);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const self = user!.id === data.id;
  const changed =
    JSON.stringify([...selected].sort()) !== JSON.stringify([...data.additionalPermissions].sort());
  async function save(e: FormEvent) {
    e.preventDefault();
    if (self || busy || !changed) return;
    setBusy(true);
    setError('');
    try {
      await patch(`/users/${data.id}/permissions`, { permissions: selected });
      notify('Zusatzrechte gespeichert. Der Benutzer muss sich erneut anmelden.');
      onSaved();
    } catch (e) {
      setError((e as Error).message);
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save}>
      <p>
        Zugang: <strong>{data.icName}</strong> · Rang {data.rank} · {ranks[data.rank - 1]}
      </p>
      <p className="muted">
        Rangrechte bleiben erhalten. Zusatzrechte erweitern den Zugriff, ohne den Rang zu ändern.
        Verwaltungsrechte ergänzen benötigte Leserechte automatisch.
      </p>
      {self && (
        <p className="form-hint">Die eigenen Zusatzrechte können hier nicht geändert werden.</p>
      )}
      {groups.map((group) => (
        <details key={group.name} className="member-permission-group">
          <summary>
            {group.name}
            <span>
              {selected.filter((p) => group.areas.includes(p.split('.')[0])).length} Zusatzrechte
            </span>
          </summary>
          {permissionNames
            .filter((p) => group.areas.includes(p.split('.')[0]))
            .map((name) => {
              const byRank = data.rankPermissions.includes(name);
              const extra = selected.includes(name);
              const [label, hint] = description(name);
              return (
                <label key={name} className="member-permission-row">
                  <input
                    type="checkbox"
                    aria-label={`Zusatzrecht: ${label}`}
                    checked={extra}
                    disabled={busy || self || (!extra && (byRank || !can(name)))}
                    onChange={(e) =>
                      setSelected((previous) =>
                        e.target.checked ? [...previous, name] : previous.filter((p) => p !== name),
                      )
                    }
                  />
                  <span>
                    <strong>{label}</strong>
                    <small>{hint}</small>
                    <span className="member-permission-source">
                      {byRank ? 'Durch Rang' : 'Nicht im Rang enthalten'}
                      {extra ? ' · Individuell zusätzlich' : ''}
                    </span>
                  </span>
                </label>
              );
            })}
        </details>
      ))}
      <p className="form-hint">
        Nachrichten: Gruppen bleiben ranggebunden – Allgemein ab Rang 1, Verwaltung ab Rang 8,
        Leadership ab Rang 10. Direktnachrichten sind für aktive Zugänge verfügbar.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!self && (
        <button className="button primary" disabled={busy || !changed}>
          {busy && <Spinner />}Zusatzrechte speichern
        </button>
      )}
    </form>
  );
}
