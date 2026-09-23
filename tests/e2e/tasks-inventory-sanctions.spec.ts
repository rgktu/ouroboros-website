import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const password = 'Feature-Browser-Test!';
const members: Record<number, string> = {};
async function login(page: Page, rank: number) {
  await page.goto('/');
  await page.getByLabel('IC-Name', { exact: true }).fill(`Feature Browser ${rank}`);
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
}
async function send(page: Page, path: string, data: object) {
  const me = await (await page.request.get('/api/auth/me')).json();
  return page.request.post(`/api/${path}`, {
    headers: { Origin: 'http://localhost:3101', 'X-CSRF-Token': me.csrfToken },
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
  for (const rankId of [1, 4, 5, 8, 9, 12]) {
    const user = await db.user.upsert({
      where: { normalizedName: `feature browser ${rankId}` },
      update: {},
      create: {
        icName: `Feature Browser ${rankId}`,
        normalizedName: `feature browser ${rankId}`,
        rankId,
        passwordHash,
        mustChangePassword: false,
      },
    });
    members[rankId] = (
      await db.member.upsert({ where: { userId: user.id }, update: {}, create: { name: user.icName, rank: rankId, userId: user.id } })
    ).id;
    if (rankId === 4 || rankId === 5)
      await db.userPermission.createMany({
        skipDuplicates: true,
        data: (rankId === 4 ? ['inventory.view', 'inventory.manage'] : ['inventory.view']).map(
          (permissionName) => ({ userId: user.id, permissionName, allowed: true }),
        ),
      });
  }
  await db.$disconnect();
  await mkdir('.runtime/screenshots', { recursive: true });
});

for (const [resource, rank] of [
  ['warden-tasks', 8],
  ['money-tasks', 9],
] as const) {
  test(`${resource}: edit due date and complete directly from list`, async ({ page }) => {
    await login(page, rank);
    const result = await send(page, resource, { name: `Aufgabe ${resource}`, dueAt: '2026-09-28' });
    expect(result.status()).toBe(201);
    const record = await result.json();
    await page.goto(`/${resource}/${record.id}`);
    await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
    const modal = page.getByRole('dialog');
    await modal.getByLabel('Fällig am', { exact: true }).fill('2026-10-02');
    await modal.getByLabel('Beschreibung', { exact: true }).fill('Geänderte Beschreibung');
    await modal.getByLabel('Notiz', { exact: true }).fill('Aufgabenhinweis');
    await modal.getByLabel('Priorität', { exact: true }).selectOption('HOCH');
    await modal.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(modal).toHaveCount(0);
    expect((await (await page.request.get(`/api/${resource}/${record.id}`)).json()).dueAt).toMatch(
      /^2026-10-02/,
    );
    await page.goto(`/${resource}`);
    const task = page.locator('.todo-item').filter({ hasText: `Aufgabe ${resource}` });
    await expect(task).toContainText('2.10.2026');
    await task.getByRole('button', { name: `Aufgabe ${resource} als erledigt markieren` }).click();
    await expect(page.getByText('Aufgabe als erledigt markiert.', { exact: true })).toBeVisible();
    await expect(task).toHaveClass(/task-completed/);
    await expect(task.getByRole('button', { name: /als erledigt markieren/ })).toHaveCount(0);
    const completed = await (await page.request.get(`/api/${resource}/${record.id}`)).json();
    expect(completed.status).toBe('ERLEDIGT');
    expect(completed.completedAt).toBeTruthy();
    await page.reload();
    await expect(task).toHaveClass(/task-completed/);
    await page.screenshot({
      path: `.runtime/screenshots/${resource}-complete.png`,
      fullPage: true,
    });
  });
}

test('inventory create, movements, minimum, filters, history and individually delegated UI', async ({
  page,
  browser,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page, 4);
  await page.getByRole('button', { name: /Leadership/ }).click();
  await page.getByRole('link', { name: 'Lagerbestand', exact: true }).click();
  await page.getByRole('button', { name: 'Artikel einlagern', exact: true }).click();
  let modal = page.getByRole('dialog');
  await expect(modal.getByLabel('Eingetragen von')).toHaveCount(0);
  await modal.getByLabel('Bezeichnung *', { exact: true }).fill('Werkzeugkiste Browser');
  await modal.getByLabel('Kategorie', { exact: true }).fill('Ausrüstung');
  await modal.getByLabel('Menge *', { exact: true }).fill('20');
  await modal.getByLabel('Mindestbestand', { exact: true }).fill('10');
  await modal.getByRole('button', { name: 'Speichern', exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: 'Werkzeugkiste Browser' });
  await expect(row).toContainText('AUSREICHEND');
  for (const [action, amount, status] of [
    ['+ Bestand', '5', 'AUSREICHEND'],
    ['− Bestand', '17', 'NIEDRIG'],
  ] as const) {
    await row.getByRole('button', { name: action, exact: true }).click();
    modal = page.getByRole('dialog');
    await modal.getByLabel('Menge *', { exact: true }).fill(amount);
    await modal.getByLabel('Notiz (optional)', { exact: true }).fill('Browser Bewegung');
    await modal.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(modal).toHaveCount(0);
    await expect(row).toContainText(status);
  }
  await row.getByRole('button', { name: 'Mindestbestand ändern', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Mindestbestand', { exact: true }).fill('5');
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(row).toContainText('AUSREICHEND');
  await row.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Notiz (optional)', { exact: true })
    .fill('Metadaten bearbeitet');
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await row.getByRole('button', { name: '− Bestand', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Menge *', { exact: true }).fill('8');
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(row).toContainText('LEER');
  await page.getByRole('button', { name: 'Leer', exact: true }).click();
  await expect(row).toBeVisible();
  await page.getByLabel('Artikel suchen', { exact: true }).fill('kein Treffer');
  await expect(page.getByText('Keine passenden Artikel', { exact: true })).toBeVisible();
  await page.getByLabel('Artikel suchen', { exact: true }).fill('Werkzeug');
  await page.getByLabel('Kategorie filtern', { exact: true }).selectOption('Ausrüstung');
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Bestandsverlauf', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Feature Browser 4');
  await expect(page.getByRole('dialog')).toContainText('-17');
  await expect(page.getByRole('dialog')).toContainText('Metadaten bearbeitet');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: '.runtime/screenshots/inventory.png', fullPage: true });
  const readerContext = await browser.newContext();
  try {
    const reader = await readerContext.newPage();
    await login(reader, 5);
    await reader.goto('/inventory');
    await expect(reader.getByRole('heading', { name: 'Lagerbestand', exact: true })).toBeVisible();
    await expect(
      reader.getByRole('button', { name: /Artikel einlagern|Bearbeiten|^[+−] Bestand$|Mindestbestand/ }),
    ).toHaveCount(0);
    expect((await send(reader, 'inventory', { name: 'Verboten', quantity: 1 })).status()).toBe(403);
  } finally {
    await readerContext.close();
  }
  expect(errors).toEqual([]);
});

test('personal sanctions show only own records and red badge updates after payment', async ({
  page,
  browser,
}) => {
  await login(page, 12);
  const own = await send(page, 'sanctions', {
    memberId: members[1],
    reason: 'Eigener offener Grund',
    amount: 500,
    description: 'Persönliche Maßnahme',
    notes: 'Eigene Notiz',
    dueAt: '2026-10-02',
  });
  expect(own.status()).toBe(201);
  const ownId = (await own.json()).id;
  const other = await send(page, 'sanctions', {
    memberId: members[4],
    reason: 'Fremder geheimer Grund',
    amount: 400,
  });
  const otherId = (await other.json()).id;
  const context = await browser.newContext();
  try {
    const member = await context.newPage();
    await login(member, 1);
    await member.goto('/member-info/my-sanctions');
    await expect(
      member.getByRole('heading', { name: 'Eigener offener Grund', exact: true }),
    ).toBeVisible();
    await expect(member.getByText('Persönliche Maßnahme', { exact: true }).first()).toBeVisible();
    await expect(member.getByText('Fremder geheimer Grund')).toHaveCount(0);
    const link = member
      .getByRole('navigation', { name: 'Hauptnavigation' })
      .getByRole('link', { name: /Meine Sanktionen/ });
    await expect(link.locator('.unread-badge')).toHaveText('1');
    await expect(link.locator('.unread-badge')).toHaveCSS('background-color', 'rgb(191, 65, 72)');
    expect((await member.request.get(`/api/member-info/my-sanctions/${otherId}`)).status()).toBe(
      404,
    );
    await expect(member.getByRole('button', { name: /Bearbeiten|Löschen|Zahlung/ })).toHaveCount(0);
    await member.screenshot({
      path: '.runtime/screenshots/personal-sanctions.png',
      fullPage: true,
    });
    expect((await send(page, `sanctions/${ownId}/payment`, { amount: 500 })).status()).toBe(200);
    await expect(link.locator('.unread-badge')).toHaveCount(0, { timeout: 15000 });
    await member.reload();
    await expect(member.getByText('BEZAHLT', { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('direct and group unread badges clear on opening and persist after reload and login', async ({
  page,
  browser,
}) => {
  await login(page, 12);
  const context = await browser.newContext();
  try {
    const member = await context.newPage();
    await login(member, 1);
    const direct = await send(page, 'chats/direct', { memberId: members[1] });
    expect(direct.status()).toBeLessThan(300);
    const channel = (await direct.json()).id;
    expect(
      (
        await send(page, `chats/${channel}/messages`, { content: 'Ungelesene Direktnachricht' })
      ).status(),
    ).toBe(201);
    expect(
      (
        await send(page, 'chats/general/messages', { content: 'Ungelesene Gruppennachricht' })
      ).status(),
    ).toBe(201);
    const badge = member
      .getByRole('navigation', { name: 'Hauptnavigation' })
      .getByRole('button', { name: /Nachrichten/ })
      .locator('.unread-badge');
    await expect(badge).toHaveText('2', { timeout: 15000 });
    await member.goto(`/messages/${channel}`);
    const chats = member.getByRole('navigation', { name: 'Chats' });
    await expect(
      chats.getByRole('link', { name: /Allgemein/ }).locator('.unread-badge'),
    ).toHaveText('1');
    await expect(
      chats.getByRole('link', { name: /Feature Browser 12/ }).locator('.unread-badge'),
    ).toHaveCount(0, { timeout: 15000 });
    await expect(badge).toHaveText('1');
    await chats.getByRole('link', { name: /Allgemein/ }).click();
    await expect(badge).toHaveCount(0, { timeout: 15000 });
    await member.reload();
    await expect(member.getByRole('heading', { name: 'Nachrichten', exact: true })).toBeVisible();
    await expect(badge).toHaveCount(0);
    await send(member, 'auth/logout', {});
    await login(member, 1);
    await expect(badge).toHaveCount(0);
    await send(page, `chats/${channel}/messages`, { content: 'Neue Nachricht nach Login' });
    await expect(badge).toHaveText('1', { timeout: 15000 });
    expect((await page.request.get('/api/chats/inbox')).ok()).toBeTruthy();
  } finally {
    await context.close();
  }
});
