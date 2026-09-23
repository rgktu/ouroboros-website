export const ranks = [
  'Initiate',
  'Junior Associate',
  'Associate',
  'Dealer',
  'Operator',
  'Sentinel',
  'Padre',
  'Warden',
  'Money Taker',
  'The Hammer',
  'The Head',
  'Patron / The Serpent',
] as const;

export const operationalAreas = [
  'routes',
  'families',
  'civilians',
  'contacts',
  'agreements',
  'warden-tasks',
  'sanctions',
  'sanction-catalog',
  'contributions',
  'money-tasks',
] as const;
export const leadershipAreas = [
  'members',
  'factions',
  'faction-contacts',
  'faction-businesses',
  'faction-information',
  'faction-routes',
  'leadership-tasks',
  'decisions',
  'meetings',
  'notes',
  'users',
  'settings',
] as const;
export const permissionNames = [
  ...[...operationalAreas, ...leadershipAreas].flatMap((area) => [
    `${area}.view`,
    `${area}.manage`,
  ]),
  'leadership.view',
  'leadership.manage',
  'audit.view',
  'accounts.manage',
  'members.lookup',
  'memberInfo.view',
  'memberInfo.manage',
];
export const delegablePermissions = operationalAreas.flatMap((area) => [
  `${area}.view`,
  `${area}.manage`,
]);
export function expandAdditionalPermissions(input: string[]) {
  const result = new Set(input);
  for (const permission of input) {
    const view = permission.replace(/\.manage$/, '.view');
    if (permissionNames.includes(view)) result.add(view);
  }
  if (input.includes('accounts.manage')) result.add('users.view');
  if (input.some((p) => /^(contributions|sanctions|money-tasks)\./.test(p))) result.add('members.lookup');
  return [...result].sort();
}
export function rankPermissions(rank: number): string[] {
  if (rank >= 10 && rank <= 12) return [...permissionNames];
  if (rank === 8 || rank === 9)
    return [...delegablePermissions, 'members.lookup', 'memberInfo.view'];
  return rank >= 1 && rank <= 7 ? ['memberInfo.view'] : [];
}

// Member information uses the same permission resolver on the server and in the UI.
export function hasPermission(user: Pick<SessionUser, 'permissions'>, permission: string) {
  const resolved = /^info-(rules|vehicles|properties|concept)\.(view|manage)$/.test(permission)
    ? `memberInfo.${permission.split('.').at(-1)}`
    : permission;
  return user.permissions.includes(resolved);
}

export interface SessionUser {
  id: string;
  icName: string;
  rank: number;
  rankName: string;
  permissions: string[];
  mustChangePassword: boolean;
  status: string;
  lastLogin: string | null;
}
