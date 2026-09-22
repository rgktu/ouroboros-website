import { test, expect, request, type Page, type APIRequestContext } from '@playwright/test';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

test.describe.configure({ mode: 'serial' });
const origin = 'http://localhost:3101';
const password = 'Focused-Browser-Password-2026!';
let admin: APIRequestContext;
let csrf = '';
async function login(page: Page, name = 'Browser Warden') {
  await page.goto('/');
  await page.getByLabel('IC-Name', { exact: true }).fill(name);
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
}
async function create(path: string, data: object) {
  const response = await admin.post(`/api/${path}`, {
    headers: { Origin: origin, 'X-CSRF-Token': csrf },
    data,
  });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}
test.beforeAll(async () => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('Unsafe test database');
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const { db } = await import('../../server/src/database/client.js');
  const { hashPassword } = await import('../../server/src/auth/password.js');
  await db.user.create({
    data: {
      icName: 'Browser Patron',
      normalizedName: 'browser patron',
      rankId: 12,
      passwordHash: await hashPassword(password),
      mustChangePassword: false,
    },
  });
  await db.$disconnect();
  admin = await request.newContext({ baseURL: origin });
  const login = await admin.post('/api/auth/login', {
    headers: { Origin: origin },
    data: { icName: 'Browser Patron', password },
  });
  csrf = (await login.json()).csrfToken;
  expect(login.ok()).toBe(true);
  for (const [icName, rank] of [
    ['Browser Member', 3],
    ['Browser Warden', 8],
  ] as const) {
    const account = await create('users', { icName, rank });
    const context = await request.newContext({ baseURL: origin });
    const session = await context.post('/api/auth/login', {
      headers: { Origin: origin },
      data: { icName, password: account.initialPassword },
    });
    const change = await context.post('/api/auth/change-password', {
      headers: { Origin: origin, 'X-CSRF-Token': (await session.json()).csrfToken },
      data: { currentPassword: account.initialPassword, newPassword: password },
    });
    expect(change.ok()).toBe(true);
    await context.dispose();
  }
  await create('routes', { name: 'Hafenroute', location: 'Hafen' });
  await create('money-tasks', { name: 'Fachfremde Zahlungsaufgabe' });
  await create('sanction-catalog', {
    name: 'Abgabe fehlt',
    amount: 50000,
    notes: 'Geheime Katalognotiz',
  });
  for (let i = 0; i < 55; i++)
    await create('chats/general/messages', { content: `Verlauf Nachricht ${i}` });
  await mkdir('.runtime/screenshots', { recursive: true });
});
test.afterAll(async () => {
  await admin?.dispose();
});

test('route overview contains only Warden information and activity', async ({ page }) => {
  await login(page);
  await page.goto('/warden');
  const main = page.locator('main');
  await expect(main.getByRole('heading', { name: 'Routenverwaltung', exact: true })).toBeVisible();
  await expect(main.getByText('Aktive Routen', { exact: true })).toBeVisible();
  await expect(main.getByText('Offene Sanktionen')).toHaveCount(0);
  await expect(main.getByText('Offene Wochenabgaben')).toHaveCount(0);
  await expect(main.getByText('Fachfremde Zahlungsaufgabe', { exact: false })).toHaveCount(0);
  await expect(main.getByRole('heading', { name: 'Zuletzt bearbeitete Routen' })).toBeVisible();
  await expect(main.getByRole('link', { name: /Hafenroute/ })).toBeVisible();
});

test('chat navigation, send, polling, history, persistence and rank restrictions', async ({
  page,
  browser,
}) => {
  await login(page, 'Browser Member');
  await page.getByRole('button', { name: 'Nachrichten', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Chats' }).getByRole('link')).toHaveCount(1);
  const messages = page.locator('.chat-messages');
  await expect(messages.getByText('Verlauf Nachricht 54', { exact: true })).toBeVisible();
  expect(
    await messages.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight),
  ).toBeLessThan(5);
  await expect(messages.getByText('Verlauf Nachricht 0', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ältere Nachrichten laden' }).click();
  await expect(messages.getByText('Verlauf Nachricht 0', { exact: true })).toHaveCount(1);
  await page.getByLabel('Nachricht', { exact: true }).fill('Hallo Familie!');
  await page.getByRole('button', { name: 'Senden', exact: true }).click();
  await expect(messages.getByText('Hallo Familie!', { exact: true })).toBeVisible();
  expect(
    await messages.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight),
  ).toBeLessThan(5);
  const context = await browser.newContext({ baseURL: origin });
  const warden = await context.newPage();
  await login(warden);
  await warden.goto('/messages');
  await expect(warden.getByRole('navigation', { name: 'Chats' }).getByRole('link')).toHaveCount(4);
  await expect(
    warden.getByRole('navigation', { name: 'Chats' }).getByText('# Leadership'),
  ).toHaveCount(0);
  await warden.getByLabel('Nachricht', { exact: true }).fill('Antwort der Leitung');
  await warden.getByRole('button', { name: 'Senden', exact: true }).click();
  await expect(messages.getByText('Antwort der Leitung', { exact: true })).toBeVisible({
    timeout: 12000,
  });
  await page.reload();
  await expect(messages.getByText('Hallo Familie!', { exact: true })).toBeVisible();
  await page.goto('/messages/leadership');
  await expect(page.getByRole('alert')).toContainText('Kein Zugriff');
  await context.close();
  await page.goto('/messages');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({
    path: '.runtime/screenshots/chat-mobile.png',
    fullPage: true,
    animations: 'disabled',
  });
});

test('member portal rules, vehicles, properties, shared images and concept link', async ({
  page,
}) => {
  await login(page);
  await page.getByRole('button', { name: 'Mitgliederbereich', exact: true }).click();
  await expect(page.locator('.info-cards').getByRole('link')).toHaveCount(5);
  await page
    .locator('.info-cards')
    .getByRole('link', { name: /Regelwerk/ })
    .click();
  await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Titel', { exact: true }).fill('Respekt');
  await dialog
    .getByLabel('Regeltext', { exact: true })
    .fill('Wir gehen respektvoll miteinander um.');
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Respekt', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Regeltext', { exact: true })
    .fill('Respekt und Loyalität.');
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByText('Respekt und Loyalität.', { exact: true })).toBeVisible();
  const image = await sharp({
    create: { width: 600, height: 350, channels: 3, background: '#bfa36a' },
  })
    .png()
    .toBuffer();
  for (const section of ['vehicles', 'properties']) {
    await page.goto(`/member-info/${section}`);
    await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    dialog = page.getByRole('dialog');
    await dialog
      .getByLabel(section === 'vehicles' ? 'Fahrzeugname' : 'Name', { exact: true })
      .fill(section === 'vehicles' ? 'Schafter V12' : 'Hauptanwesen');
    await dialog
      .getByLabel(section === 'vehicles' ? 'Modell' : 'Standort', { exact: true })
      .fill(section === 'vehicles' ? 'Schafter' : 'Vinewood');
    await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(
      page.getByRole('heading', {
        name: section === 'vehicles' ? 'Schafter V12' : 'Hauptanwesen',
        exact: true,
      }),
    ).toBeVisible();
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: `${section}.png`, mimeType: 'image/png', buffer: image });
    await page.getByRole('button', { name: `${section}.png vergrößern` }).click();
    await expect(page.getByRole('dialog', { name: 'Bildbetrachter' })).toBeVisible();
    await page.getByRole('button', { name: 'Vergrößern', exact: true }).click();
    await expect(page.getByRole('dialog').getByText('150 %')).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await page.goto('/member-info/concept');
  await page.getByRole('button', { name: 'Konzept hinterlegen' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Titel', { exact: true }).fill('Ouroboros Konzept');
  await dialog.getByLabel('Link zum Konzept', { exact: true }).fill('https://example.org/concept');
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  const link = page.getByRole('link', { name: 'Konzept öffnen' });
  await expect(link).toHaveAttribute('href', 'https://example.org/concept');
  await expect(link).toHaveAttribute('target', '_blank');
  await page
    .context()
    .route('https://example.org/**', (route) =>
      route.fulfill({ body: 'Konzept-Testziel', contentType: 'text/plain' }),
    );
  const opened = page.waitForEvent('popup');
  await link.click();
  const popup = await opened;
  await expect(popup).toHaveURL('https://example.org/concept');
  await popup.close();
  await page.screenshot({
    path: '.runtime/screenshots/member-concept.png',
    fullPage: true,
    animations: 'disabled',
  });
});

test('low ranks read official information without edit, archive or upload controls', async ({
  page,
}) => {
  await login(page, 'Browser Member');
  for (const section of ['rules', 'vehicles', 'properties', 'concept', 'sanctions']) {
    await page.goto(`/member-info/${section}`);
    await expect(page.locator('.info-article').first()).toBeVisible();
    await expect(
      page.getByRole('button', {
        name: /Hinzufügen|Bearbeiten|Konzept hinterlegen|archivieren|Hochladen/i,
      }),
    ).toHaveCount(0);
  }
  await expect(page.getByRole('heading', { name: 'Abgabe fehlt', exact: true })).toBeVisible();
  await expect(page.getByText('Geheime Katalognotiz')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Katalog verwalten/ })).toHaveCount(0);
  await page.goto('/member-info/vehicles');
  await page.getByRole('link', { name: 'Informationen & Bilder' }).click();
  await expect(page.getByText('VERFÜGBAR', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Hochladen|entfernen|Bearbeiten|archivieren/i }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'vehicles.png vergrößern' }).click();
  await expect(page.getByRole('dialog', { name: 'Bildbetrachter' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto('/member-info');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({
    path: '.runtime/screenshots/member-info-mobile.png',
    fullPage: true,
    animations: 'disabled',
  });
});
