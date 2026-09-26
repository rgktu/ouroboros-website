import { afterEach, expect, it, vi } from 'vitest';
import {
  claimNotification,
  notificationTitle,
  playMessageTone,
  playSelectedSound,
  deliverNotification,
  sendDesktopNotification,
  type UserNotificationPreferences,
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
it('resumes audio before playing the same notification tone', async () => {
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
    resume: vi.fn(async () => { context.state = 'running'; }),
    currentTime: 1,
    createOscillator: vi.fn(() => oscillator),
    createGain: vi.fn(() => gain),
  };
  await playMessageTone(context as unknown as AudioContext);
  expect(context.resume).toHaveBeenCalledOnce();
  expect(oscillator.start).toHaveBeenCalledTimes(1);
  expect(oscillator.stop).toHaveBeenCalledWith(1.23);
});

const notificationPreferences: UserNotificationPreferences = {
  desktopNotificationsEnabled: true, notificationSoundEnabled: true,
  notificationSound: 'custom', notificationSoundVolume: 20,
  customSoundVersion: 'personal-sound', messageNotificationsEnabled: true, sanctionNotificationsEnabled: true,
};
it('test/message/sanction popup and custom audio remain independent of blocked desktop permission', async () => {
  const gain = { gain: { setValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() };
  const source = { buffer: null, connect: vi.fn(() => gain), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn(), onended: null };
  const context = { resume: vi.fn(async () => {}), decodeAudioData: vi.fn(async () => ({ duration: 1 })), createBufferSource: vi.fn(() => source), createGain: vi.fn(() => gain), currentTime: 0, destination: {} };
  const desktop = vi.fn(); Object.assign(desktop, { permission: 'denied' });
  vi.stubGlobal('window', { Notification: desktop }); vi.stubGlobal('Notification', desktop);
  const fetcher = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(2) })); vi.stubGlobal('fetch', fetcher);
  const notify = vi.fn();
  for (const kind of ['info', 'message', 'sanction'] as const) {
    deliverNotification({ preferences: notificationPreferences, notify, audio: context as unknown as AudioContext, kind, title: 'Test', body: 'Inhalt', tag: kind });
  }
  await vi.waitFor(() => expect(source.start).toHaveBeenCalledTimes(3));
  expect(notify).toHaveBeenCalledTimes(3); expect(desktop).not.toHaveBeenCalled();
  expect(fetcher).toHaveBeenCalledOnce();
  expect(gain.gain.setValueAtTime).toHaveBeenCalledWith(0.2, 0);
  await playSelectedSound(context as unknown as AudioContext, 'custom', 100, 'personal-sound');
  expect(gain.gain.setValueAtTime).toHaveBeenLastCalledWith(1, 0);
});
it('uses native Tauri only, including when native permission is denied', async () => {
  const desktop = vi.fn(); Object.assign(desktop, { permission: 'granted' });
  const native = vi.fn(async () => {});
  const permission = vi.fn(async () => true);
  vi.stubGlobal('Notification', desktop);
  vi.stubGlobal('window', { Notification: desktop, __TAURI__: { notification: { isPermissionGranted: permission, sendNotification: native } } });
  await sendDesktopNotification({ title: 'Test', body: 'Inhalt' });
  expect(native).toHaveBeenCalledExactlyOnceWith({ title: 'Test', body: 'Inhalt', silent: true });
  permission.mockResolvedValue(false);
  await sendDesktopNotification({ title: 'Test' });
  expect(native).toHaveBeenCalledOnce(); expect(desktop).not.toHaveBeenCalled();
});
it('shows one browser desktop notification even while the settings page is focused', async () => {
  const desktop = vi.fn(); Object.assign(desktop, { permission: 'granted' });
  vi.stubGlobal('Notification', desktop); vi.stubGlobal('window', { Notification: desktop });
  await sendDesktopNotification({ title: 'Test', body: 'Inhalt' });
  expect(desktop).toHaveBeenCalledOnce();
  expect(desktop).toHaveBeenCalledWith('Test', expect.objectContaining({ silent: true }));
});
