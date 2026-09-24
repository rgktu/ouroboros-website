import type { ChatEvent } from '../../../shared/messenger';

export type NotificationSoundType = 'standard' | 'soft' | 'bell' | 'minimal' | 'digital';

export interface UserNotificationPreferences {
  messageSound?: boolean;
  desktopNotificationsEnabled: boolean;
  notificationSoundEnabled: boolean;
  notificationSound: NotificationSoundType;
  messageNotificationsEnabled: boolean;
  sanctionNotificationsEnabled: boolean;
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

export function playNotificationTone(
  context: AudioContext,
  sound: NotificationSoundType = 'standard',
) {
  if ((context.state as string) !== 'running') {
    void context.resume().catch(() => {});
    if ((context.state as string) !== 'running') return;
  }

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
      gain.connect(context.destination);

      osc1.start(now);
      osc1.stop(now + 0.12);
      osc2.start(now + 0.08);
      osc2.stop(now + 0.36);

      osc2.onended = () => {
        osc1.disconnect();
        osc2.disconnect();
        gain.disconnect();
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
      gain.connect(context.destination);

      osc1.start(now);
      osc1.stop(now + 0.46);
      osc2.start(now);
      osc2.stop(now + 0.3);

      osc1.onended = () => {
        osc1.disconnect();
        osc2.disconnect();
        gain.disconnect();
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

      osc.connect(gain).connect(context.destination);
      osc.start(now);
      osc.stop(now + 0.09);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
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

      osc.connect(filter).connect(gain).connect(context.destination);
      osc.start(now);
      osc.stop(now + 0.17);
      osc.onended = () => {
        osc.disconnect();
        filter.disconnect();
        gain.disconnect();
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
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.23);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
      break;
    }
  }
}

// Backward compatible alias
export const playMessageTone = (context: AudioContext) => playNotificationTone(context, 'standard');

let previewAudioContext: AudioContext | null = null;
export function previewSound(sound: NotificationSoundType) {
  if (!previewAudioContext && 'AudioContext' in window) {
    previewAudioContext = new AudioContext();
  }
  if (!previewAudioContext) return;
  void previewAudioContext.resume().then(() => {
    if (previewAudioContext) playNotificationTone(previewAudioContext, sound);
  });
}
