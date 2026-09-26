import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './Auth';
import { useQuery } from '../hooks/useQuery';
import { useMessenger } from './Messenger';
import { useToast } from './Toast';
import {
  claimNotification,
  playNotificationTone,
  sendDesktopNotification,
} from '../services/message-notifications';
import logo from '../assets/logo.webp';

const Context = createContext({ count: 0, refresh: () => {} });
export const usePersonalSanctions = () => useContext(Context);

export function PersonalSanctionsProvider({ children }: { children: ReactNode }) {
  const { user, can } = useAuth();
  const userId = user?.id;
  const allowed = can('info-my-sanctions.view');
  const { preferences } = useMessenger();
  const notify = useToast();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  const audio = useRef<AudioContext | null>(null);
  const known = useRef<Set<string> | null>(null);

  const { data, reload } = useQuery<{ count: number; ids: string[] }>(
    allowed ? '/member-info/my-sanctions/count' : null,
  );

  const currentCount = allowed ? (data?.count ?? 0) : 0;

  useEffect(() => {
    const unlock = () => {
      if (!audio.current && 'AudioContext' in window) audio.current = new AudioContext();
      void audio.current?.resume().catch(() => {});
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
    return () => {
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
      void audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, []);

  useEffect(() => {
    if (!allowed || !userId || data === undefined) return;

    if (!known.current) {
      known.current = new Set(data.ids);
      return;
    }
    for (const sanctionId of data.ids) {
      if (known.current.has(sanctionId)) continue;
      known.current.add(sanctionId);
      if (!preferences.sanctionNotificationsEnabled) continue;
      void (async () => {
          const isNew = await claimNotification(userId, `sanction:${sanctionId}`);
          if (!isNew) return;

          // Sound
          if (preferences.notificationSoundEnabled) {
            if (!audio.current && 'AudioContext' in window) audio.current = new AudioContext();
            if (audio.current) void playNotificationTone(audio.current, preferences.notificationSound, preferences.notificationSoundVolume).catch(() => {});
          }

          // App-internal toast popup (bottom-right)
          if (preferences.sanctionNotificationsEnabled) {
            notify({
              kind: 'sanction',
              title: 'Neue Sanktion zugewiesen',
              subtitle: 'Dir wurde eine neue Sanktion zugewiesen.',
              duration: 8000,
              onClick: () => {
                navigateRef.current('/member-info/my-sanctions');
              },
            });
          }

          // Native desktop notification (Tauri native or Browser)
          if (preferences.desktopNotificationsEnabled) {
            void sendDesktopNotification({
              title: 'OUROBOROS VERWALTUNG',
              body: 'Neue Sanktion: Dir wurde eine neue persönliche Sanktion zugewiesen.',
              tag: `sanction-${sanctionId}`,
              icon: logo,
              onClick: () => {
                navigateRef.current('/member-info/my-sanctions');
              },
            });
          }
        })()
        .catch(() => {});
    }

  }, [allowed, data, userId, preferences, notify]);

  useEffect(() => {
    if (!allowed) return;
    const refresh = () => {
      reload();
    };
    const timer = window.setInterval(refresh, 10000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [allowed, reload]);

  return (
    <Context.Provider value={{ count: currentCount, refresh: reload }}>
      {children}
    </Context.Provider>
  );
}
