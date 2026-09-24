import { useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Route,
  Coins,
  Crown,
  History,
  UserRound,
  Settings,
  ChevronDown,
  Search,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  BookOpen,
  MessagesSquare,
} from 'lucide-react';
import { mainResources } from '../../../shared/resources';
import { useAuth } from '../context/Auth';
import { useToast } from '../context/Toast';
import logo from '../assets/logo.webp';
import { chatChannels, canChat } from '../../../shared/chats';
import { infoSections } from '../pages/MemberInfo';
import { useMessenger } from '../context/Messenger';
import { usePersonalSanctions } from '../context/PersonalSanctions';
import { fetchQuery } from '../services/query-cache';
import { api } from '../services/api';

export function Layout() {
  const messenger = useMessenger();
  const personalSanctions = usePersonalSanctions();
  const { user, can, logout } = useAuth();
  const notify = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  function prefetch(target: EventTarget) {
    const link = (target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
    if (!link || link.origin !== window.location.origin) return;
    const path = link.pathname;
    const resource = mainResources.find(r => path === `/${r.key}`);
    const query = resource && resource.key !== 'contributions' && can(`${resource.key}.view`)
      ? `${path}?page=1` : path === '/' && can('home.view') ? '/dashboard'
      : ['/warden', '/money', '/leadership'].includes(path) && can(`${path.slice(1)}.view`) ? `/dashboard?area=${path.slice(1)}` : null;
    if (query) void fetchQuery(query, signal => api(query, { signal }));
  }
  const [mobile, setMobile] = useState(false);
  const [search, setSearch] = useState('');
  const currentGroup = location.pathname.startsWith('/member-info')
    ? 'info'
    : location.pathname.startsWith('/messages')
      ? 'messages'
      : mainResources.find((r) => location.pathname.startsWith(`/${r.key}`))?.group;
  const [expanded, setExpanded] = useState<string | null>(currentGroup ?? null);
  const groups = [
    { key: 'warden', title: 'Routenverwaltung', sub: 'Rang 8 · Warden', icon: Route },
    { key: 'money', title: 'Sanktionen & Abgaben', sub: 'Rang 9 · Money Taker', icon: Coins },
    { key: 'leadership', title: 'Leadership', sub: 'Der innere Rat', icon: Crown },
  ];
  function submit(e: FormEvent) {
    e.preventDefault();
    navigate(`/search?q=${encodeURIComponent(search)}`);
    setSearch('');
  }
  return (
    <div className="app-shell">
      {mobile && (
        <button
          className="sidebar-backdrop"
          aria-label="Menü schließen"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={`sidebar ${mobile ? 'open' : ''}`}>
        <Link className="brand" to="/">
          <img src={logo} alt="" />
          <div>
            OUROBOROS<span>VERWALTUNG</span>
          </div>
        </Link>
        <button
          className="icon-button mobile-close"
          aria-label="Menü schließen"
          onClick={() => setMobile(false)}
        >
          <X />
        </button>
        <div className="sidebar-rule" />
        <nav aria-label="Hauptnavigation" onPointerOver={e => prefetch(e.target)} onFocus={e => prefetch(e.target)}>
          <span className="nav-caption">ÜBERBLICK</span>
          {can('home.view') && <NavLink to="/" end className="nav-item" onClick={() => setMobile(false)}>
            <LayoutDashboard size={19} />
            <span>Startseite</span>
          </NavLink>}
          <span className="nav-caption area-caption">VERWALTUNG</span>
          {[
            {
              key: 'info',
              title: 'Mitgliederbereich',
              icon: BookOpen,
              links: [
                ...(can('memberInfo.view') ? [{ to: '/member-info', label: 'Übersicht' }] : []),
                ...infoSections.filter((s) => can(`info-${s.key}.view`)).map((s) => ({ to: `/member-info/${s.key}`, label: s.label })),
              ],
            },
            {
              key: 'messages',
              title: 'Nachrichten',
              icon: MessagesSquare,
              links: chatChannels
                .filter((c) => canChat(user!, c.key))
                .map((c) => ({ to: `/messages/${c.key.toLowerCase()}`, label: `# ${c.name}` })),
            },
          ].filter((group) => group.links.length).map((group) => (
            <div className="nav-group" key={group.key}>
              <button
                className={`nav-item group-button ${currentGroup === group.key ? 'group-active' : ''}`}
                aria-expanded={expanded === group.key}
                onClick={() => {
                  const open = expanded !== group.key;
                  setExpanded(open ? group.key : null);
                  if (open) navigate(group.key === 'info' ? group.links[0].to : '/messages');
                }}
              >
                <group.icon size={19} />
                <span>{group.title}</span>
                {group.key === 'messages' && Boolean(messenger.inbox?.unread) && <span className="unread-badge" aria-label={`${messenger.inbox!.unread} ungelesene Nachrichten`}>{messenger.inbox!.unread}</span>}
                {group.key === 'info' && personalSanctions.count > 0 && <span className="unread-badge" aria-label={`${personalSanctions.count} offene persönliche Sanktionen`}>{personalSanctions.count}</span>}
                <ChevronDown size={14} className={expanded === group.key ? 'rotated' : ''} />
              </button>
              {expanded === group.key && (
                <div className="subnav">
                  {group.links.map((link) => (
                    <NavLink key={link.to} to={link.to} end onClick={() => setMobile(false)}>
                      {link.label}
                      {link.to === '/member-info/my-sanctions' && personalSanctions.count > 0 && <span className="unread-badge" aria-label={`${personalSanctions.count} offene persönliche Sanktionen`}>{personalSanctions.count}</span>}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          ))}
          {groups.map((group) => {
            const available = mainResources.filter(
              (r) => r.group === group.key && can(`${r.key}.view`),
            );
            if (!available.length && !can(`${group.key}.view`) && !(group.key === 'leadership' && can('users.view')))
              return null;
            const opened = expanded === group.key;
            return (
              <div className="nav-group" key={group.key}>
                <button
                  className={`nav-item group-button ${currentGroup === group.key ? 'group-active' : ''}`}
                  aria-expanded={opened}
                  onClick={() => setExpanded(opened ? null : group.key)}
                >
                  <group.icon size={19} />
                  <span>
                    {group.title}
                    <small>{group.sub}</small>
                  </span>
                  <ChevronDown size={14} className={opened ? 'rotated' : ''} />
                </button>
                {opened && (
                  <div className="subnav">
                    {can(`${group.key}.view`) && <NavLink to={`/${group.key}`} onClick={() => setMobile(false)}>
                      Übersicht
                    </NavLink>}
                    {available.map((r) => (
                      <NavLink key={r.key} to={`/${r.key}`} onClick={() => setMobile(false)}>
                        {r.label}
                      </NavLink>
                    ))}
                    {group.key === 'leadership' && can('users.view') && (
                      <NavLink to="/users" onClick={() => setMobile(false)}>
                        Benutzerverwaltung
                      </NavLink>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <span className="nav-caption area-caption">SYSTEM</span>
          {can('audit.view') && (
            <NavLink className="nav-item" to="/audit" onClick={() => setMobile(false)}>
              <History size={19} />
              <span>Verlauf</span>
            </NavLink>
          )}
          <NavLink className="nav-item" to="/account" onClick={() => setMobile(false)}>
            <UserRound size={19} />
            <span>Mein Account</span>
          </NavLink>
          {can('settings.view') && (
            <NavLink className="nav-item" to="/settings" onClick={() => setMobile(false)}>
              <Settings size={19} />
              <span>Einstellungen</span>
            </NavLink>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="confidential">
            <ShieldCheck size={15} />
            <span>VERTRAULICH & INTERN</span>
          </div>
          <div className="sidebar-user">
            <span className="avatar">
              {user!.icName
                .split(' ')
                .map((s) => s[0])
                .slice(0, 2)
                .join('')}
            </span>
            <div>
              <strong>{user!.icName}</strong>
              <span>
                Rang {user!.rank} · {user!.rankName}
              </span>
            </div>
            <button
              className="icon-button"
              aria-label="Abmelden"
              onClick={() => void logout().catch((e: Error) => notify(e.message, true))}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              aria-label="Menü öffnen"
              onClick={() => setMobile(true)}
            >
              <Menu size={21} />
            </button>
            <span className="topbar-brand">INTERNES VERWALTUNGSSYSTEM</span>
          </div>
          {can('search.view') && <form className="global-search" onSubmit={submit}>
            <Search size={16} />
            <input
              aria-label="Verwaltung durchsuchen"
              placeholder="Verwaltung durchsuchen …"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <kbd>↵</kbd>
          </form>}
          <span className="topbar-date">
            {new Date().toLocaleDateString('de-DE', {
              day: '2-digit',
              month: 'long',
              year: 'numeric',
            })}
          </span>
          <span className="access-indicator">
            <i /> Zugang aktiv
          </span>
        </header>
        <main className={`main-content ${currentGroup === 'messages' ? 'messenger-content' : ''}`} id="main-content">
          <Outlet />
        </main>
        <footer className="workspace-footer">
          <span>
            OUROBOROS <span className="muted">/</span> VERWALTUNG
          </span>
          <span>Ordnung ist die Grundlage unserer Stärke.</span>
        </footer>
      </div>
    </div>
  );
}
