import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './Auth';
import { useQuery } from '../hooks/useQuery';
import { useMessenger } from './Messenger';
import { useToast } from './Toast';
import {
  claimNotification,
  playNotificationTone,
} from '../services/message-notifications';
import { api } from '../services/api';
import logo from '../assets/logo.webp';

interface SanctionsSummary {
  items: { id: string; name: string; createdAt: string; status: string }[];
}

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
  const previousCount = useRef<number | null>(null);
  const initialized = useRef(false);

  const { data, reload } = useQuery<{ count: number }>(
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

    if (!initialized.current) {
      previousCount.current = data.count;
      initialized.current = true;
      return;
    }

    if (previousCount.current !== null && data.count > previousCount.current) {
      // Newly assigned sanction detected! Fetch the latest sanction for deduplicated notification
      void api<SanctionsSummary>('/member-info/my-sanctions?page=1')
        .then(async (res) => {
          const latest = res.items[0];
          const sanctionId = latest?.id ?? `count-${data.count}-${Date.now()}`;
          const isNew = await claimNotification(userId, `sanction:${sanctionId}`);
          if (!isNew) return;

          // Sound
          if (preferences.notificationSoundEnabled) {
            if (!audio.current && 'AudioContext' in window) audio.current = new AudioContext();
            if (audio.current) playNotificationTone(audio.current, preferences.notificationSound);
          }

          // App-internal toast popup (bottom-right)
          if (preferences.sanctionNotificationsEnabled) {
            notify({
              kind: 'sanction',
              title: 'Neue Sanktion zugewiesen',
              subtitle: latest?.name
                ? `Dir wurde eine neue Sanktion zugewiesen: ${latest.name}`
                : 'Dir wurde eine neue persönliche Sanktion zugewiesen.',
              duration: 8000,
              onClick: () => {
                navigateRef.current('/member-info/my-sanctions');
              },
            });
          }

          // Desktop notification
          if (
            preferences.desktopNotificationsEnabled &&
            'Notification' in window &&
            Notification.permission === 'granted' &&
            (document.hidden || !document.hasFocus())
          ) {
            try {
              const desktopNotif = new Notification('Neue Sanktion zugewiesen', {
                body: 'Dir wurde eine neue persönliche Sanktion zugewiesen.',
                tag: `sanction-${sanctionId}`,
                icon: logo,
              });
              desktopNotif.onclick = () => {
                window.focus();
                navigateRef.current('/member-info/my-sanctions');
                desktopNotif.close();
              };
            } catch {
              /* ignore unsupported mobile browser desktop notifications */
            }
          }
        })
        .catch(() => {});
    }

    previousCount.current = data.count;
  }, [allowed, data, userId, preferences, notify]);

  useEffect(() => {
    if (!allowed) return;
    const refresh = () => {
      if (!document.hidden) reload();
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
