import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Route,
  Users,
  UserRound,
  Coins,
  Scale,
  Crown,
  Clock3,
  ShieldCheck,
  ChevronRight,
  CircleCheck,
} from 'lucide-react';
import { useAuth } from '../context/Auth';
import { useQuery } from '../hooks/useQuery';
import { mainResources } from '../../../shared/resources';
import {
  Badge,
  Empty,
  ErrorState,
  PageHeading,
  Skeleton,
  dateTime,
  dateOnly,
  money,
} from '../components/UI';
interface DashboardData {
  recentRoutes: { id: string; name: string; updatedAt: string }[];
  counts: Record<string, number>;
  financial?: {
    expected: string;
    received: string;
    outstanding: string;
    receivedToday: string;
    open: number;
    completed: number;
  };
  notice: string;
  warden: { openAgreements?: number; routeFamilies?: number; routeCivilians?: number };
  sanctions?: { open: number; overdue: number };
  missing?: number;
  activities: {
    id: string;
    actorName: string;
    actorRank: number;
    description: string;
    createdAt: string;
    area: string;
  }[];
  tasks: {
    id: string;
    name: string;
    priority: string;
    dueAt: string;
    status: string;
    area: string;
  }[];
}
export function Dashboard({ area }: { area?: 'warden' | 'money' | 'leadership' }) {
  const { user, can } = useAuth();
  const { data, error, loading, reload } = useQuery<DashboardData>(
    area === 'warden' ? '/dashboard?area=warden' : '/dashboard',
  );
  if (error) return <ErrorState message={error} retry={reload} />;
  if (loading || !data) return <Skeleton />;
  if (
    area &&
    !mainResources.some((resource) => resource.group === area && can(`${resource.key}.view`))
  )
    return <ErrorState message="Keine Berechtigung für diesen Bereich." />;
  const greeting =
    new Date().getHours() < 11
      ? 'Guten Morgen'
      : new Date().getHours() < 18
        ? 'Guten Tag'
        : 'Guten Abend';
  const stats = [
    {
      key: 'routes',
      label: 'Aktive Routen',
      value: data.counts.routes,
      icon: Route,
      footer: 'Standorte im Überblick',
    },
    {
      key: 'families',
      label: 'Familien',
      value: data.counts.families,
      icon: Users,
      footer: 'Verbindungen pflegen',
    },
    {
      key: 'civilians',
      label: 'Zivilisten',
      value: data.counts.civilians,
      icon: UserRound,
      footer: 'Auf unseren Routen',
    },
    {
      key: 'contributions',
      label: 'Offene Wochenabgaben',
      value: data.financial?.open,
      icon: Coins,
      footer: data.financial ? `${money(data.financial.outstanding)} ausstehend` : '',
    },
    {
      key: 'sanctions',
      label: 'Offene Sanktionen',
      value: data.sanctions?.open,
      icon: Scale,
      footer: `${data.sanctions?.overdue ?? 0} überfällig`,
    },
  ].filter(
    (s) =>
      can(`${s.key}.view`) &&
      (area !== 'money' || ['contributions', 'sanctions'].includes(s.key)) &&
      (area !== 'warden' || ['routes', 'families', 'civilians'].includes(s.key)) &&
      (area !== 'leadership' || ['members', 'factions'].includes(s.key)),
  );
  if (area === 'warden') {
    for (const item of [
      {
        key: 'contacts',
        label: 'Kontakte',
        value: data.counts.contacts,
        icon: UserRound,
        footer: 'Ansprechpartner im Blick',
      },
      {
        key: 'warden-tasks',
        label: 'Offene Aufgaben',
        value: data.counts['warden-tasks'],
        icon: Clock3,
        footer: 'Die nächsten Schritte',
      },
    ])
      if (can(item.key + '.view')) stats.push(item);
    const family = stats.find((s) => s.key === 'families');
    if (family) {
      family.value = data.warden.routeFamilies;
      family.footer = 'Auf unseren Routen';
    }
    const civilians = stats.find((s) => s.key === 'civilians');
    if (civilians) civilians.value = data.warden.routeCivilians;
  }
  const tasks = data.tasks.filter(
    (t) =>
      !area ||
      t.area ===
        `${area === 'leadership' ? 'leadership' : area === 'warden' ? 'warden' : 'money'}-tasks`,
  );
  const areas = [
    {
      key: 'warden',
      title: 'Routenverwaltung',
      role: 'WARDEN',
      text: 'Routen und Aufgaben an einem Ort.',
      icon: Route,
      permission: 'routes.view',
    },
    {
      key: 'money',
      title: 'Sanktionen & Abgaben',
      role: 'MONEY TAKER',
      text: 'Zahlungen dokumentieren. Offene Beträge nachhalten.',
      icon: Coins,
      permission: 'contributions.view',
    },
    {
      key: 'leadership',
      title: 'Der innere Kreis',
      role: 'LEADERSHIP',
      text: 'Mitglieder und interne Verwaltung.',
      icon: Crown,
      permission: 'leadership.view',
    },
  ].filter((a) =>
    mainResources.some((resource) => resource.group === a.key && can(`${resource.key}.view`)),
  );
  return (
    <>
      <PageHeading
        eyebrow={
          area === 'warden'
            ? 'WARDEN · RANG 8'
            : area === 'money'
              ? 'MONEY TAKER · RANG 9'
              : area === 'leadership'
                ? 'LEADERSHIP'
                : 'WILLKOMMEN IM INNEREN KREIS'
        }
        title={
          area === 'warden'
            ? 'Routenverwaltung'
            : area === 'money'
              ? 'Sanktionen & Abgaben'
              : area === 'leadership'
                ? 'Der innere Kreis'
                : `${greeting}, ${user!.icName.split(' ')[0]}.`
        }
        description={
          area
            ? 'Die wichtigsten Aufgaben und Entwicklungen auf einen Blick.'
            : 'Alles im Blick. Jede Verbindung zählt.'
        }
        action={
          <div className="rank-chip">
            <ShieldCheck size={21} />
            <div>
              <span>DEIN RANG</span>
              <strong>
                {user!.rank} · {user!.rankName}
              </strong>
            </div>
          </div>
        }
      />
      {data.notice && (
        <div className="notice-strip">
          <ShieldCheck size={18} />
          <span>{data.notice}</span>
        </div>
      )}
      {area && stats.length > 0 && (
        <div className="stats-grid">
          {stats.map((stat) => (
            <Link className="stat" key={stat.key} to={`/${stat.key}`}>
              <div>
                <span>{stat.label}</span>
                <stat.icon size={18} />
              </div>
              <strong>
                {stat.value ?? 0}
                <ArrowUpRight size={17} />
              </strong>
              <small>{stat.footer}</small>
            </Link>
          ))}
        </div>
      )}
      {!area && areas.length > 0 && (
        <>
          <div className="section-label">
            <h2>Deine Arbeitsbereiche</h2>
            <span>DIREKTER ZUGANG</span>
          </div>
          <div className="workspace-cards">
            {areas.map((a, i) => (
              <Link className="workspace-card" key={a.key} to={`/${a.key}`}>
                <div className="workspace-card-top">
                  <span className="area-icon">
                    <a.icon size={23} />
                  </span>
                  <span className="area-number">0{i + 1}</span>
                </div>
                <span className="eyebrow">{a.role}</span>
                <h3>{a.title}</h3>
                <p>{a.text}</p>
                <span className="workspace-card-action">
                  Bereich öffnen
                  <ArrowUpRight size={17} />
                </span>
              </Link>
            ))}
          </div>
        </>
      )}
      {area === 'warden' && can('routes.view') && (
        <div className="notice-strip">
          <ShieldCheck size={18} />
          <span>
            {data.missing
              ? `${data.missing} Routen ohne Beschreibung. Ergänze die Informationen in den Routenakten.`
              : 'Die Routenbeschreibungen sind vollständig.'}
          </span>
          <Link to="/routes">
            Routen prüfen
            <ChevronRight size={14} />
          </Link>
        </div>
      )}
      <div className="dashboard-columns">
        <section className="panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">DAS HAT SICH GETAN</span>
              <h2>Letzte Aktivitäten</h2>
            </div>
            {area !== 'warden' && can('audit.view') && (
              <Link className="text-link" to="/audit">
                Verlauf ansehen
                <ArrowUpRight size={15} />
              </Link>
            )}
          </div>
          {data.activities.length ? (
            <div className="activity-list">
              {data.activities.map((a) => (
                <div className="activity" key={a.id}>
                  <span className="activity-icon">
                    <Clock3 size={16} />
                  </span>
                  <div>
                    <p>{a.description}</p>
                    <span>
                      {a.actorName} · Rang {a.actorRank}
                    </span>
                  </div>
                  <time>{dateTime(a.createdAt)}</time>
                </div>
              ))}
            </div>
          ) : (
            <Empty
              title="Noch keine Aktivitäten"
              text="Neue Entwicklungen erscheinen hier automatisch."
            />
          )}
        </section>
        <section className="panel task-panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">NÄCHSTE SCHRITTE</span>
              <h2>Offene Aufgaben</h2>
            </div>
            <span className="count-pill">{tasks.length}</span>
          </div>
          {tasks.length ? (
            <div className="task-list">
              {tasks.map((t) => (
                <Link className="task-item" key={t.id} to={`/${t.area}/${t.id}`}>
                  <span className="task-check" />
                  <div>
                    <strong>{t.name}</strong>
                    <span>{dateOnly(t.dueAt)}</span>
                  </div>
                  <Badge value={t.priority} />
                </Link>
              ))}
            </div>
          ) : (
            <div className="task-clear">
              <CircleCheck size={35} strokeWidth={1} />
              <h3>Alles im Blick.</h3>
              <p>Aktuell sind keine offenen Aufgaben hinterlegt.</p>
            </div>
          )}
          {area && can(`${area}-tasks.view`) && (
            <Link className="task-footer" to={`/${area}-tasks`}>
              Alle Aufgaben öffnen
              <ArrowUpRight size={16} />
            </Link>
          )}
        </section>
      </div>
      {area === 'warden' && can('routes.view') && (
        <section className="panel">
          <div className="section-heading">
            <h2>Zuletzt bearbeitete Routen</h2>
          </div>
          {data.recentRoutes.length ? (
            data.recentRoutes.map((route) => (
              <Link className="task-item" key={route.id} to={`/routes/${route.id}`}>
                <strong>{route.name}</strong>
                <time>{dateTime(route.updatedAt)}</time>
                <ArrowUpRight size={16} />
              </Link>
            ))
          ) : (
            <Empty title="Noch keine Routen" text="Bearbeitete Routen erscheinen hier." />
          )}
        </section>
      )}
    </>
  );
}
