import type { ChatEvent } from '../../../shared/messenger';

// Persist IDs rather than a high-water mark: independent chat polls can arrive out of order.
export async function claimNotification(userId: string, messageId: string) {
  const key = `ouroboros:notification:${userId}`;
  const claim = () => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      const previous: string[] = Array.isArray(stored) ? stored : [];
      if (previous.includes(messageId)) return false;
      localStorage.setItem(key, JSON.stringify([...previous.slice(-999), messageId]));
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

export function playMessageTone(context: AudioContext) {
  if (context.state !== 'running') return;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(740, context.currentTime);
  oscillator.frequency.exponentialRampToValueAtTime(980, context.currentTime + 0.12);
  gain.gain.setValueAtTime(0.0001, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.035, context.currentTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.22);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.23);
  oscillator.onended = () => {
    oscillator.disconnect();
    gain.disconnect();
  };
}
