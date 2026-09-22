import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

test.describe.configure({ mode: 'serial' });
const password = 'Warden-Forms-Test-Password-2026!';
let routeId = '';
const ids: Record<string, string> = {};
async function login(page: Page, name = 'Forms Warden') {
  await page.goto('/');
  await page.getByLabel('IC-Name', { exact: true }).fill(name);
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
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
  for (const [icName, rankId] of [
    ['Forms Warden', 8],
    ['Forms Reader', 3],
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
      await db.userPermission.createMany({
        data: [
          'routes',
          'families',
          'civilians',
          'contacts',
          'agreements',
          'route-rules',
          'clothing',
        ].map((key) => ({ userId: user.id, permissionName: key + '.view' })),
      });
  }
  routeId = (await db.route.create({ data: { name: 'Warden Formular Route', location: 'Hafen' } }))
    .id;
  await db.$disconnect();
  await mkdir('.runtime/screenshots', { recursive: true });
});

const cases = [
  {
    key: 'families',
    title: 'Familie eintragen',
    nameLabel: 'Familienname',
    fields: {
      Ansprechpartner: 'John Miller',
      'Kontakt / Erreichbarkeit': '555-100 / Funk 10',
      'Sie geben euch': '20% / 50.000$',
      'Ihr gebt ihnen': 'Routenzugang',
      Notiz: 'Besondere Abmachung',
    },
  },
  {
    key: 'civilians',
    title: 'Zivilist eintragen',
    nameLabel: 'Name',
    fields: {
      'Kontakt / Erreichbarkeit': '555-200',
      'Abgabe / Vereinbarung': '10%',
      Notiz: 'IC-Personenakte',
    },
    images: 'Ausweis / Personenbilder',
  },
  {
    key: 'contacts',
    title: 'Kontakt eintragen',
    nameLabel: 'Name',
    fields: {
      'Familie / Rolle': 'Leader Familie X',
      'Kontakt / Erreichbarkeit': 'Funk 42',
      Notiz: 'Unser Ansprechpartner',
    },
  },
  {
    key: 'agreements',
    title: 'Abmachung eintragen',
    nameLabel: 'Mit wem?',
    fields: { 'Ihr bekommt': '20%', 'Ihr gebt': 'Routenzugang', Notiz: 'Neue Vereinbarung' },
  },
  {
    key: 'route-rules',
    title: 'Routenordnung',
    nameLabel: 'Titel',
    fields: { 'Regel / Beschreibung': 'Schwarze Kleidung, keine Masken für Zivilisten.' },
    images: 'Bilder / Kleidungsbeispiele',
  },
  {
    key: 'clothing',
    title: 'Kleidung eintragen',
    nameLabel: 'Titel',
    fields: { 'Regel / Beschreibung': 'Kleidung für die Zivilisten auf dieser Route.' },
    images: 'Bilder / Kleidungsbeispiele',
  },
];
for (const entry of cases) {
  test(`${entry.key}: compact fields, route assignment, persistence and existing image viewer`, async ({
    page,
  }) => {
    await login(page);
    await page.goto(`/${entry.key}`);
    await page.getByRole('button', { name: 'Neuer Eintrag', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: entry.title, exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('details')).not.toHaveAttribute('open');
    await dialog.getByLabel(entry.nameLabel, { exact: true }).fill(`Formular ${entry.key}`);
    for (const [label, value] of Object.entries(entry.fields))
      await dialog.getByLabel(label, { exact: true }).fill(value!);
    if (entry.key !== 'contacts') {
      await expect(dialog.getByRole('combobox', { name: 'Route', exact: true })).toBeVisible();
      await dialog.getByRole('combobox', { name: 'Route', exact: true }).selectOption(routeId);
      await expect(dialog.getByRole('textbox', { name: 'Route suchen' })).toHaveCount(0);
    }
    if (entry.images) {
      const buffer = await sharp({
        create: { width: 700, height: 450, channels: 3, background: '#48433a' },
      })
        .png()
        .toBuffer();
      await dialog.getByLabel(entry.images, { exact: true }).setInputFiles([
        { name: 'beispiel-1.png', mimeType: 'image/png', buffer },
        { name: 'beispiel-2.png', mimeType: 'image/png', buffer },
      ]);
      await expect(dialog.locator('.route-image-selection img')).toHaveCount(2);
    }
    await page.screenshot({
      path: `.runtime/screenshots/form-${entry.key}.png`,
      fullPage: true,
      animations: 'disabled',
    });
    await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: `Formular ${entry.key}`, exact: true }),
    ).toBeVisible();
    ids[entry.key] = page.url().split('/').at(-1)!;
    const stored = await (await page.request.get(`/api/${entry.key}/${ids[entry.key]}`)).json();
    if (entry.key !== 'contacts') expect(stored.routeId).toBe(routeId);
    if (entry.key === 'families')
      expect(stored).toMatchObject({
        ourShare: '20% / 50.000$',
        theirShare: 'Routenzugang',
        phone: '555-100 / Funk 10',
      });
    if (entry.key === 'civilians') expect(stored.agreement).toBe('10%');
    if (entry.key === 'contacts')
      expect(stored).toMatchObject({ affiliation: 'Leader Familie X', phone: 'Funk 42' });
    if (entry.key === 'agreements')
      expect(stored).toMatchObject({
        name: 'Formular agreements',
        counterparty: 'Formular agreements',
        ourShare: '20%',
        theirShare: 'Routenzugang',
      });
    if (entry.images) {
      await page.getByRole('tab', { name: 'Bilder & Dokumente' }).click();
      await page.getByRole('button', { name: 'beispiel-1.png vergrößern' }).click();
      await expect(
        page.getByRole('dialog', { name: 'Bildbetrachter' }).getByText('1 / 2', { exact: true }),
      ).toBeVisible();
      await page.keyboard.press('Escape');
    }
    await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
    await page
      .getByRole('dialog')
      .getByLabel(entry.nameLabel, { exact: true })
      .fill(`Bearbeitet ${entry.key}`);
    await page.getByRole('dialog').getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const after = await (await page.request.get(`/api/${entry.key}/${ids[entry.key]}`)).json();
    expect(after[entry.key === 'agreements' ? 'counterparty' : 'name']).toBe(
      `Bearbeitet ${entry.key}`,
    );
    if (entry.key === 'agreements') expect(after.name).toBe('Formular agreements');
  });
}

test('preserves legacy extra fields and retries partial civilian uploads without duplicate entries', async ({
  page,
}) => {
  await login(page);
  const me = await (await page.request.get('/api/auth/me')).json();
  const headers = { Origin: 'http://localhost:3101', 'X-CSRF-Token': me.csrfToken };
  expect(
    (
      await page.request.patch(`/api/families/${ids.families}`, {
        headers,
        data: {
          incomingAmount: 12345,
          rhythm: 'Wöchentlich',
          agreement: 'Bestehende Vereinbarung',
        },
      })
    ).ok(),
  ).toBe(true);
  await page.goto(`/families/${ids.families}`);
  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Notiz', { exact: true }).fill('Neue Notiz');
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await (await page.request.get(`/api/families/${ids.families}`)).json()).toMatchObject({
    incomingAmount: '12345',
    rhythm: 'Wöchentlich',
    agreement: 'Bestehende Vereinbarung',
    notes: 'Neue Notiz',
  });
  await page.goto('/civilians');
  await page.getByRole('button', { name: 'Neuer Eintrag', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill('Upload Wiederholung');
  const buffer = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#333' } })
    .png()
    .toBuffer();
  await dialog.getByLabel('Ausweis / Personenbilder', { exact: true }).setInputFiles([
    { name: 'eins.png', mimeType: 'image/png', buffer },
    { name: 'zwei.png', mimeType: 'image/png', buffer },
  ]);
  let count = 0;
  await page.route('**/api/attachments/civilians/*', async (route) => {
    count++;
    if (count === 2)
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'Upload unterbrochen' } }),
      });
    else await route.continue();
  });
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Der Eintrag ist gespeichert.');
  await expect(dialog.locator('.route-image-selection img')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Upload Wiederholung', exact: true }),
  ).toBeVisible();
  expect(
    (await (await page.request.get('/api/civilians?q=Upload%20Wiederholung')).json()).total,
  ).toBe(1);
  expect(count).toBe(3);
});

test('route-rule pictures remain readable but protected from writes; forms fit a phone', async ({
  page,
  browser,
}) => {
  await login(page, 'Forms Reader');
  await page.goto(`/route-rules/${ids['route-rules']}`);
  await expect(page.getByRole('button', { name: 'Bearbeiten', exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Bilder & Dokumente' }).click();
  await expect(page.getByRole('button', { name: 'beispiel-1.png vergrößern' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hochladen', exact: true })).toHaveCount(0);
  const me = await (await page.request.get('/api/auth/me')).json();
  const headers = { Origin: 'http://localhost:3101', 'X-CSRF-Token': me.csrfToken };
  expect(
    (
      await page.request.post(`/api/attachments/route-rules/${ids['route-rules']}`, { headers })
    ).status(),
  ).toBe(403);
  const files = await (
    await page.request.get(`/api/attachments?entityType=route-rules&entityId=${ids['route-rules']}`)
  ).json();
  expect((await page.request.delete(`/api/attachments/${files[0].id}`, { headers })).status()).toBe(
    403,
  );
  const context = await browser.newContext({
    baseURL: 'http://localhost:3101',
    viewport: { width: 390, height: 844 },
  });
  const editor = await context.newPage();
  await login(editor);
  await editor.goto('/families');
  await editor.getByRole('button', { name: 'Neuer Eintrag', exact: true }).click();
  await expect(editor.getByRole('dialog', { name: 'Familie eintragen' })).toBeVisible();
  expect(await editor.getByRole('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await editor.screenshot({
    path: '.runtime/screenshots/form-family-mobile.png',
    fullPage: true,
    animations: 'disabled',
  });
  await context.close();
});
