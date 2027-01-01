import { AppRole, isAnyAdmin } from './roles';

export function getDashboardRoute(roles: AppRole[]): string {
  if (isAnyAdmin(roles)) {
    return '/admin/today';
  }
  return '/dashboard';
}
