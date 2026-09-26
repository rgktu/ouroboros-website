import type { ChatEvent } from '../../../shared/messenger';
import type { NotifyFn } from '../context/Toast';

export type NotificationSoundType = 'standard' | 'soft' | 'bell' | 'minimal' | 'digital' | 'custom';

export interface UserNotificationPreferences {
  messageSound?: boolean;
  desktopNotificationsEnabled: boolean;
  notificationSoundEnabled: boolean;
  notificationSound: NotificationSoundType;
  notificationSoundVolume: number;
  messageNotificationsEnabled: boolean;
  sanctionNotificationsEnabled: boolean;
  customSoundName?: string | null;
  customSoundVersion?: string | null;
}

// Persist IDs rather than a high-water mark: independent chat polls can arrive out of order.
export async function claimNotification(userId: string, eventId: string) {
  const key = `ouroboros:notification:${userId}`;
  const claim = () => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      const previous: string[] = Array.isArray(stored) ? stored : [];
      if (previous.includes(eventId)) return false;
      localStorage.setItem(key, JSON.stringify([...previous.slice(-999), eventId]));
    } catch {
      /* Private browsing can disable storage; the caller also keeps an in-memory cursor. */
    }
    return true;
  };
  return navigator.locks ? navigator.locks.request(key, claim) : claim();
}

export function notificationTitle(event: ChatEvent) {
  return event.kind === 'DIRECT'
    ? `Neue Nachricht von ${event.authorName}`
    : `Neue Nachricht in ${event.name}`;
}

export async function playNotificationTone(
  context: AudioContext,
  sound: NotificationSoundType = 'standard',
  volumePercent = 80,
) {
  if (volumePercent <= 0) return;
  if ((context.state as string) !== 'running') {
    try { await context.resume(); } catch { return; }
    if ((context.state as string) !== 'running') return;
  }

  // Master volume scaling: baseline gain was ~0.035, now scale up to ~0.35 at 100% so it is comfortably loud.
  const volumeMultiplier = Math.max(0, Math.min(100, volumePercent)) / 100;
  const masterGain = context.createGain();
  masterGain.gain.setValueAtTime(volumeMultiplier, context.currentTime);
  masterGain.connect(context.destination);

  const now = context.currentTime;

  switch (sound) {
    case 'soft': {
      // Warm, mellow double chime (sine wave, gentle attack and decay)
      const osc1 = context.createOscillator();
      const osc2 = context.createOscillator();
      const gain = context.createGain();

      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(523.25, now); // C5
      osc2.frequency.setValueAtTime(659.25, now + 0.08); // E5

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.04, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.015, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.035, now + 0.11);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(masterGain);

      osc1.start(now);
      osc1.stop(now + 0.12);
      osc2.start(now + 0.08);
      osc2.stop(now + 0.36);

      osc2.onended = () => {
        osc1.disconnect();
        osc2.disconnect();
        gain.disconnect();
        masterGain.disconnect();
      };
      break;
    }

    case 'bell': {
      // Crystalline bell chime with metallic partials
      const osc1 = context.createOscillator();
      const osc2 = context.createOscillator();
      const gain = context.createGain();

      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(880, now); // A5
      osc2.frequency.setValueAtTime(1760, now); // A6 overtone

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.045, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(masterGain);

      osc1.start(now);
      osc1.stop(now + 0.46);
      osc2.start(now);
      osc2.stop(now + 0.3);

      osc1.onended = () => {
        osc1.disconnect();
        osc2.disconnect();
        gain.disconnect();
        masterGain.disconnect();
      };
      break;
    }

    case 'minimal': {
      // Discrete, subtle wooden click / pop
      const osc = context.createOscillator();
      const gain = context.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(600, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.06);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.04, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

      osc.connect(gain).connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.09);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
        masterGain.disconnect();
      };
      break;
    }

    case 'digital': {
      // Techy electronic blip (dual pitch shift)
      const osc = context.createOscillator();
      const gain = context.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(987.77, now); // B5
      osc.frequency.setValueAtTime(1318.51, now + 0.05); // E6

      // Lowpass filter to keep it smooth and pleasant
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1800, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.025, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

      osc.connect(filter).connect(gain).connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.17);
      osc.onended = () => {
        osc.disconnect();
        filter.disconnect();
        gain.disconnect();
        masterGain.disconnect();
      };
      break;
    }

    case 'standard':
    default: {
      // Classic smooth upward glide
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(740, now);
      oscillator.frequency.exponentialRampToValueAtTime(980, now + 0.12);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.035, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      oscillator.connect(gain).connect(masterGain);
      oscillator.start(now);
      oscillator.stop(now + 0.23);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
        masterGain.disconnect();
      };
      break;
    }
  }
}

// Backward compatible alias
export const playMessageTone = (context: AudioContext) => playNotificationTone(context, 'standard');

let previewAudioContext: AudioContext | null = null;
const customBuffers = new WeakMap<AudioContext, { version: string; buffer: Promise<AudioBuffer> }>();
export async function playSelectedSound(context: AudioContext, sound: NotificationSoundType, volumePercent: number, version?: string | null) {
  if (volumePercent <= 0) return;
  if (sound !== 'custom' || !version) return playNotificationTone(context, sound === 'custom' ? 'standard' : sound, volumePercent);
  await context.resume();
  let cached = customBuffers.get(context);
  if (!cached || cached.version !== version) {
    const buffer = fetch(`/api/chats/preferences/sound/file?v=${encodeURIComponent(version)}`, { credentials: 'include' })
      .then(async (response) => { if (!response.ok) throw new Error('Eigener Sound konnte nicht geladen werden.'); return context.decodeAudioData(await response.arrayBuffer()); });
    cached = { version, buffer }; customBuffers.set(context, cached);
  }
  let buffer: AudioBuffer;
  try { buffer = await cached.buffer; } catch (error) { customBuffers.delete(context); throw error; }
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  gain.gain.setValueAtTime(Math.max(0, Math.min(100, volumePercent)) / 100, context.currentTime);
  source.connect(gain).connect(context.destination);
  source.onended = () => { source.disconnect(); gain.disconnect(); };
  source.start();
  source.stop(context.currentTime + Math.min(buffer.duration, 10));
}
export async function previewSound(sound: NotificationSoundType, volumePercent = 80, version?: string | null) {
  if (!previewAudioContext && 'AudioContext' in window) {
    previewAudioContext = new AudioContext();
  }
  if (!previewAudioContext) return;
  await playSelectedSound(previewAudioContext, sound, volumePercent, version);
}

export function deliverNotification(options: {
  preferences: UserNotificationPreferences; notify: NotifyFn; audio?: AudioContext | null;
  kind: 'message' | 'sanction' | 'info'; title: string; body: string; tag: string;
  icon?: string; onClick?: () => void;
}) {
  const { preferences, notify, kind, title, body, tag, icon, onClick } = options;
  notify({ kind, title, subtitle: body, duration: 8000, onClick });
  // Playback and native permission failures must never suppress the internal popup.
  if (preferences.notificationSoundEnabled) {
    const play = options.audio
      ? playSelectedSound(options.audio, preferences.notificationSound, preferences.notificationSoundVolume, preferences.customSoundVersion)
      : previewSound(preferences.notificationSound, preferences.notificationSoundVolume, preferences.customSoundVersion);
    void play.catch(() => {});
  }
  if (preferences.desktopNotificationsEnabled) void sendDesktopNotification({ title: 'OUROBOROS VERWALTUNG', body: `${title}\n${body}`, tag, icon, onClick });
}

// Environment detection: Check if running inside Tauri native desktop app
export function isTauriEnv(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    '__TAURI_INTERNALS__' in window ||
    '__TAURI__' in window ||
    (window as unknown as { isTauri?: boolean }).isTauri,
  );
}

export interface DesktopNotificationOptions {
  title: string;
  body?: string;
  tag?: string;
  icon?: string;
  onClick?: () => void;
}

export async function sendDesktopNotification(options: DesktopNotificationOptions): Promise<void> {
  // If running inside Tauri desktop app:
  if (isTauriEnv()) {
    try {
      const win = window as unknown as {
        __TAURI_INTERNALS__?: { invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> };
        __TAURI__?: {
          notification?: {
            isPermissionGranted?: () => Promise<boolean>;
            requestPermission?: () => Promise<string>;
            sendNotification?: (options: { title: string; body?: string; silent?: boolean }) => Promise<void>;
          };
          core?: {
            invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
          };
        };
      };

      const tauriNotification = win.__TAURI__?.notification;
      if (tauriNotification?.sendNotification) {
        let granted = true;
        if (tauriNotification.isPermissionGranted) {
          granted = await tauriNotification.isPermissionGranted();
          if (!granted && tauriNotification.requestPermission) {
            const res = await tauriNotification.requestPermission();
            granted = res === 'granted';
          }
        }
        if (granted) {
          await tauriNotification.sendNotification({
            title: options.title,
            body: options.body,
            silent: true,
          });
          return;
        }
      } else if (win.__TAURI__?.core?.invoke || win.__TAURI_INTERNALS__?.invoke) {
        // Try invoking plugin notification command if exposed
        try {
          const invoke = win.__TAURI__?.core?.invoke ?? win.__TAURI_INTERNALS__!.invoke!;
          if (!(await invoke('plugin:notification|is_permission_granted'))) {
            if ((await invoke('plugin:notification|request_permission')) !== 'granted') return;
          }
          await invoke('plugin:notification|notify', {
            options: {
              title: options.title,
              body: options.body,
              silent: true,
            },
          });
          return;
        } catch {
          /* Native bridge unavailable: retain the internal popup and app sound. */
        }
      }
    } catch {
      /* Native notifications may be unavailable or blocked. */
    }
    return;
  }

  // Browser Notification API
  if (
    'Notification' in window &&
    Notification.permission === 'granted'
  ) {
    try {
      const notification = new Notification(options.title, {
        body: options.body,
        tag: options.tag,
        icon: options.icon,
        silent: true,
      });
      if (options.onClick) {
        notification.onclick = () => {
          window.focus();
          options.onClick?.();
          notification.close();
        };
      }
    } catch {
      /* Mobile / unsupported environments */
    }
  }
}
