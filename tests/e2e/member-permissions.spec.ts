import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';

test('member detail, additional permissions, normal error state and transparent login logo', async ({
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
  const password = 'Member-Permissions-Browser!';
  const passwordHash = await hashPassword(password);
  await db.user.create({
    data: {
      icName: 'Permission Admin',
      normalizedName: 'permission admin',
      rankId: 12,
      passwordHash,
      mustChangePassword: false,
    },
  });
  const user = await db.user.create({
    data: {
      icName: 'Permission Member',
      normalizedName: 'permission member',
      rankId: 4,
      passwordHash,
      mustChangePassword: false,
    },
  });
  const member = await db.member.create({ data: { name: user.icName, rank: 4, userId: user.id } });
  await db.$disconnect();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  const logo = page.locator('.login-logo');
  await expect(logo).toBeVisible();
  await expect
    .poll(() => logo.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
    .toBe(true);
  expect(
    await logo.evaluate((el: HTMLImageElement) => {
      const canvas = document.createElement('canvas');
      canvas.width = el.naturalWidth;
      canvas.height = el.naturalHeight;
      const context = canvas.getContext('2d')!;
      context.drawImage(el, 0, 0);
      return [
        context.getImageData(0, 0, 1, 1).data[3],
        context.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3],
        getComputedStyle(el).mixBlendMode,
      ];
    }),
  ).toEqual([0, 0, 'normal']);
  await mkdir('.runtime/screenshots', { recursive: true });
  await page.screenshot({
    path: '.runtime/screenshots/login-transparent.png',
    animations: 'disabled',
  });
  await page.getByLabel('IC-Name', { exact: true }).fill('Permission Admin');
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'ANMELDEN', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
  await page.goto(`/members/${member.id}`);
  await expect(page.getByRole('heading', { name: user.icName, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Individuelle Berechtigungen' })).toBeVisible();
  await page
    .locator('.member-permission-group summary')
    .filter({ hasText: 'Routenverwaltung' })
    .click();
  await page.getByLabel('Routen: Bearbeiten', { exact: true }).selectOption('allow');
  await page.getByRole('button', { name: 'Berechtigungen speichern' }).click();
  await expect(
    page.getByText('Berechtigungen gespeichert. Der Benutzer muss sich erneut anmelden.', {
      exact: true,
    }),
  ).toBeVisible();
  const state = await (await page.request.get(`/api/users/${user.id}/permissions`)).json();
  expect(state.rank).toBe(4);
  expect(state.additionalPermissions).toEqual(['routes.manage', 'routes.view']);
  await page
    .locator('.member-permission-group summary')
    .filter({ hasText: 'Routenverwaltung' })
    .click();
  await page.getByLabel('Routen: Ansehen', { exact: true }).selectOption('deny');
  await page.getByRole('button', { name: 'Berechtigungen speichern' }).click();
  await expect(page.getByRole('button', { name: 'Berechtigungen speichern' })).toBeDisabled();
  const denied = await (await page.request.get(`/api/users/${user.id}/permissions`)).json();
  expect(denied.deniedPermissions).toContain('routes.view');
  await page.screenshot({
    path: '.runtime/screenshots/member-permissions.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.goto(`/members/${randomUUID()}`);
  await expect(page.getByRole('alert')).toBeVisible();
  expect(errors).toEqual([]);
});
