import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { getAdminNav } from '@/lib/adminNavigation';
import { useAdminQueues } from '@/hooks/useAdminQueues';
import { cn } from '@/lib/utils';

export function AdminSidebar() {
  const { userRoles } = useAuth();
  const location = useLocation();
  const groups = getAdminNav(userRoles);
  const queues = useAdminQueues();

  const badgeFor = (key?: string): number | null => {
    if (!key) return null;
    const map: Record<string, number | undefined> = {
      payments: queues.paymentsToVerify,
      petrolLoans: queues.petrolApplications,
      personalLoans: queues.personalApplications,
      pendingMembers: queues.pendingMembers,
    };
    const value = map[key];
    return value && value > 0 ? value : null;
  };

  return (
    <aside className="hidden lg:flex w-60 shrink-0 flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border sticky top-0 h-screen">
      <div className="flex items-center gap-2.5 p-4 border-b border-sidebar-border">
        <div className="h-8 w-8 rounded-lg bg-sidebar-primary flex items-center justify-center text-sidebar-primary-foreground font-extrabold">
          H
        </div>
        <span className="font-bold">Hustlers</span>
      </div>
      <nav className="flex-1 overflow-y-auto p-3 space-y-4">
        {groups.map((group) => (
          <div key={group.id}>
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/50 mb-1">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = location.pathname === item.href;
                const badge = badgeFor(item.badgeKey);
                return (
                  <Link
                    key={item.href}
                    to={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors',
                      active
                        ? 'bg-sidebar-primary text-sidebar-primary-foreground font-medium'
                        : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground',
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1 truncate">{item.label}</span>
                    {badge !== null && (
                      <span className="text-xs font-semibold tabular-nums">{badge}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  );
}
