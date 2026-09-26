import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import type { ChatEvent, ChatEvents, ChatInbox, ChatSummary } from '../../../shared/messenger';
import { useAuth } from './Auth';
import { useToast } from './Toast';
import { api, patch } from '../services/api';
import {
  claimNotification,
  notificationTitle,
  playNotificationTone,
  playMessageTone,
  sendDesktopNotification,
  type NotificationSoundType,
  type UserNotificationPreferences,
} from '../services/message-notifications';
import logo from '../assets/logo.webp';

interface MessengerState {
  inbox: ChatInbox | null;
  error: string;
  sound: boolean;
  saving: boolean;
  preferences: UserNotificationPreferences;
  refresh: () => Promise<void>;
  setSound: (value: boolean) => Promise<void>;
  updatePreferences: (updates: Partial<UserNotificationPreferences>) => Promise<void>;
  incoming: (events: ChatEvent[]) => Promise<void>;
  rememberChannel: (channel: ChatSummary) => void;
}
const Context = createContext<MessengerState | null>(null);
export const useMessenger = () => useContext(Context)!;
export function MessengerProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const mustChangePassword = user?.mustChangePassword;
  const notify = useToast();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const refreshPending = useRef<Promise<void> | null>(null);
  const inboxUpdated = useRef(0);
  const lifetime = useRef<AbortController | null>(null);
  const [inbox, setInbox] = useState<ChatInbox | null>(null);
  const [error, setError] = useState('');
  const defaultPreferences: UserNotificationPreferences = {
    desktopNotificationsEnabled: true,
    notificationSoundEnabled: true,
    notificationSound: 'standard',
    notificationSoundVolume: 80,
    messageNotificationsEnabled: true,
    sanctionNotificationsEnabled: true,
  };
  const [preferences, setPreferences] = useState<UserNotificationPreferences>(defaultPreferences);
  const preferencesRef = useRef<UserNotificationPreferences>(defaultPreferences);
  preferencesRef.current = preferences;

  const audio = useRef<AudioContext | null>(null);
  const seen = useRef(0);
  const known = useRef(new Set<string>());
  const ready = useRef(false);
  const sync = useRef<() => Promise<void>>(async () => {});
  const refresh = useCallback(() => {
    if (refreshPending.current) return refreshPending.current;
    const controller = lifetime.current;
    const pending = api<ChatInbox>('/chats/inbox', { signal: controller?.signal })
      .then((result) => {
        if (controller?.signal.aborted) return;
        inboxUpdated.current = Date.now();
        setInbox((previous) =>
          JSON.stringify(previous) === JSON.stringify(result) ? previous : result,
        );
        setError('');
      })
      .finally(() => {
        if (refreshPending.current === pending) refreshPending.current = null;
      });
    refreshPending.current = pending;
    return pending;
  }, []);
  const rememberChannel = useCallback((channel: ChatSummary) => {
    setInbox((previous) =>
      previous?.items.some((item) => item.id === channel.id)
        ? previous
        : {
            items: [...(previous?.items ?? []), channel],
            unread: previous?.unread ?? 0,
          },
    );
  }, []);
  const incoming = useCallback(
    async (events: ChatEvent[]) => {
      if (!userId || !ready.current) return;
      for (const event of [...events].sort((a, b) => a.sequence - b.sequence)) {
        if (event.sequence <= seen.current || known.current.has(event.id)) continue;
        known.current.add(event.id);
        const prefs = preferencesRef.current;
        if (!prefs.messageNotificationsEnabled || !(await claimNotification(userId, event.id))) continue;
        // Sound
        if (prefs.notificationSoundEnabled) {
          if (!audio.current && 'AudioContext' in window) audio.current = new AudioContext();
          if (audio.current) void playNotificationTone(audio.current, prefs.notificationSound, prefs.notificationSoundVolume).catch(() => {});
        }

        const channelTarget = `/messages/${event.kind === 'DIRECT' ? event.channelId : event.channelKey.toLowerCase()}`;
        const title = notificationTitle(event);
        const preview = event.kind === 'DIRECT'
          ? `Neue Direktnachricht von ${event.authorName}`
          : `Neue Nachricht in #${event.name} von ${event.authorName}`;

        // App-internal toast popup (bottom-right)
        if (prefs.messageNotificationsEnabled) {
          notify({
            kind: 'message',
            title,
            subtitle: event.preview ? `${event.authorName}: ${event.preview}` : preview,
            duration: 6000,
            onClick: () => {
              navigateRef.current(channelTarget);
            },
          });
        }

        // Native desktop notification (Tauri native or Browser)
        if (prefs.desktopNotificationsEnabled) {
          void sendDesktopNotification({
            title: 'OUROBOROS VERWALTUNG',
            body: event.kind === 'DIRECT'
              ? `Neue Nachricht von ${event.authorName}`
              : `Neue Nachricht in #${event.name} von ${event.authorName}`,
            tag: event.id,
            icon: logo,
            onClick: () => {
              navigateRef.current(channelTarget);
            },
          });
        }
      }
    },
    [userId],
  );
  useEffect(() => {
    if (!userId || mustChangePassword) return;
    const controller = new AbortController();
    lifetime.current = controller;
    let busy = false;
    let cursor: number | undefined;
    let timer: number;
    ready.current = false;
    inboxUpdated.current = 0;
    seen.current = 0;
    known.current.clear();
    const unlock = () => {
      if (!audio.current && 'AudioContext' in window) audio.current = new AudioContext();
      void audio.current?.resume().catch(() => {});
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
    sync.current = async () => {
      if (busy || controller.signal.aborted) return;
      busy = true;
      try {
        // Poll the small event cursor frequently; rebuild the full inbox only on
        // changes or periodically for reads in other tabs / changed peer metadata.
        const refreshInbox = cursor === undefined || Date.now() - inboxUpdated.current >= 30000;
        const [, firstEvents] = await Promise.all([
          refreshInbox ? refresh() : Promise.resolve(),
          api<ChatEvents>(`/chats/events${cursor === undefined ? '' : `?after=${cursor}`}`, {
            signal: controller.signal,
          }),
        ]);
        if (controller.signal.aborted) return;
        if (!refreshInbox && firstEvents.cursor !== cursor) void refresh().catch(() => {});
        for (let batch = 0; batch < 4; batch++) {
          const events =
            batch === 0
              ? firstEvents
              : await api<ChatEvents>(
                  `/chats/events${cursor === undefined ? '' : `?after=${cursor}`}`,
                  { signal: controller.signal },
                );
          if (controller.signal.aborted) return;
          if (cursor === undefined) {
            seen.current = events.cursor;
            ready.current = true;
          } else await incoming(events.items);
          cursor = events.cursor;
          if (!events.hasMore) break;
        }
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message);
      } finally {
        busy = false;
      }
    };
    const poll = async () => {
      await sync.current();
      if (!controller.signal.aborted)
        timer = window.setTimeout(poll, document.hidden ? 15000 : 5000);
    };
    void api<UserNotificationPreferences>('/chats/preferences', { signal: controller.signal })
      .then((p) => {
        if (!controller.signal.aborted) {
          setPreferences({
            desktopNotificationsEnabled: p.desktopNotificationsEnabled ?? true,
            notificationSoundEnabled: p.notificationSoundEnabled ?? p.messageSound ?? true,
            notificationSound: p.notificationSound ?? 'standard',
            notificationSoundVolume: p.notificationSoundVolume ?? 80,
            messageNotificationsEnabled: p.messageNotificationsEnabled ?? true,
            sanctionNotificationsEnabled: p.sanctionNotificationsEnabled ?? true,
          });
        }
      })
      .catch(() => {});
    void poll();
    const focus = () => {
      if (!document.hidden) void sync.current();
    };
    document.addEventListener('visibilitychange', focus);
    return () => {
      controller.abort();
      refreshPending.current = null;
      clearTimeout(timer);
      ready.current = false;
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
      document.removeEventListener('visibilitychange', focus);
      void audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, [userId, mustChangePassword, incoming, refresh]);

  const [saving, setSaving] = useState(false);

  async function updatePreferences(updates: Partial<UserNotificationPreferences>) {
    if (saving) return;
    const previous = preferencesRef.current;
    const next = { ...previous, ...updates };
    setSaving(true);
    setPreferences(next);
    try {
      const saved = await patch<UserNotificationPreferences>('/chats/preferences', updates);
      setPreferences({
        desktopNotificationsEnabled: saved.desktopNotificationsEnabled ?? next.desktopNotificationsEnabled,
        notificationSoundEnabled: saved.notificationSoundEnabled ?? next.notificationSoundEnabled,
        notificationSound: saved.notificationSound ?? next.notificationSound,
        notificationSoundVolume: saved.notificationSoundVolume ?? next.notificationSoundVolume,
        messageNotificationsEnabled: saved.messageNotificationsEnabled ?? next.messageNotificationsEnabled,
        sanctionNotificationsEnabled: saved.sanctionNotificationsEnabled ?? next.sanctionNotificationsEnabled,
      });
      notify('Benachrichtigungseinstellungen gespeichert.');
    } catch (e) {
      setPreferences(previous);
      notify((e as Error).message, true);
      throw e;
    } finally {
      setSaving(false);
    }
  }

  async function setSound(value: boolean) {
    await updatePreferences({ notificationSoundEnabled: value, messageSound: value });
  }

  return (
    <Context.Provider
      value={{
        inbox,
        error,
        sound: preferences.notificationSoundEnabled,
        saving,
        preferences,
        refresh,
        setSound,
        updatePreferences,
        incoming,
        rememberChannel,
      }}
    >
      {children}
    </Context.Provider>
  );
}
