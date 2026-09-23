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
import type { ChatEvent, ChatEvents, ChatInbox } from '../../../shared/messenger';
import { useAuth } from './Auth';
import { useToast } from './Toast';
import { api, patch } from '../services/api';
import {
  claimNotification,
  notificationTitle,
  playMessageTone,
} from '../services/message-notifications';
import logo from '../assets/logo.png';

interface MessengerState {
  inbox: ChatInbox | null;
  error: string;
  sound: boolean;
  saving: boolean;
  refresh: () => Promise<void>;
  setSound: (value: boolean) => Promise<void>;
  incoming: (events: ChatEvent[]) => Promise<void>;
}
const Context = createContext<MessengerState | null>(null);
export const useMessenger = () => useContext(Context)!;
export function MessengerProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const mustChangePassword = user?.mustChangePassword;
  const notify = useToast();
  const navigate = useNavigate();
  const [inbox, setInbox] = useState<ChatInbox | null>(null);
  const [error, setError] = useState('');
  const [sound, setSoundValue] = useState(true);
  const [saving, setSaving] = useState(false);
  const soundRef = useRef(true);
  const audio = useRef<AudioContext | null>(null);
  const seen = useRef(0);
  const known = useRef(new Set<string>());
  const ready = useRef(false);
  const sync = useRef<() => Promise<void>>(async () => {});
  const refresh = useCallback(async () => {
    const result = await api<ChatInbox>('/chats/inbox');
    setInbox(result);
    setError('');
  }, []);
  const incoming = useCallback(
    async (events: ChatEvent[]) => {
      if (!userId || !ready.current) return;
      for (const event of [...events].sort((a, b) => a.sequence - b.sequence)) {
        if (event.sequence <= seen.current || known.current.has(event.id)) continue;
        known.current.add(event.id);
        if (!(await claimNotification(userId, event.id))) continue;
        if (soundRef.current && audio.current) playMessageTone(audio.current);
        if (
          'Notification' in window &&
          Notification.permission === 'granted' &&
          (document.hidden || !document.hasFocus())
        ) {
          try {
            const notification = new Notification(notificationTitle(event), {
              tag: event.id,
              icon: logo,
            });
            notification.onclick = () => {
              window.focus();
              navigate(
                `/messages/${event.kind === 'DIRECT' ? event.channelId : event.channelKey.toLowerCase()}`,
              );
              notification.close();
            };
          } catch {
            /* Some mobile browsers expose Notification but only support service workers. */
          }
        }
      }
    },
    [userId, navigate],
  );
  useEffect(() => {
    if (!userId || mustChangePassword) return;
    const controller = new AbortController();
    let busy = false;
    let cursor: number | undefined;
    let timer: number;
    ready.current = false;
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
        const result = await api<ChatInbox>('/chats/inbox', { signal: controller.signal });
        if (controller.signal.aborted) return;
        setInbox(result);
        setError('');
        for (let batch = 0; batch < 4; batch++) {
          const events = await api<ChatEvents>(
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
      if (!controller.signal.aborted) timer = window.setTimeout(poll, 5000);
    };
    void api<{ messageSound: boolean }>('/chats/preferences', { signal: controller.signal })
      .then((p) => {
        if (!controller.signal.aborted) {
          setSoundValue(p.messageSound);
          soundRef.current = p.messageSound;
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) void poll();
      });
    const focus = () => {
      if (!document.hidden) void sync.current();
    };
    document.addEventListener('visibilitychange', focus);
    return () => {
      controller.abort();
      clearTimeout(timer);
      ready.current = false;
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
      document.removeEventListener('visibilitychange', focus);
      void audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, [userId, mustChangePassword, incoming]);
  async function setSound(value: boolean) {
    if (saving) return;
    const previous = soundRef.current;
    setSaving(true);
    setSoundValue(value);
    soundRef.current = value;
    try {
      await patch('/chats/preferences', { messageSound: value });
      setSoundValue(value);
      soundRef.current = value;
      notify('Nachrichtenton gespeichert.');
    } catch (e) {
      setSoundValue(previous);
      soundRef.current = previous;
      notify((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Context.Provider value={{ inbox, error, sound, saving, refresh, setSound, incoming }}>
      {children}
    </Context.Provider>
  );
}
