import { afterEach, expect, it, vi } from 'vitest';
import {
  claimNotification,
  notificationTitle,
  playMessageTone,
} from '../client/src/services/message-notifications.js';
import type { ChatEvent } from '../shared/messenger.js';
afterEach(() => vi.unstubAllGlobals());
it('deduplicates per message across tabs/reloads without dropping out-of-order messages', async () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  let queue = Promise.resolve();
  vi.stubGlobal('navigator', {
    locks: {
      request: (_: string, action: () => boolean) => {
        const result = queue.then(action);
        queue = result.then(() => {});
        return result;
      },
    },
  });
  expect(
    await Promise.all([claimNotification('user', 'newer'), claimNotification('user', 'newer')]),
  ).toEqual([true, false]);
  expect(await claimNotification('user', 'older-other-chat')).toBe(true);
  expect(await claimNotification('user', 'older-other-chat')).toBe(false);
  expect(await claimNotification('other-user', 'newer')).toBe(true);
});
it('uses private notification titles without message content', () => {
  const event = { kind: 'DIRECT', authorName: 'Max', name: 'Verwaltung' } as ChatEvent;
  expect(notificationTitle(event)).toBe('Neue Nachricht von Max');
  expect(notificationTitle({ ...event, kind: 'GROUP' })).toBe('Neue Nachricht in Verwaltung');
});
it('respects autoplay suspension and creates one short quiet tone when unlocked', () => {
  const oscillator = {
    type: '',
    frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    disconnect: vi.fn(),
    onended: null,
  };
  const gain = {
    gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  oscillator.connect.mockReturnValue(gain);
  const context = {
    state: 'suspended',
    currentTime: 1,
    createOscillator: vi.fn(() => oscillator),
    createGain: vi.fn(() => gain),
  };
  playMessageTone(context as unknown as AudioContext);
  expect(context.createOscillator).not.toHaveBeenCalled();
  context.state = 'running';
  playMessageTone(context as unknown as AudioContext);
  expect(oscillator.start).toHaveBeenCalledTimes(1);
  expect(oscillator.stop).toHaveBeenCalledWith(1.23);
});
