import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { getAdminNav } from '@/lib/adminNavigation';
import { getRoleLabel } from '@/lib/roles';
import { useAdminQueues } from '@/hooks/useAdminQueues';
import { cn } from '@/lib/utils';

export function AdminSidebar() {
  const { user, userRoles } = useAuth();
  const location = useLocation();
  const groups = getAdminNav(userRoles);
  const queues = useAdminQueues();

  const badgeFor = (key?: string): number | null => {
    if (!key) return null;
    const map: Record<string, number | undefined> = {
      payments: queues.paymentsToVerify,
      pendingMembers: queues.pendingMembers,
      pendingLoans: queues.pendingLoanApplications,
      pendingTransfers: queues.pendingTransfers,
    };
    const value = map[key];
    return value && value > 0 ? value : null;
  };

  const officerName = user?.user_metadata?.full_name ?? 'Officer';
  const roleLabel = userRoles.map((r) => getRoleLabel(r)).join(', ') || 'Officer';

  return (
    <aside className="hidden lg:flex w-60 shrink-0 flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border sticky top-0 h-screen">
      <div className="p-4 border-b border-sidebar-border">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-sidebar-primary flex items-center justify-center text-sidebar-primary-foreground font-extrabold">
            H
          </div>
          <div className="min-w-0">
            <p className="font-bold leading-tight">Hustlers Fund</p>
            <p className="text-[11px] text-sidebar-foreground/60">Officer Console</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto p-2">
        {groups.map((group) => {
          const Icon = group.icon;
          const active = location.pathname === group.href
            || group.items.some((i) => location.pathname === i.href || location.pathname.startsWith(`${i.href}/`));
          const badge = badgeFor(group.badgeKey);
          return (
            <Link
              key={group.id}
              to={group.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm transition-colors',
                active
                  ? 'bg-sidebar-primary text-sidebar-primary-foreground font-medium'
                  : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1 truncate">{group.label}</span>
              {badge !== null && (
                <span className="text-xs font-semibold tabular-nums">{badge}</span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-sidebar-border">
        <p className="text-sm font-medium truncate">{officerName}</p>
        <p className="text-[11px] text-sidebar-foreground/60 truncate">{roleLabel}</p>
      </div>
    </aside>
  );
}
