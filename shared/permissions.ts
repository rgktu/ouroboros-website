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
  'inventory',
  'members',
  'factions',
  'faction-contacts',
  'faction-businesses',
  'faction-information',
  'faction-routes',
  'faction-members',
  'faction-clothing',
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
  ...[
    'info-members',
    'info-rules',
    'info-sanctions',
    'info-vehicles',
    'info-properties',
    'info-concept',
    'info-routes',
    'info-my-sanctions',
    'warden',
    'money',
    'home',
    'search',
  ].map((area) => `${area}.view`),
  ...['info-rules', 'info-vehicles', 'info-properties', 'info-concept'].map(
    (area) => `${area}.manage`,
  ),
];
export const delegablePermissions = operationalAreas.flatMap((area) => [
  `${area}.view`,
  `${area}.manage`,
]);
export function expandAdditionalPermissions(input: string[]) {
  const result = new Set(input);
  for (const action of ['view', 'manage']) {
    if (input.includes(`memberInfo.${action}`))
      for (const name of permissionNames.filter(
        (p) => p.startsWith('info-') && p.endsWith(`.${action}`),
      ))
        result.add(name);
    if (input.includes(`factions.${action}`))
      for (const name of permissionNames.filter(
        (p) => p.startsWith('faction-') && p.endsWith(`.${action}`),
      ))
        result.add(name);
  }
  for (const permission of [...result]) {
    const view = permission.replace(/\.manage$/, '.view');
    if (permissionNames.includes(view)) result.add(view);
  }
  if (input.includes('accounts.manage')) result.add('users.view');
  if (input.some((p) => /^(contributions|sanctions|money-tasks)\./.test(p)))
    result.add('members.lookup');
  return [...result].sort();
}
export function rankPermissions(rank: number): string[] {
  if (rank >= 10 && rank <= 12) return [...permissionNames];
  const member = [
    'memberInfo.view',
    'home.view',
    'search.view',
    ...['members', 'rules', 'sanctions', 'my-sanctions', 'vehicles', 'properties', 'concept', 'routes'].map(
      (s) => `info-${s}.view`,
    ),
  ];
  if (rank === 8 || rank === 9)
    return [...delegablePermissions, 'members.lookup', 'warden.view', 'money.view', ...member];
  return rank >= 1 && rank <= 7 ? member : [];
}

// Resolve once from persisted rank defaults and explicit overrides. Denials always win.
export function resolvePermissions(
  defaults: string[],
  overrides: { permissionName: string; allowed: boolean }[],
) {
  const denied = new Set(overrides.filter((p) => !p.allowed).map((p) => p.permissionName));
  const grants = expandAdditionalPermissions(
    overrides.filter((p) => p.allowed).map((p) => p.permissionName),
  );
  return [...new Set([...defaults, ...grants])].filter((p) => !denied.has(p)).sort();
}

// A blocked view also prevents writes, including direct API calls.
export function hasPermission(user: Pick<SessionUser, 'permissions'>, permission: string) {
  if (!user.permissions.includes(permission)) return false;
  if (
    permission === 'accounts.manage' &&
    (!user.permissions.includes('users.view') || !user.permissions.includes('users.manage'))
  )
    return false;
  const view = permission.replace(/\.manage$/, '.view');
  return (
    !permission.endsWith('.manage') ||
    !permissionNames.includes(view) ||
    user.permissions.includes(view)
  );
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
