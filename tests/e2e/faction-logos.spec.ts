import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const name = 'Logo Test Fraktion';
const onlyName = 'Logo Ohne Dokumente';
const password = 'Logo-Browser-Test-Password-2026!';
let factionId = '';
let onlyId = '';
let image: { name: string; mimeType: string; buffer: Buffer };

test.beforeAll(async () => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('Unsafe database');
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const { db } = await import('../../server/src/database/client.js');
  const { hashPassword } = await import('../../server/src/auth/password.js');
  await db.user.create({
    data: {
      icName: 'Logo Editor',
      normalizedName: 'logo editor',
      rankId: 12,
      passwordHash: await hashPassword(password),
      mustChangePassword: false,
    },
  });
  factionId = (await db.faction.create({ data: { name } })).id;
  onlyId = (await db.faction.create({ data: { name: onlyName } })).id;
  await db.$disconnect();
  image = {
    name: 'test-logo.png',
    mimeType: 'image/png',
    buffer: await sharp(
      Buffer.from(
        '<svg width="480" height="160" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="4" width="472" height="152" rx="30" fill="#151515" stroke="#c5b680" stroke-width="6"/><text x="240" y="106" font-size="72" text-anchor="middle" font-family="sans-serif" fill="#c5b680">LTF</text></svg>',
      ),
    )
      .png()
      .toBuffer(),
  };
  await mkdir('.runtime/screenshots', { recursive: true });
});

async function showCard(page: Page, title = name) {
  await page.goto('/factions');
  const card = page
    .locator('.record-card')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });
  await expect(card).toBeVisible();
  return card;
}

async function edit(page: Page, id = factionId) {
  await page.goto(`/factions/${id}`);
  await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Fraktion bearbeiten' });
  await expect(dialog.getByRole('heading', { name: 'Fraktionslogo', exact: true })).toBeVisible();
  return dialog;
}

test('logos, initials and document images stay separate throughout the editing workflow', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('IC-Name', { exact: true }).fill('Logo Editor');
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();

  let card = await showCard(page);
  await expect(card.locator('.card-emblem')).toHaveText('LTF');
  await expect(card.locator('.card-visual img')).toHaveCount(0);
  for (const [title, initials] of [
    ['Twenty Eight Criminals', 'TEC'],
    ['Viper Brotherhood MC', 'VBM'],
    ['Vagos', 'V'],
  ])
    await expect(
      page
        .locator('.record-card')
        .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
        .locator('.card-emblem'),
    ).toHaveText(initials);

  // Upload through the existing document UI. This must never create a card cover.
  await page.goto(`/factions/${factionId}`);
  await page.getByRole('tab', { name: 'Bilder & Dokumente' }).click();
  const uploaded = page.waitForResponse(
    (response) =>
      response.url().includes(`/attachments/factions/${factionId}`) &&
      response.request().method() === 'POST',
  );
  await page.locator('input[type=file]').setInputFiles({ ...image, name: 'akte.png' });
  expect((await uploaded).status()).toBe(201);
  await expect(page.locator('.attachment-grid img')).toHaveCount(1);
  card = await showCard(page);
  await expect(card.locator('.card-emblem')).toHaveText('LTF');
  await expect(card.locator('.card-visual img')).toHaveCount(0);

  // Staged changes can be cancelled without uploading or deleting anything.
  let dialog = await edit(page);
  await dialog.getByLabel('Logo auswählen', { exact: true }).setInputFiles(image);
  await expect(dialog.getByAltText(`Logo-Vorschau ${name}`)).toBeVisible();
  await dialog.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  card = await showCard(page);
  await expect(card.locator('.card-visual img')).toHaveCount(0);

  dialog = await edit(page);
  await dialog.getByLabel('Logo auswählen', { exact: true }).setInputFiles(image);
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  card = await showCard(page);
  const logo = card.getByAltText(`Fraktionslogo ${name}`, { exact: true });
  await expect(logo).toBeVisible();
  await expect(logo).toHaveCSS('object-fit', 'contain');
  await expect
    .poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  const originalSrc = await logo.getAttribute('src');

  // Adding another document must leave the selected logo unchanged.
  await page.goto(`/factions/${factionId}`);
  await page.getByRole('tab', { name: 'Bilder & Dokumente' }).click();
  await expect(page.locator('.attachment-grid img')).toHaveCount(1);
  await page.locator('input[type=file]').setInputFiles({ ...image, name: 'akte-2.png' });
  await expect(page.locator('.attachment-grid img')).toHaveCount(2);
  card = await showCard(page);
  await expect(card.locator('.faction-logo-image')).toHaveAttribute('src', originalSrc!);

  // A second faction gets only a logo and still has an empty document section.
  dialog = await edit(page, onlyId);
  await dialog.getByLabel('Logo auswählen', { exact: true }).setInputFiles(image);
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole('tab', { name: 'Bilder & Dokumente' }).click();
  await expect(page.getByText('Noch keine Dateien hinterlegt')).toBeVisible();
  card = await showCard(page, onlyName);
  await expect(card.locator('.faction-logo-image')).toBeVisible();
  await page.screenshot({ path: '.runtime/screenshots/faction-logos-desktop.png', fullPage: true });

  dialog = await edit(page);
  await expect(dialog.getByAltText(`Fraktionslogo ${name}`, { exact: true })).toBeVisible();
  await dialog
    .getByLabel('Logo ersetzen', { exact: true })
    .setInputFiles({ ...image, name: 'ersetzt.png' });
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  card = await showCard(page);
  await expect(card.locator('.faction-logo-image')).not.toHaveAttribute('src', originalSrc!);

  await page.setViewportSize({ width: 390, height: 844 });
  dialog = await edit(page);
  await page.screenshot({
    path: '.runtime/screenshots/faction-logo-editor-mobile.png',
    fullPage: true,
  });
  await expect(dialog.locator('.faction-logo-preview')).toBeVisible();
  await dialog.getByRole('button', { name: 'Logo entfernen', exact: true }).click();
  await expect(dialog.locator('.card-emblem')).toHaveText('LTF');
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  card = await showCard(page);
  await expect(card.locator('.card-emblem')).toHaveText('LTF');
  await expect(card.locator('.card-visual img')).toHaveCount(0);
  await page.goto(`/factions/${factionId}`);
  await page.getByRole('tab', { name: 'Bilder & Dokumente' }).click();
  await expect(page.locator('.attachment-grid img')).toHaveCount(2);
});
