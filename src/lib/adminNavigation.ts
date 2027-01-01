import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard, FileCheck, Users, Fuel, HandCoins, AlertTriangle,
  CalendarDays, Percent, BookOpen, Banknote, BarChart3, Settings,
  DollarSign, ShieldCheck, Database, Car, Heart,
} from 'lucide-react';
import { AppRole, AdminModule, getAllowedModules, ROUTE_MODULE_MAP } from './roles';

export interface AdminNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  module: AdminModule;
  /** Key into useAdminQueues for the badge count, when applicable. */
  badgeKey?: 'payments' | 'petrolLoans' | 'personalLoans' | 'pendingMembers';
}

export interface AdminNavGroup {
  id: string;
  label: string;
  items: AdminNavItem[];
}

const ALL_GROUPS: AdminNavGroup[] = [
  {
    id: 'today',
    label: 'Today',
    items: [{ href: '/admin/today', label: 'Today', icon: LayoutDashboard, module: 'dashboard' }],
  },
  {
    id: 'payments',
    label: 'Payments',
    items: [
      { href: '/admin/payments', label: 'Verify payments', icon: FileCheck, module: 'verify', badgeKey: 'payments' },
    ],
  },
  {
    id: 'members',
    label: 'Members',
    items: [
      { href: '/admin/members', label: 'Members', icon: Users, module: 'members', badgeKey: 'pendingMembers' },
    ],
  },
  {
    id: 'loans',
    label: 'Loans',
    items: [
      { href: '/admin/petrol-loans', label: 'Petrol loans', icon: Fuel, module: 'petrol_loans', badgeKey: 'petrolLoans' },
      { href: '/admin/personal-loans', label: 'Personal loans', icon: HandCoins, module: 'personal_loans', badgeKey: 'personalLoans' },
    ],
  },
  {
    id: 'claims',
    label: 'Claims',
    items: [
      { href: '/admin/events', label: 'Emergency', icon: AlertTriangle, module: 'emergency_events' },
      { href: '/admin/accident-events', label: 'Accidents', icon: Car, module: 'accident_events' },
      { href: '/admin/funeral-events', label: 'Funerals', icon: Heart, module: 'funeral_events' },
      { href: '/admin/loss-of-member-events', label: 'Loss of member', icon: Users, module: 'loss_of_member' },
      { href: '/admin/loss-of-beneficiary-events', label: 'Loss of beneficiary', icon: Users, module: 'loss_of_beneficiary' },
    ],
  },
  {
    id: 'season',
    label: 'Season',
    items: [
      { href: '/admin/cycles', label: 'Weekly cycles', icon: CalendarDays, module: 'cycles' },
      { href: '/admin/seasons', label: 'Seasons', icon: CalendarDays, module: 'seasons' },
      { href: '/admin/profit-preview', label: 'Profit preview', icon: Percent, module: 'profit_preview' },
    ],
  },
  {
    id: 'books',
    label: 'Books',
    items: [
      { href: '/admin/ledger', label: 'Ledger', icon: BookOpen, module: 'ledger' },
      { href: '/admin/bank-reconciliation', label: 'Bank reconciliation', icon: Banknote, module: 'bank_reconciliation' },
      { href: '/admin/reports', label: 'Reports', icon: BarChart3, module: 'reports' },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    items: [
      { href: '/admin/settings', label: 'Fund settings', icon: Settings, module: 'settings' },
      { href: '/admin/contribution-settings', label: 'Contribution amounts', icon: DollarSign, module: 'contribution_settings' },
      { href: '/admin/roles', label: 'Roles & access', icon: ShieldCheck, module: 'roles' },
      { href: '/admin/migration-validation', label: 'Data checks', icon: Database, module: 'settings' },
    ],
  },
];

/** Groups and items the given roles may see (union across roles). */
export function getAdminNav(roles: AppRole[]): AdminNavGroup[] {
  const modules = getAllowedModules(roles);
  return ALL_GROUPS
    .map((group) => ({ ...group, items: group.items.filter((item) => modules.has(item.module)) }))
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

/** The four primary destinations for the phone bottom bar (rest goes under More). */
export function getAdminPrimaryItems(roles: AppRole[]): AdminNavItem[] {
  const groups = getAdminNav(roles);
  const ordered: AdminNavItem[] = [];
  for (const id of PRIMARY_ORDER) {
    const group = groups.find((g) => g.id === id);
    if (group) ordered.push(...group.items);
  }
  return ordered.slice(0, 4);
}
