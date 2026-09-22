import { hasPermission, type SessionUser } from './permissions.js';

export const chatChannels = [
  { key: 'GENERAL', name: 'Allgemein', description: 'Der interne Familienchat.' },
  { key: 'MANAGEMENT', name: 'Verwaltung', description: 'Austausch der Verwaltung.' },
  { key: 'LEADERSHIP', name: 'Leadership', description: 'Der interne Kreis der Führung.' },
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
    default:
      return false;
  }
}
