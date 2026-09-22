import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

test.describe.configure({ mode: 'serial' });
const password = 'Route-Form-Browser-Password-2026!';
let routeId = '';
async function login(page: Page, name = 'Route Editor') {
  await page.goto('/');
  await page.getByLabel('IC-Name', { exact: true }).fill(name);
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
  await page.goto('/routes');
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
  const passwordHash = await hashPassword(password);
  for (const [icName, rankId] of [
    ['Route Editor', 8],
    ['Route Reader', 3],
  ] as const) {
    const user = await db.user.create({
      data: {
        icName,
        normalizedName: icName.toLowerCase(),
        rankId,
        passwordHash,
        mustChangePassword: false,
      },
    });
    if (rankId === 3)
      await db.userPermission.create({ data: { userId: user.id, permissionName: 'routes.view' } });
  }
  await db.$disconnect();
  await mkdir('.runtime/screenshots', { recursive: true });
});
async function pictures() {
  return Promise.all(
    ['#697d73', '#818291'].map(async (background, i) => ({
      name: `route-${i + 1}.png`,
      mimeType: 'image/png',
      buffer: await sharp({ create: { width: 900, height: 520, channels: 3, background } })
        .png()
        .toBuffer(),
    })),
  );
}

test('compact form creates a route with multiple pictures and optional location; card editing preserves extra fields', async ({
  page,
}) => {
  await login(page);
  await page.getByRole('button', { name: 'Route', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Neue Route' });
  await expect(dialog.getByLabel('Standort', { exact: true })).not.toHaveAttribute('required');
  await dialog.getByLabel('Routenname', { exact: true }).fill('Frosch-Sammler');
  await dialog.getByRole('textbox', { name: 'Notiz', exact: true }).fill('Kurzer Hinweis zur Route.');
  await dialog.getByLabel('Routenbilder', { exact: true }).setInputFiles(await pictures());
  await expect(dialog.locator('.route-image-selection img')).toHaveCount(2);
  await page.screenshot({
    path: '.runtime/screenshots/route-form.png',
    fullPage: true,
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  const card = page
    .locator('.route-card')
    .filter({ has: page.getByRole('heading', { name: 'Frosch-Sammler', exact: true }) });
  await expect(card).toBeVisible();
  await expect(card.getByText('Standort nicht hinterlegt')).toBeVisible();
  routeId = (await card
    .getByRole('link', { name: 'Frosch-Sammler', exact: true })
    .getAttribute('href'))!
    .split('/')
    .at(-1)!;
  await card.getByRole('button', { name: 'Frosch-Sammler: Bilder öffnen' }).click();
  const viewer = page.getByRole('dialog', { name: 'Bildbetrachter' });
  await expect(viewer.getByText('1 / 2', { exact: true })).toBeVisible();
  await viewer.getByRole('button', { name: 'Nächstes Bild' }).click();
  await expect(viewer.getByText('2 / 2', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await card.getByRole('button', { name: 'Bearbeiten' }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Standort', { exact: true })
    .fill('Unter Militärgelände');
  await page.getByText('Weitere Angaben', { exact: true }).click();
  await page.getByLabel('Beschreibung', { exact: true }).fill('Bestehende Routeninformationen');
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('INAKTIV');
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(card.getByText('Unter Militärgelände', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Bearbeiten' }).click();
  await page
    .getByRole('dialog')
    .getByRole('textbox', { name: 'Notiz', exact: true })
    .fill('Aktualisierter Hinweis');
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const persisted = await (await page.request.get(`/api/routes/${routeId}`)).json();
  expect(persisted).toMatchObject({
    status: 'INAKTIV',
    description: 'Bestehende Routeninformationen',
    notes: 'Aktualisierter Hinweis',
  });
});

test('failed image upload retries without duplicate routes or duplicate successful uploads', async ({
  page,
}) => {
  await login(page);
  let uploads = 0;
  await page.route('**/api/attachments/routes/*', async (route) => {
    uploads++;
    if (uploads === 2)
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'Test: Bildübertragung unterbrochen.' } }),
      });
    else await route.continue();
  });
  await page.getByRole('button', { name: 'Route', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Neue Route' });
  await dialog.getByLabel('Routenname', { exact: true }).fill('Lithiumfolie');
  await dialog.getByLabel('Standort', { exact: true }).fill('BITCOIN ANWESEN [PLZ: 5025]');
  await dialog.getByLabel('Routenbilder', { exact: true }).setInputFiles(await pictures());
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Die Route ist gespeichert.');
  await expect(dialog.locator('.route-image-selection img')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const result = await (await page.request.get('/api/routes?q=Lithiumfolie')).json();
  expect(result.total).toBe(1);
  const images = await (
    await page.request.get(`/api/attachments?entityType=routes&entityId=${result.items[0].id}`)
  ).json();
  expect(images).toHaveLength(2);
  expect(uploads).toBe(3);
  await page.reload();
  await expect(page.locator('.route-card').filter({ hasText: 'Lithiumfolie' })).toBeVisible();
  await page.screenshot({
    path: '.runtime/screenshots/route-cards.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Route', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Neue Route' })).toBeVisible();
  expect(await page.getByRole('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.keyboard.press('Escape');
});

test('read-only route cards hide mutation actions; delete confirmation archives the route', async ({
  page,
  browser,
}) => {
  await login(page, 'Route Reader');
  await expect(page.locator('.route-card').filter({ hasText: 'Lithiumfolie' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Bearbeiten|Löschen|Route)$/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Lithiumfolie: Bilder öffnen' }).click();
  await expect(page.getByRole('dialog', { name: 'Bildbetrachter' })).toBeVisible();
  await page.keyboard.press('Escape');
  const context = await browser.newContext({ baseURL: 'http://localhost:3101' });
  const editor = await context.newPage();
  await login(editor);
  const card = editor.locator('.route-card').filter({ hasText: 'Frosch-Sammler' });
  await card.getByRole('button', { name: 'Löschen', exact: true }).click();
  await editor.getByRole('dialog').getByRole('button', { name: 'Abbrechen' }).click();
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Löschen', exact: true }).click();
  await editor.getByRole('dialog').getByRole('button', { name: 'Bestätigen' }).click();
  await expect(card).toHaveCount(0);
  expect((await editor.request.get(`/api/routes/${routeId}`)).status()).toBe(404);
  await context.close();
});
