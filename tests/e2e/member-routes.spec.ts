import { test, expect } from '@playwright/test';
import sharp from 'sharp';

test('members read the same routes and images while administration remains protected', async ({
  page,
  browser,
}) => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('Unsafe test database');
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const { db } = await import('../../server/src/database/client.js');
  const { hashPassword } = await import('../../server/src/auth/password.js');
  const password = 'Member-Routes-Browser-Test!';
  const passwordHash = await hashPassword(password);
  for (const [icName, rankId] of [
    ['Route View Leader', 12],
    ['Route View Member', 1],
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
  await db.$disconnect();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.getByLabel('IC-Name', { exact: true }).fill('Route View Leader');
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
  await expect(page.getByRole('navigation')).toBeVisible();
  const me = await (await page.request.get('/api/auth/me')).json();
  const headers = { Origin: 'http://localhost:3101', 'X-CSRF-Token': me.csrfToken };
  const created = await page.request.post('/api/routes', {
    headers,
    data: {
      name: 'Gemeinsame Route',
      location: 'Sandy Shores',
      status: 'INAKTIV',
      description: 'Vollständige Beschreibung',
      notes: 'Hinweis zur Route',
    },
  });
  expect(created.status()).toBe(201);
  const route = await created.json();
  for (const name of ['route-one.png', 'route-two.png']) {
    const buffer = await sharp({
      create: { width: 200, height: 120, channels: 3, background: '#b99b5b' },
    })
      .png()
      .toBuffer();
    const uploaded = await page.request.post(`/api/attachments/routes/${route.id}`, {
      headers,
      multipart: { file: { name, mimeType: 'image/png', buffer } },
    });
    expect(uploaded.status()).toBe(201);
  }
  await page.goto('/member-info/routes');
  await expect(page.getByRole('heading', { name: 'Routen', exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Bearbeiten|Löschen|Hinzufügen|Hochladen/ }),
  ).toHaveCount(0);
  const context = await browser.newContext();
  try {
    const member = await context.newPage();
    member.on('pageerror', (error) => errors.push(error.message));
    await member.goto('http://localhost:3101/');
    await member.getByLabel('IC-Name', { exact: true }).fill('Route View Member');
    await member.getByLabel('Passwort', { exact: true }).fill(password);
    await member.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
    await expect(member.getByRole('navigation')).toBeVisible();
    await member.goto('http://localhost:3101/member-info');
    await member.getByRole('link', { name: /Routen Alle Routen/ }).click();
    await expect(member.getByRole('heading', { name: 'Routen', exact: true })).toBeVisible();
    const card = member
      .locator('article')
      .filter({ has: member.getByRole('heading', { name: 'Gemeinsame Route', exact: true }) });
    await expect(card.getByText('Sandy Shores')).toBeVisible();
    await expect(card.getByText('INAKTIV', { exact: true })).toBeVisible();
    await card.getByRole('button', { name: 'route-one.png vergrößern' }).click();
    const viewer = member.getByRole('dialog', { name: 'Bildbetrachter' });
    await expect(viewer).toBeVisible();
    await expect
      .poll(() =>
        viewer
          .locator('img')
          .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
      )
      .toBe(true);
    await viewer.getByRole('button', { name: 'Nächstes Bild' }).click();
    await expect(viewer.locator('img')).toHaveAttribute('alt', 'route-two.png');
    await viewer.getByRole('button', { name: 'Bildbetrachter schließen' }).click();
    await card.getByRole('link', { name: 'Informationen & Bilder' }).click();
    await expect(member).toHaveURL(new RegExp(`/member-info/routes/${route.id}$`));
    await expect(member.getByText('Hinweis zur Route', { exact: true })).toBeVisible();
    await expect(member.locator('.attachment-image')).toHaveCount(2);
    await expect(
      member.getByRole('button', { name: /Bearbeiten|Löschen|Hinzufügen|Hochladen/ }),
    ).toHaveCount(0);
    expect(
      (await member.request.get(`http://localhost:3101/api/routes/${route.id}`)).status(),
    ).toBe(403);
    await member.screenshot({
      path: '.runtime/screenshots/member-route-detail.png',
      fullPage: true,
      animations: 'disabled',
    });
    const edited = await page.request.patch(`/api/routes/${route.id}`, {
      headers,
      data: { name: 'Geänderte Route', status: 'AKTIV', location: 'Paleto Bay' },
    });
    expect(edited.status()).toBe(200);
    await member.reload();
    await expect(
      member.getByRole('heading', { name: 'Geänderte Route', exact: true }),
    ).toBeVisible();
    await expect(member.getByText('Paleto Bay', { exact: true })).toBeVisible();
    expect((await page.request.delete(`/api/routes/${route.id}`, { headers })).status()).toBe(200);
    await member.reload();
    await expect(member.getByRole('alert')).toContainText('Route nicht gefunden');
    await member.goto('http://localhost:3101/member-info/routes');
    await expect(member.getByRole('heading', { name: 'Geänderte Route', exact: true })).toHaveCount(
      0,
    );
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
