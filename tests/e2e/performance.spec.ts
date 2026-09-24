import { test, expect, type Page } from '@playwright/test';
const password = 'Performance-Browser-Test!';
let peer = '';
async function login(page: Page) {
  await page.goto('/');
  await page.getByLabel('IC-Name', { exact: true }).fill('Performance Browser');
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
}
async function post(page: Page, path: string, data: object) {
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
  for (const [icName, rankId] of [
    ['Performance Browser', 12],
    ['Performance Peer', 1],
  ] as const) {
    const user = await db.user.upsert({
      where: { normalizedName: icName.toLowerCase() },
      update: {},
      create: {
        icName,
        normalizedName: icName.toLowerCase(),
        rankId,
        passwordHash,
        mustChangePassword: false,
      },
    });
    const member = await db.member.upsert({
      where: { userId: user.id },
      update: {},
      create: { name: icName, rank: rankId, userId: user.id },
    });
    if (rankId === 1) peer = member.id;
  }
  await db.$disconnect();
});
test('return navigation reuses data and does not restart global messenger queries', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let routeRequests = 0,
    preferences = 0;
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (req.method() === 'GET' && url.pathname === '/api/routes') routeRequests++;
    if (url.pathname === '/api/chats/preferences') preferences++;
  });
  await login(page);
  const script = await page.locator('script[src*="/assets/"]').getAttribute('src');
  expect((await page.request.get(script!)).headers()['cache-control']).toContain('immutable');
  expect((await page.request.get('/api/auth/me')).headers()['cache-control']).toBe('no-store');
  await page.getByRole('button', { name: /Routenverwaltung Rang/ }).click();
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await nav.getByRole('link', { name: 'Routen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Routen', exact: true })).toBeVisible();
  await expect.poll(() => routeRequests).toBe(1);
  await nav.getByRole('link', { name: 'Familien', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Familien', exact: true })).toBeVisible();
  await nav.getByRole('link', { name: 'Routen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Routen', exact: true })).toBeVisible();
  expect(routeRequests).toBe(1);
  expect(preferences).toBe(1);
  expect(errors).toEqual([]);
});
test('Enter sends optimistic messages once in every chat; Shift+Enter and rollback retain draft/focus', async ({
  page,
}) => {
  await login(page);
  const direct = await (await post(page, 'chats/direct', { memberId: peer })).json();
  for (const channel of ['general', 'management', 'leadership', direct.id]) {
    await page.goto(`/messages/${channel}`);
    const input = page.getByRole('textbox', { name: 'Nachricht', exact: true });
    await expect(input).toBeVisible();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let posts = 0;
    await page.route('**/api/chats/*/messages', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      posts++;
      await gate;
      await route.continue();
    });
    const content = `Sofort ${channel}`;
    await input.fill(content);
    await input.press('Shift+Enter');
    await expect(input).toHaveValue(content + '\n');
    await input.press('Enter');
    await expect(page.locator('.chat-message').filter({ hasText: content })).toContainText(
      'Wird gesendet',
    );
    await input.press('Enter');
    expect(posts).toBe(1);
    await expect(input).toBeFocused();
    release();
    await expect(page.locator('.message-pending')).toHaveCount(0);
    await expect(page.locator('.chat-message').filter({ hasText: content })).toHaveCount(1);
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    await page.unroute('**/api/chats/*/messages');
  }
  await page.route('**/api/chats/*/messages', async (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: { message: 'Testfehler' } }),
        })
      : route.continue(),
  );
  const input = page.getByRole('textbox', { name: 'Nachricht', exact: true });
  await input.fill('Entwurf bleibt');
  await input.press('Enter');
  await expect(page.getByText('Testfehler', { exact: true })).toBeVisible();
  await expect(input).toHaveValue('Entwurf bleibt');
  await expect(page.locator('.chat-message').filter({ hasText: 'Entwurf bleibt' })).toHaveCount(0);
  await expect(input).toBeFocused();
});
test('desktop and mobile composer fit the viewport; history scrolls internally', async ({
  page,
}) => {
  await login(page);
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1366, height: 768 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/messages/general');
    const send = page.getByRole('button', { name: 'Senden', exact: true });
    await expect(send).toBeVisible();
    const box = await send.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1),
    ).toBe(true);
  }
});
