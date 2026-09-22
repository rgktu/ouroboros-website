import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
const password = 'Personal-Test-Password-2026!';
test.describe.configure({ mode: 'serial' });
let memberId = '';
let routeId = '';
let credential = '';

async function login(page: Page, name = 'Test Patron', secret = password) {
  await page.goto('/');
  await page.getByLabel('IC-Name', { exact: true }).fill(name);
  await page.getByLabel('Passwort', { exact: true }).fill(secret);
  await page.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
  await expect(
    page
      .getByRole('navigation')
      .or(page.getByRole('heading', { name: 'Neues Passwort festlegen', exact: true })),
  ).toBeVisible();
}
async function create(page: Page, key: string, name: string, extra?: () => Promise<void>) {
  await page.goto(`/${key}`);
  await page
    .getByRole('button', { name: key === 'routes' ? 'Route' : 'Neuer Eintrag', exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  const nameField = dialog.locator('input[type="text"]').first();
  await nameField.fill(name);
  if (extra) await extra();
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  if (key === 'routes')
    await page.locator('.route-card').getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
}

test('initial login, password change, keyboard access and empty dashboard', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'OUROBOROS', exact: true })).toBeVisible();
  await expect(page.getByText('Account erstellen')).toHaveCount(0);
  await mkdir('.runtime/screenshots', { recursive: true });
  await page.screenshot({
    path: '.runtime/screenshots/login.png',
    fullPage: true,
    animations: 'disabled',
  });
  expect(
    await page.locator('.login-logo').evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeGreaterThan(0);
  await page.getByLabel('IC-Name', { exact: true }).fill('Test Patron');
  await page.getByLabel('Passwort', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Name oder Passwort');
  await page.getByLabel('Passwort', { exact: true }).fill('Only-Test-Initial-Password!');
  await page.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Neues Passwort festlegen', exact: true }),
  ).toBeVisible();
  await page.getByLabel('Bisheriges Passwort', { exact: true }).fill('Only-Test-Initial-Password!');
  await page.getByLabel('Neues Passwort', { exact: true }).fill(password);
  await page.getByLabel('Neues Passwort wiederholen', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Passwort speichern', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Guten.*Test/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Deine Arbeitsbereiche' })).toBeVisible();
  await page.screenshot({
    path: '.runtime/screenshots/dashboard.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'Abmelden', exact: true }).click();
  await expect(page.getByRole('button', { name: 'ANMELDEN' })).toBeVisible();
});

test('leadership creates a personal account and sees a password only once', async ({
  page,
  context,
}) => {
  await login(page);
  await page.goto('/users');
  await page.getByRole('button', { name: 'Neuer Zugang', exact: true }).click();
  await page.getByLabel('IC-Name', { exact: true }).fill('Test Initiate');
  await page.getByRole('combobox', { name: 'Rang', exact: true }).selectOption('1');
  await page.getByRole('button', { name: 'Zugang erstellen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Zugang bereit' })).toBeVisible();
  credential = await page.getByLabel('Initialpasswort', { exact: true }).inputValue();
  expect(credential.length).toBeGreaterThan(20);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Passwort kopieren', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(credential);
  await page.getByRole('button', { name: 'Zugangsdaten kopieren', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    'IC-Name: Test Initiate',
  );
  await page.getByRole('button', { name: 'Fertig', exact: true }).click();
  await expect(page.getByText(credential, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /Test Initiate/ }).click();
  await page.getByRole('button', { name: 'Zugang bearbeiten' }).click();
  await page.getByLabel('Notiz', { exact: true }).fill('Persönlicher Testzugang');
  await page.getByRole('button', { name: 'Zugang speichern', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Persönlicher Testzugang');
});

test('low rank navigation hides internal areas and direct access remains forbidden', async ({
  page,
}) => {
  await login(page, 'Test Initiate', credential);
  await page.getByLabel('Bisheriges Passwort', { exact: true }).fill(credential);
  await page.getByLabel('Neues Passwort', { exact: true }).fill(password);
  await page.getByLabel('Neues Passwort wiederholen', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Passwort speichern', exact: true }).click();
  await expect(page.getByRole('navigation')).not.toContainText('Routenverwaltung');
  await expect(page.getByRole('navigation')).not.toContainText('Leadership');
  await page.goto('/sanctions');
  await expect(page.getByRole('alert')).toContainText('Keine Berechtigung');
  const response = await page.request.get('/api/sanctions');
  expect(response.status()).toBe(403);
});

test('route forms, linked civilian, image upload, 5x zoom, pan, reset, Escape and delete', async ({
  page,
}) => {
  await login(page);
  await create(page, 'routes', 'Browser Hafen', async () => {
    await page.getByLabel('Standort', { exact: true }).fill('Terminal 4');
    await page.getByText('Weitere Angaben', { exact: true }).click();
    await page.getByLabel('Beschreibung', { exact: true }).fill('Browser-geprüfte Route.');
  });
  routeId = page.url().split('/').at(-1)!;
  await page.getByRole('tab', { name: 'Verbindungen' }).click();
  const civilianSection = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Zivilisten', exact: true }) });
  await civilianSection.getByRole('button', { name: 'Hinzufügen' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Browser Civilian');
  await page.getByLabel('Kontakt / Erreichbarkeit', { exact: true }).fill('555-0101');
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(
    civilianSection.getByRole('link', { name: /Browser Civilian/ }).first(),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Bilder & Dokumente' }).click();
  const buffer = await sharp({
    create: { width: 1000, height: 700, channels: 3, background: '#c6aa70' },
  })
    .png()
    .toBuffer();
  await page.locator('input[type=file]').setInputFiles([
    { name: 'Test-Standort.png', mimeType: 'image/png', buffer },
    { name: 'Test-Eingang.png', mimeType: 'image/png', buffer },
  ]);
  await expect(page.getByRole('button', { name: 'Test-Standort.png vergrößern' })).toBeVisible();
  await page.getByRole('button', { name: 'Test-Standort.png vergrößern' }).click();
  const viewer = page.getByRole('dialog', { name: 'Bildbetrachter' });
  await viewer.getByRole('button', { name: 'Vollbild', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await viewer.getByRole('button', { name: 'Vollbild', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  for (let i = 0; i < 8; i++)
    await viewer.getByRole('button', { name: 'Vergrößern', exact: true }).click();
  await expect(viewer.getByText('500 %', { exact: true })).toBeVisible();
  await page.mouse.move(600, 400);
  await page.mouse.down();
  await page.mouse.move(750, 460);
  await page.mouse.up();
  await expect(viewer.locator('.viewer-stage img')).toHaveAttribute(
    'style',
    /translate\((?!0px, 0px)/,
  );
  await viewer.getByRole('button', { name: 'Auf 100 Prozent zurücksetzen' }).click();
  await expect(viewer.getByText('100 %', { exact: true })).toBeVisible();
  await page.mouse.move(650, 400);
  await page.mouse.wheel(0, -100);
  await expect(viewer.getByText('125 %', { exact: true })).toBeVisible();
  await viewer.getByRole('button', { name: 'Nächstes Bild' }).click();
  await expect(viewer).toContainText('Test-Eingang.png');
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await page.getByRole('button', { name: 'Test-Standort.png entfernen' }).click();
  await page.getByRole('button', { name: 'Bestätigen' }).click();
  await expect(page.getByRole('button', { name: 'Test-Standort.png vergrößern' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Verlauf', exact: true }).click();
  await expect(page.getByText('Datei „Test-Standort.png“ entfernt.')).toBeVisible();
});

test('member, catalogue, sanction and weekly contribution payment workflows', async ({ page }) => {
  await login(page);
  await create(page, 'members', 'Browser Member', async () => {
    await page.getByRole('combobox', { name: 'Rang', exact: true }).selectOption('6');
  });
  memberId = page.url().split('/').at(-1)!;
  await create(page, 'sanction-catalog', 'Browser Catalogue', async () => {
    await page.getByLabel('Standardbetrag', { exact: true }).fill('2500');
    await page.getByLabel('Beschreibung', { exact: true }).fill('Festgelegte Testmaßnahme');
  });
  const catalogId = page.url().split('/').at(-1)!;
  await page.goto('/sanctions');
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.getByRole('combobox', { name: 'Mitglied', exact: true }).selectOption(memberId);
  await page
    .getByRole('combobox', { name: 'Aus dem Sanktionskatalog', exact: true })
    .selectOption(catalogId);
  await expect(page.getByLabel('Sanktion', { exact: true })).toHaveValue('Browser Catalogue');
  await expect(page.getByLabel('Betrag', { exact: true })).toHaveValue('2500');
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await page.getByRole('button', { name: 'Als erhalten markieren' }).click();
  await page.getByRole('button', { name: 'Bestätigen' }).click();
  await expect(page.locator('.detail-status')).toContainText('BEZAHLT');
  await page.goto('/contributions');
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await page.getByRole('combobox', { name: 'Mitglied', exact: true }).selectOption(memberId);
  await page.getByLabel('Kalenderwoche', { exact: true }).fill('39');
  await page.getByLabel('Jahr', { exact: true }).fill('2026');
  await page.getByLabel('Sollbetrag', { exact: true }).fill('50000');
  await page.getByLabel('Erhaltener Betrag', { exact: true }).fill('30000');
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByText('20.000 $', { exact: true })).toBeVisible();
  await expect(page.locator('.detail-status')).toContainText('TEILWEISE');
  await page.getByRole('button', { name: 'Als erhalten markieren' }).click();
  await page.getByRole('button', { name: 'Bestätigen' }).click();
  await expect(page.locator('.detail-status')).toContainText('ERHALTEN');
  await page.goto('/contributions');
  await page.getByRole('button', { name: 'Neue Woche', exact: true }).click();
  await page.getByLabel('Kalenderwoche', { exact: true }).fill('40');
  await page.getByLabel('Jahr', { exact: true }).fill('2026');
  await page.getByLabel('Mitglieder und Sollbeträge aus der Vorwoche übernehmen').check();
  await page.getByRole('button', { name: 'Woche anlegen', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('table')).toContainText('OFFEN');
});

test('faction case file supports contacts, businesses, custom information and route links', async ({
  page,
}) => {
  await login(page);
  await page.goto('/factions');
  await page.getByRole('textbox', { name: 'Fraktionen suchen' }).fill('Vagos');
  await page.getByRole('link', { name: /Vagos.*Akte öffnen/ }).click();
  await expect(page.getByRole('heading', { name: 'Vagos', exact: true })).toBeVisible();
  await expect(page.getByText('@DOM', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Verbindungen' }).click();
  for (const [section, field, value] of [
    ['Fraktionskontakte', 'Name', 'Browser Contact'],
    ['Geschäfte', 'Geschäftsart', 'Browser Business'],
    ['Weitere Informationen', 'Titel', 'Bekanntes Fahrzeug'],
    ['Fraktionsrouten', 'Bezeichnung', 'Browser Route Link'],
  ]) {
    const panel = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: section, exact: true }) });
    await panel.getByRole('button', { name: 'Hinzufügen' }).click();
    await page.getByLabel(field, { exact: true }).fill(value);
    if (section === 'Weitere Informationen')
      await page.getByLabel('Wert / Text', { exact: true }).fill('Schwarzer Sultan RS');
    if (section === 'Fraktionsrouten')
      await page.getByRole('combobox', { name: 'Route', exact: true }).selectOption(routeId);
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(panel.getByRole('link', { name: new RegExp(value) }).first()).toBeVisible();
  }
});

test('remaining operational and leadership forms persist real data', async ({ page }) => {
  await login(page);
  for (const [key, name] of [
    ['families', 'Browser Family'],
    ['contacts', 'Browser Contact'],
    ['route-rules', 'Browser Route Rule'],
    ['clothing', 'Browser Clothing'],
    ['agreements', 'Browser Agreement'],
    ['decisions', 'Browser Decision'],
    ['meetings', 'Browser Meeting'],
    ['notes', 'Browser Note'],
  ]) {
    await create(page, key, name, async () => {
      if (key === 'agreements') {
        await page.getByLabel('Mit wem?', { exact: true }).fill('Browser Family');
        await page.getByText('Weitere Angaben', { exact: true }).click();
        await page.getByLabel('Titel', { exact: true }).fill(name);
      }
      if (key === 'meetings') await page.getByLabel('Datum', { exact: true }).fill('2026-10-01');
    });
    await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
    if (['route-rules', 'clothing'].includes(key))
      await page.getByText('Weitere Angaben', { exact: true }).click();
    await page
      .getByLabel(['families', 'contacts', 'agreements'].includes(key) ? 'Notiz' : 'Notizen', {
        exact: true,
      })
      .fill('Im Browser geprüft.');
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.getByText('Im Browser geprüft.', { exact: true })).toBeVisible();
  }
  for (const key of ['warden-tasks', 'money-tasks', 'leadership-tasks']) {
    await page.goto(`/${key}`);
    await page.getByRole('button', { name: 'Neue Aufgabe', exact: true }).click();
    await page.getByLabel('Titel', { exact: true }).fill(`Browser ${key}`);
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.getByRole('heading', { name: `Browser ${key}`, exact: true })).toBeVisible();
  }
});

test('search, filters, audit pagination, settings and error states', async ({ page }) => {
  await login(page);
  await page.goto('/settings');
  await page.getByLabel('Standardbetrag für neue Wochenabgaben').fill('75000');
  await page.getByLabel('Hinweis der Führung').fill('Ein Hinweis für den gesamten Kreis.');
  await page.getByRole('button', { name: 'Einstellungen speichern' }).click();
  await page.goto('/');
  await expect(page.getByText('Ein Hinweis für den gesamten Kreis.')).toBeVisible();
  await page.getByLabel('Verwaltung durchsuchen').fill('Browser Hafen');
  await page.getByLabel('Verwaltung durchsuchen').press('Enter');
  await page.getByRole('link', { name: /Browser Hafen/ }).click();
  await expect(page.getByRole('heading', { name: 'Browser Hafen' })).toBeVisible();
  await page.goto('/audit');
  await expect(page.getByRole('table')).toContainText('Test Patron');
  await page.getByRole('button', { name: 'Nächste Seite' }).click();
  await expect(page.getByText(/Seite 2/)).toBeVisible();
  await page.getByLabel('Verlauf durchsuchen').fill('definitely-no-matches');
  await expect(page.getByRole('heading', { name: 'Keine Vorgänge gefunden' })).toBeVisible();
  await page.route('**/api/routes?*', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        error: { code: 'INTERNAL', message: 'Vorübergehend nicht verfügbar.' },
      }),
    }),
  );
  await page.goto('/routes');
  await expect(page.getByRole('alert')).toContainText('Vorübergehend nicht verfügbar.');
  await expect(page.getByRole('button', { name: 'Erneut versuchen' })).toBeVisible();
});

test('explicit family-only access opens its overview without exposing routes', async ({ page }) => {
  await login(page);
  await page.goto('/users');
  await page.getByRole('button', { name: /Test Initiate/ }).click();
  await page.getByRole('button', { name: 'Zugang bearbeiten' }).click();
  await page.getByText('Zusätzliche Freigaben', { exact: true }).click();
  await page.getByLabel('Familien · Ansehen', { exact: true }).check();
  await page.getByRole('button', { name: 'Zugang speichern', exact: true }).click();
  await page.getByRole('button', { name: 'Schließen', exact: true }).click();
  await page.getByRole('button', { name: 'Abmelden', exact: true }).click();
  await expect(page.getByRole('button', { name: 'ANMELDEN', exact: true })).toBeVisible();
  await login(page, 'Test Initiate');
  await page.goto('/warden');
  await expect(page.getByRole('heading', { name: 'Routenverwaltung', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Routen prüfen' })).toHaveCount(0);
  await page.goto('/families');
  await expect(page.getByRole('heading', { name: 'Familien', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Neuer Eintrag', exact: true })).toHaveCount(0);
});

test('tablet and phone layout, collapsible navigation and modal Escape', async ({ page }) => {
  await login(page);
  for (const viewport of [
    { width: 834, height: 1112 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('button', { name: 'Menü öffnen' }).click();
    await expect(page.getByRole('navigation')).toBeVisible();
    await page.getByRole('button', { name: 'Menü schließen', exact: true }).last().click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  }
  await page.goto('/routes');
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Neuer Eintrag', exact: true })).toBeFocused();
  await page.screenshot({
    path: '.runtime/screenshots/mobile.png',
    fullPage: true,
    animations: 'disabled',
  });
});
