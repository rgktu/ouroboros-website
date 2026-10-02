import { AppError } from '../utils/errors.js';

export function demandMutableAccount(user: { isProtected: boolean }) {
  if (user.isProtected)
    throw new AppError(
      403,
      'PROTECTED_ACCOUNT',
      'Dieser Administratorzugang ist geschützt und kann nicht verwaltet oder gesperrt werden.',
    );
}
