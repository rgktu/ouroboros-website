import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const origin = 'http://localhost:3101';
const password = 'Messenger-Browser-Password!';
const members: Record<number, string> = {};
test.describe.configure({ mode: 'serial' });
async function login(page: Page, rank: number) {
  await page.goto('/');
  await page.getByLabel('IC-Name', { exact: true }).fill(`Messenger Browser ${rank}`);
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
}
async function post(context: APIRequestContext, path: string, data: object) {
  const me = await (await context.get('/api/auth/me')).json();
  return context.post(`/api/${path}`, {
    headers: { Origin: origin, 'X-CSRF-Token': me.csrfToken },
    data,
  });
}
test.beforeAll(async () => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('Unsafe database');
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const { db } = await import('../../server/src/database/client.js');
  const { hashPassword } = await import('../../server/src/auth/password.js');
  const passwordHash = await hashPassword(password);
  for (const rankId of [1, 8, 10, 12]) {
    const user = await db.user.create({
      data: {
        icName: `Messenger Browser ${rankId}`,
        normalizedName: `messenger browser ${rankId}`,
        rankId,
        passwordHash,
        mustChangePassword: false,
      },
    });
    members[rankId] = (
      await db.member.create({
        data: {
          name: user.icName,
          userId: user.id,
          rank: rankId,
          notes: 'Hidden account information',
        },
      })
    ).id;
  }
  await db.member.create({ data: { name: 'Directory no account' } });
  await db.$disconnect();
  await mkdir('.runtime/screenshots', { recursive: true });
});

for (const rank of [1, 8, 10, 12])
  test(`rank ${rank}: public directory and permitted group UI`, async ({ page }) => {
    await login(page, rank);
    await page.goto('/member-info/members');
    await expect(page.getByRole('heading', { name: 'Mitglieder', exact: true })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: 'Directory no account' })).toContainText(
      'Kein Konto verknüpft',
    );
    await expect(page.getByText('Hidden account information')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Neuer Eintrag|Bearbeiten/ })).toHaveCount(0);
    await page.goto('/messages');
    const chats = page.getByRole('navigation', { name: 'Chats' });
    await expect(chats.getByRole('link', { name: /^# Allgemein/ })).toBeVisible();
    await expect(chats.getByRole('link', { name: /^# Verwaltung/ })).toHaveCount(rank >= 8 ? 1 : 0);
    await expect(chats.getByRole('link', { name: /^# Leadership/ })).toHaveCount(
      rank >= 10 ? 1 : 0,
    );
    await expect(chats.getByRole('link', { name: /Routenverwaltung|Sanktionen/ })).toHaveCount(0);
    if (rank >= 8) {
      await page.goto('/warden');
      await expect(page.getByRole('link', { name: /Routenordnung|Kleiderordnung/ })).toHaveCount(0);
    }
  });

test('all five forms open cleanly with Vercel query metadata and save optional empty fields', async ({
  page,
}) => {
  const failures: string[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/api/options/') && response.status() !== 200)
      failures.push(response.url());
  });
  await page.route('**/api/options/**', async (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set('path', url.pathname.slice('/api/'.length));
    await route.continue({ url: url.toString() });
  });
  await login(page, 12);
  for (const [key, label] of [
    ['members', 'IC-Name'],
    ['families', 'Familienname'],
    ['civilians', 'Name'],
    ['contributions', ''],
    ['sanctions', ''],
  ]) {
    await page.goto(`/${key}`);
    await page
      .getByRole('button', {
        name: key === 'sanctions' ? 'Sanktion' : 'Neuer Eintrag',
        exact: true,
      })
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('option', { name: 'Wird geladen …' })).toHaveCount(0);
    await expect(dialog.locator('.form-error')).toHaveCount(0);
    await expect(dialog.getByText('Bitte die Eingaben prüfen.')).toHaveCount(0);
    if (label) await dialog.getByLabel(label, { exact: true }).fill(`Optional ${key}`);
    if (key === 'contributions') {
      await dialog.getByLabel('Mitglied', { exact: true }).selectOption(members[1]);
      await dialog.getByLabel('Kalenderwoche', { exact: true }).fill('31');
      await dialog.getByLabel('Jahr', { exact: true }).fill('2026');
    }
    if (key === 'sanctions') {
      await dialog.getByLabel('Person', { exact: true }).selectOption(members[1]);
      await dialog.getByLabel('Grund', { exact: true }).fill('Browser validation');
    }
    const saved = page.waitForResponse(
      (r) => r.url().endsWith(`/api/${key}`) && r.request().method() === 'POST',
    );
    await dialog
      .getByRole('button', {
        name: key === 'sanctions' ? 'Sanktion speichern' : 'Speichern',
        exact: true,
      })
      .click();
    expect((await saved).status()).toBe(201);
    await expect(dialog).toHaveCount(0);
  }
  expect(failures).toEqual([]);
});

test('bilateral DM text, safe rendering, images/lightbox, real MediaRecorder and mobile layout', async ({
  page,
  browser,
}) => {
  await login(page, 1);
  await page.goto('/member-info/members');
  await page
    .getByRole('row')
    .filter({ hasText: 'Messenger Browser 8' })
    .getByRole('button', { name: 'Nachricht senden' })
    .click();
  await expect(page.locator('.chat-thread h2')).toHaveText('Messenger Browser 8');
  const conversation = page.url().split('/').at(-1)!;
  await page.getByLabel('Nachricht', { exact: true }).fill('<img src=x onerror=alert(1)> Real DM');
  await page.getByRole('button', { name: 'Senden', exact: true }).click();
  await expect(
    page
      .locator('.chat-messages')
      .getByText('<img src=x onerror=alert(1)> Real DM', { exact: true }),
  ).toBeVisible();
  expect(await page.locator('.chat-messages img').count()).toBe(0);
  const context = await browser.newContext({ baseURL: origin });
  const peer = await context.newPage();
  await login(peer, 8);
  await peer.goto('/messages');
  const link = peer
    .getByRole('navigation', { name: 'Chats' })
    .getByRole('link', { name: /Messenger Browser 1/ });
  await expect(link.locator('.unread-badge')).toContainText('1');
  await link.click();
  await expect(
    peer
      .locator('.chat-messages')
      .getByText('<img src=x onerror=alert(1)> Real DM', { exact: true }),
  ).toBeVisible();
  await expect
    .poll(
      async () =>
        (await (await context.request.get('/api/chats/inbox')).json()).items.find(
          (c: { id: string }) => c.id === conversation,
        ).unread,
    )
    .toBe(0);
  await peer.getByLabel('Nachricht', { exact: true }).fill('Antwort im selben privaten Chat');
  await peer.getByRole('button', { name: 'Senden', exact: true }).click();
  await page.bringToFront();
  await expect(
    page.locator('.chat-messages').getByText('Antwort im selben privaten Chat', { exact: true }),
  ).toBeVisible({ timeout: 12000 });
  const image = await sharp({
    create: { width: 300, height: 180, channels: 3, background: '#c6aa70' },
  })
    .png()
    .toBuffer();
  await page
    .getByLabel('Chat-Anhang', { exact: true })
    .setInputFiles({ name: 'dm-image.png', mimeType: 'image/png', buffer: image });
  await page.getByRole('button', { name: 'Senden', exact: true }).click();
  await page.getByRole('button', { name: 'dm-image.png vergrößern' }).click();
  await expect(page.getByRole('dialog', { name: 'Bildbetrachter' })).toBeVisible();
  await page.getByRole('button', { name: 'Vergrößern', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('150 %')).toBeVisible();
  await page.keyboard.press('Escape');
  // Use the browser's real MediaRecorder with a synthetic microphone stream.
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      const source = context.createOscillator();
      const destination = context.createMediaStreamDestination();
      source.connect(destination);
      source.start();
      await context.resume();
      destination.stream.getTracks().forEach((track) => {
        const stop = track.stop.bind(track);
        track.stop = () => {
          stop();
          source.stop();
          void context.close();
        };
      });
      return destination.stream;
    };
  });
  await page.getByRole('button', { name: 'Audio aufnehmen' }).click();
  await expect(page.getByRole('button', { name: /Aufnahme stoppen \(1s\)/ })).toBeVisible();
  await page.getByRole('button', { name: /Aufnahme stoppen/ }).click();
  await expect(page.getByLabel('Aufnahme-Vorschau')).toBeVisible();
  const sent = page.waitForResponse(
    (r) => r.url().includes('/messages') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Senden', exact: true }).click();
  const recorded = await sent;
  expect(recorded.status()).toBe(201);
  const recordedMessage = await recorded.json();
  const player = page.locator('.chat-messages audio');
  await expect(player).toHaveCount(1);
  await expect
    .poll(() => player.evaluate((el: HTMLAudioElement) => el.readyState))
    .toBeGreaterThan(0);
  expect(await player.evaluate((el: HTMLAudioElement) => el.autoplay)).toBe(false);
  await player.evaluate((el: HTMLAudioElement) => el.play());
  await expect
    .poll(() => player.evaluate((el: HTMLAudioElement) => el.currentTime))
    .toBeGreaterThan(0);
  const download = await page.request.get(
    `/api/chats/attachments/${recordedMessage.attachment.id}/file`,
  );
  expect(download.ok()).toBe(true);
  await page
    .getByLabel('Chat-Anhang', { exact: true })
    .setInputFiles({
      name: 'uploaded-audio.webm',
      mimeType: 'audio/webm',
      buffer: await download.body(),
    });
  await page.getByLabel('Nachricht', { exact: true }).fill('Audio aus Datei');
  await page.getByRole('button', { name: 'Senden', exact: true }).click();
  await expect(page.locator('.chat-messages audio')).toHaveCount(2);
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Denied', 'NotAllowedError');
    };
  });
  await page.getByRole('button', { name: 'Audio aufnehmen' }).click();
  await expect(page.getByRole('alert')).toContainText('Mikrofonzugriff wurde nicht erlaubt');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: '.runtime/screenshots/messenger-desktop.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({
    path: '.runtime/screenshots/messenger-mobile.png',
    fullPage: true,
    animations: 'disabled',
  });
  await context.close();
});

test('new-message notifications are explicit, private, deduplicated and silent for old/own messages', async ({
  page,
  browser,
}) => {
  await page.addInitScript(() => {
    const state = {
      tones: 0,
      permissionRequests: 0,
      notifications: [] as string[],
      unfocused: false,
    };
    Object.assign(window, { messengerTest: state });
    Object.defineProperty(document, 'hasFocus', { value: () => !state.unfocused });
    const original = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      state.tones++;
      return original.call(this);
    };
    class FakeNotification {
      static permission = 'default';
      onclick: (() => void) | null = null;
      constructor(title: string) {
        state.notifications.push(title);
      }
      static async requestPermission() {
        state.permissionRequests++;
        this.permission = 'granted';
        return 'granted';
      }
      close() {}
    }
    Object.defineProperty(window, 'Notification', { value: FakeNotification });
  });
  const stats = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            messengerTest: { tones: number; permissionRequests: number; notifications: string[] };
          }
        ).messengerTest,
    );
  await login(page, 1);
  await page.goto('/messages/general');
  await expect(page.getByLabel('Nachricht', { exact: true })).toBeVisible();
  await page.getByText('Benachrichtigungen', { exact: true }).click();
  await expect(page.getByLabel('Nachrichtenton', { exact: true })).toBeChecked();
  expect(await stats()).toMatchObject({ tones: 0, permissionRequests: 0, notifications: [] });
  await page.getByRole('button', { name: 'Desktop-Benachrichtigungen aktivieren' }).click();
  expect((await stats()).permissionRequests).toBe(1);
  await page.getByLabel('Nachricht', { exact: true }).fill('Eigene Nachricht ohne Ton');
  await page.getByRole('button', { name: 'Senden', exact: true }).click();
  await expect(
    page.locator('.chat-messages').getByText('Eigene Nachricht ohne Ton', { exact: true }),
  ).toBeVisible();
  expect((await stats()).tones).toBe(0);
  const context = await browser.newContext({ baseURL: origin });
  await context.request.post('/api/auth/login', {
    headers: { Origin: origin },
    data: { icName: 'Messenger Browser 8', password },
  });
  await page.evaluate(() => {
    (window as unknown as { messengerTest: { unfocused: boolean } }).messengerTest.unfocused = true;
  });
  const sent = await post(context.request, 'chats/general/messages', {
    content: 'PRIVATE CONTENT NEVER IN DESKTOP TITLE',
  });
  expect(sent.status()).toBe(201);
  await expect.poll(async () => (await stats()).tones, { timeout: 12000 }).toBe(1);
  expect((await stats()).notifications).toEqual(['Neue Nachricht in Allgemein']);
  // Both the thread and global poll see this message; a second poll must remain silent.
  const nextPoll = page.waitForResponse((r) => r.url().includes('/chats/events?after='));
  await nextPoll;
  expect((await stats()).tones).toBe(1);
  await page.getByLabel('Nachrichtenton', { exact: true }).uncheck();
  await expect
    .poll(
      async () => (await (await page.request.get('/api/chats/preferences')).json()).messageSound,
    )
    .toBe(false);
  await post(context.request, 'chats/general/messages', { content: 'Silent incoming' });
  await expect.poll(async () => (await stats()).notifications.length, { timeout: 12000 }).toBe(2);
  expect((await stats()).tones).toBe(1);
  await page.reload();
  await expect(page.getByLabel('Nachricht', { exact: true })).toBeVisible();
  expect(await stats()).toMatchObject({ tones: 0, permissionRequests: 0, notifications: [] });
  await context.close();
});
