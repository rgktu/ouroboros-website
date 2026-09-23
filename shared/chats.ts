import type { SessionUser } from './permissions.js';

export const chatChannels = [
  { key: 'GENERAL', name: 'Allgemein', description: 'Der interne Familienchat.' },
  { key: 'MANAGEMENT', name: 'Verwaltung', description: 'Austausch der Verwaltung.' },
  { key: 'LEADERSHIP', name: 'Leadership', description: 'Der interne Kreis der Führung.' },
] as const;

export function canChat(user: SessionUser, key: string) {
  if (!canUseMessenger(user)) return false;
  switch (key) {
    case 'GENERAL':
      return true;
    case 'MANAGEMENT':
      return user.rank >= 8 && user.rank <= 12;
    case 'LEADERSHIP':
      return user.rank >= 10;
    default:
      return false;
  }
}

export function canUseMessenger(user: Pick<SessionUser, 'status' | 'rank'>) {
  return user.status === 'AKTIV' && user.rank >= 1 && user.rank <= 12;
}
