import { test, expect } from '@playwright/test';
import { currentWeek } from '../../shared/weeks';

test('simple weekly list, payments, defaults, exemptions and read-only member routes', async ({
  page,
}) => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('Unsafe database');
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const { db } = await import('../../server/src/database/client.js');
  const { hashPassword } = await import('../../server/src/auth/password.js');
  const password = 'Weekly-Browser-Test!';
  const passwordHash = await hashPassword(password);
  for (const [icName, rankId] of [
    ['Weekly Money Taker', 9],
    ['Weekly Reader', 4],
  ] as const) {
    await db.user.create({
      data: {
        icName,
        normalizedName: icName.toLowerCase(),
        rankId,
        passwordHash,
        mustChangePassword: false,
      },
    });
  }
  await db.member.create({ data: { name: 'Weekly Matjo', rank: 4 } });
  const late = await db.member.create({
    data: { name: 'Weekly Nachtrag', rank: 2, status: 'INAKTIV' },
  });
  const route = await db.route.create({
    data: {
      name: 'Internal Browser Route',
      location: 'Internal location',
      notes: 'Secret notes',
      memberPublication: 'FREIGEGEBEN',
      memberTitle: 'Mitgliederroute',
      memberDescription: 'Freigegebener Treffpunkt',
    },
  });
  await db.route.create({
    data: { name: 'Never publish automatically', description: 'Internal only' },
  });
  await db.$disconnect();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  async function login(name: string) {
    await page.goto('/');
    await page.getByLabel('IC-Name', { exact: true }).fill(name);
    await page.getByLabel('Passwort', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
    await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
  }
  await login('Weekly Money Taker');
  await page.goto('/contributions');
  const week = currentWeek();
  await expect(page.getByText(new RegExp(`KW ${week.week} ·`))).toBeVisible();
  await expect(page.getByRole('button', { name: 'Standard: 50.000 $' })).toBeVisible();
  await page.getByRole('button', { name: 'Woche anlegen', exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: 'Weekly Matjo' });
  await expect(row).toBeVisible();
  await expect(page.getByRole('button', { name: 'Woche anlegen', exact: true })).toHaveCount(0);
  await row.getByRole('button', { name: 'Zahlung eintragen' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Betrag ($)', { exact: true }).fill('12500');
  await dialog.getByLabel('Notiz (optional)').fill('Browser Teilzahlung');
  await dialog.getByRole('button', { name: 'Zahlung speichern' }).click();
  await expect(row.getByText('TEILWEISE', { exact: true })).toBeVisible();
  await expect(row.getByText('37.500 $', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Zahlung eintragen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Komplett bezahlt' }).click();
  await expect(row.getByText('BEZAHLT', { exact: true })).toBeVisible();
  await expect(row.getByText('Erledigt', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Bezahlt', exact: true }).click();
  await expect(row).toBeVisible();
  await page.getByLabel('Mitglied suchen', { exact: true }).fill('not found');
  await expect(page.getByText('Keine passenden Mitglieder')).toBeVisible();
  await page.getByLabel('Mitglied suchen', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Alle', exact: true }).click();
  await page.getByRole('button', { name: 'Standard: 50.000 $' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Sollbetrag ($)').fill('60000');
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Standard: 60.000 $' })).toBeVisible();
  await page.getByRole('button', { name: 'Eintrag', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Mitglied', { exact: true }).selectOption(late.id);
  await dialog.getByLabel('Sollbetrag ($)').fill('7500');
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  const added = page.getByRole('row').filter({ hasText: 'Weekly Nachtrag' });
  await expect(added.getByText('OFFEN', { exact: true })).toBeVisible();
  await added.getByRole('button', { name: 'Sollbetrag für Weekly Nachtrag bearbeiten' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Für diese Woche befreit').check();
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(added.getByText('BEFREIT', { exact: true })).toBeVisible();
  while (await page.getByRole('button', { name: 'Meldung schließen' }).count())
    await page.getByRole('button', { name: 'Meldung schließen' }).first().click();
  await page.screenshot({
    path: '.runtime/screenshots/weekly-contributions.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'Nächste Woche' }).click();
  await expect(page.getByRole('button', { name: 'Woche anlegen', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Vorherige Woche' }).click();
  await expect(row.getByText('BEZAHLT', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('heading', { name: 'Wochenabgabe', exact: true })).toBeVisible();
  await page.screenshot({
    path: '.runtime/screenshots/weekly-contributions-mobile.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: 'Abmelden', exact: true }).click();
  await login('Weekly Reader');
  await page.goto('/member-info/routes');
  await expect(page.getByRole('heading', { name: 'Mitgliederroute', exact: true })).toBeVisible();
  await expect(page.getByText('Freigegebener Treffpunkt', { exact: true })).toBeVisible();
  await expect(page.getByText('Internal Browser Route', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Hinzufügen|Bearbeiten|Löschen/ })).toHaveCount(0);
  expect((await page.request.get(`/api/routes/${route.id}`)).status()).toBe(403);
  expect(
    (await page.request.get(`/api/attachments?entityType=routes&entityId=${route.id}`)).status(),
  ).toBe(403);
  await page.screenshot({ path: '.runtime/screenshots/member-routes.png', fullPage: true });
  expect(errors).toEqual([]);
});
