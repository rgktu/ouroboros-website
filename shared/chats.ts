import { hasPermission, type SessionUser } from './permissions.js';

export const chatChannels = [
  { key: 'GENERAL', name: 'Allgemein', description: 'Der interne Familienchat.' },
  { key: 'MANAGEMENT', name: 'Leitung', description: 'Austausch der Leitung.' },
  { key: 'LEADERSHIP', name: 'Leadership', description: 'Der interne Kreis der Führung.' },
  { key: 'ROUTES', name: 'Routenverwaltung', description: 'Austausch zu unseren Routen.' },
  { key: 'SANCTIONS', name: 'Sanktionen', description: 'Austausch zu Sanktionen und Abgaben.' },
] as const;

export function canChat(user: SessionUser, key: string) {
  if (user.status !== 'AKTIV') return false;
  switch (key) {
    case 'GENERAL':
      return true;
    case 'MANAGEMENT':
      return user.rank >= 8 && user.rank <= 12;
    case 'LEADERSHIP':
      return hasPermission(user, 'leadership.view');
    case 'ROUTES':
      return hasPermission(user, 'routes.view');
    case 'SANCTIONS':
      return hasPermission(user, 'sanctions.view');
    default:
      return false;
  }
}
