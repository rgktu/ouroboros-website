import { expect, it } from 'vitest';
import { canChat } from '../shared/chats.js';
import {
  hasPermission,
  permissionNames,
  rankPermissions,
  resolvePermissions,
  type SessionUser,
} from '../shared/permissions.js';
import { resources } from '../shared/resources.js';

it('covers every active resource and resolves denials before individual grants and rank defaults', () => {
  for (const resource of resources)
    for (const action of ['view', 'manage'])
      expect(permissionNames).toContain(`${resource.key}.${action}`);
  for (const rank of [1, 4, 8, 9, 10, 12]) {
    const user = {
      permissions: resolvePermissions(rankPermissions(rank), [
        { permissionName: 'routes.manage', allowed: true },
        { permissionName: 'routes.view', allowed: false },
      ]),
    };
    expect(hasPermission(user, 'routes.view')).toBe(false);
    expect(hasPermission(user, 'routes.manage')).toBe(false);
    expect(hasPermission(user, 'info-routes.view')).toBe(true);
    expect(hasPermission(user, 'info-vehicles.view')).toBe(true);
  }
});
it('keeps each information page independent and makes account administration respect user-area denials', () => {
  const user = {
    permissions: resolvePermissions(rankPermissions(12), [
      { permissionName: 'info-rules.view', allowed: false },
      { permissionName: 'users.manage', allowed: false },
    ]),
  };
  expect(hasPermission(user, 'info-rules.manage')).toBe(false);
  expect(hasPermission(user, 'info-vehicles.manage')).toBe(true);
  expect(hasPermission(user, 'users.view')).toBe(true);
  expect(hasPermission(user, 'accounts.manage')).toBe(false);
});
it('retains rank-based message groups independently of individual permissions', () => {
  for (let rank = 1; rank <= 12; rank++) {
    const user = { rank, status: 'AKTIV', permissions: [] } as unknown as SessionUser;
    expect(canChat(user, 'GENERAL')).toBe(true);
    expect(canChat(user, 'MANAGEMENT')).toBe(rank >= 8);
    expect(canChat(user, 'LEADERSHIP')).toBe(rank >= 10);
  }
});
