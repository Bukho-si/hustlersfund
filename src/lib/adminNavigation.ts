import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard, FileCheck, Users, HandCoins, AlertTriangle,
  CalendarDays, Percent, BookOpen, Banknote, BarChart3, Settings,
  DollarSign, ShieldCheck, Database, Car, Heart, Fuel,
} from 'lucide-react';
import { AppRole, AdminModule, getAllowedModules, ROUTE_MODULE_MAP } from './roles';

export interface AdminNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  module: AdminModule;
}

export interface AdminNavGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Primary landing page for the group (role-aware where needed). */
  href: string;
  /** Queue badge key into useAdminQueues. */
  badgeKey?: 'payments' | 'pendingMembers' | 'pendingLoans' | 'pendingTransfers';
  /** Sub-pages shown in the "More" sheet / future collapsible. */
  items: AdminNavItem[];
}

const ALL_GROUPS: AdminNavGroup[] = [
  {
    id: 'today', label: 'Today', icon: LayoutDashboard, href: '/admin/today',
    items: [{ href: '/admin/today', label: 'Today', icon: LayoutDashboard, module: 'dashboard' }],
  },
  {
    id: 'payments', label: 'Payments', icon: FileCheck, href: '/admin/payments', badgeKey: 'payments',
    items: [{ href: '/admin/payments', label: 'Verify payments', icon: FileCheck, module: 'verify' }],
  },
  {
    id: 'members', label: 'Members', icon: Users, href: '/admin/members', badgeKey: 'pendingMembers',
    items: [{ href: '/admin/members', label: 'Members', icon: Users, module: 'members' }],
  },
  {
    id: 'loans', label: 'Loans', icon: HandCoins, href: '/admin/loans', badgeKey: 'pendingLoans',
    items: [
      { href: '/admin/petrol-loans', label: 'Petrol loans', icon: Fuel, module: 'petrol_loans' },
      { href: '/admin/personal-loans', label: 'Personal loans', icon: HandCoins, module: 'personal_loans' },
    ],
  },
  {
    id: 'claims', label: 'Claims', icon: AlertTriangle, href: '/admin/events',
    items: [
      { href: '/admin/events', label: 'Emergency', icon: AlertTriangle, module: 'emergency_events' },
      { href: '/admin/accident-events', label: 'Accidents', icon: Car, module: 'accident_events' },
      { href: '/admin/funeral-events', label: 'Funerals', icon: Heart, module: 'funeral_events' },
      { href: '/admin/loss-of-member-events', label: 'Loss of member', icon: Users, module: 'loss_of_member' },
      { href: '/admin/loss-of-beneficiary-events', label: 'Loss of beneficiary', icon: Users, module: 'loss_of_beneficiary' },
    ],
  },
  {
    id: 'season', label: 'Season', icon: CalendarDays, href: '/admin/seasons',
    items: [
      { href: '/admin/cycles', label: 'Weekly cycles', icon: CalendarDays, module: 'cycles' },
      { href: '/admin/seasons', label: 'Seasons', icon: CalendarDays, module: 'seasons' },
      { href: '/admin/profit-preview', label: 'Profit preview', icon: Percent, module: 'profit_preview' },
    ],
  },
  {
    id: 'books', label: 'Books', icon: BookOpen, href: '/admin/ledger',
    items: [
      { href: '/admin/ledger', label: 'Ledger', icon: BookOpen, module: 'ledger' },
      { href: '/admin/bank-reconciliation', label: 'Bank reconciliation', icon: Banknote, module: 'bank_reconciliation' },
      { href: '/admin/reports', label: 'Reports', icon: BarChart3, module: 'reports' },
    ],
  },
  {
    id: 'settings', label: 'Settings', icon: Settings, href: '/admin/settings',
    items: [
      { href: '/admin/settings', label: 'Fund settings', icon: Settings, module: 'settings' },
      { href: '/admin/contribution-settings', label: 'Contribution amounts', icon: DollarSign, module: 'contribution_settings' },
      { href: '/admin/roles', label: 'Roles & access', icon: ShieldCheck, module: 'roles' },
      { href: '/admin/migration-validation', label: 'Data checks', icon: Database, module: 'settings' },
    ],
  },
];

/** Role-aware loan landing page. */
export function getLoanHref(roles: AppRole[]): string {
  const modules = getAllowedModules(roles);
  const petrol = modules.has('petrol_loans');
  const personal = modules.has('personal_loans');
  if (petrol && personal) return '/admin/loans';
  if (petrol) return '/admin/petrol-loans';
  if (personal) return '/admin/personal-loans';
  return '/admin/loans';
}

/** Role-aware claims landing page. */
export function getClaimsHref(roles: AppRole[]): string {
  const modules = getAllowedModules(roles);
  if (modules.has('emergency_events')) return '/admin/claims';
  if (modules.has('funeral_events')) return '/admin/funeral-events';
  if (modules.has('accident_events')) return '/admin/accident-events';
  return '/admin/claims';
}

/** Groups and items the given roles may see (union across roles). */
export function getAdminNav(roles: AppRole[]): AdminNavGroup[] {
  const modules = getAllowedModules(roles);
  return ALL_GROUPS
    .map((group) => ({
      ...group,
      href: group.id === 'loans'
        ? getLoanHref(roles)
        : group.id === 'claims' ? getClaimsHref(roles) : group.href,
      items: group.items.filter((item) => modules.has(item.module)),
    }))
    .filter((group) => group.items.length > 0);
}

const PARAM_ROUTES: Array<{ pattern: RegExp; module: AdminModule }> = [
  { pattern: /^\/admin\/emergency-event\/[^/]+$/, module: 'emergency_events' },
  { pattern: /^\/admin\/members\/[^/]+$/, module: 'members' },
];

/** Resolve a pathname to an AdminModule, handling parameterised routes. */
export function matchAdminRoute(pathname: string): AdminModule | undefined {
  const exact = ROUTE_MODULE_MAP[pathname];
  if (exact) return exact;
  for (const r of PARAM_ROUTES) {
    if (r.pattern.test(pathname)) return r.module;
  }
  return undefined;
}

const PRIMARY_ORDER: string[] = ['today', 'payments', 'members', 'loans', 'claims', 'season', 'books', 'settings'];

/** The four primary groups for the phone bottom bar (rest goes under More). */
export function getAdminPrimaryGroups(roles: AppRole[]): AdminNavGroup[] {
  const groups = getAdminNav(roles);
  const ordered: AdminNavGroup[] = [];
  for (const id of PRIMARY_ORDER) {
    const group = groups.find((g) => g.id === id);
    if (group) ordered.push(group);
  }
  return ordered.slice(0, 4);
}
