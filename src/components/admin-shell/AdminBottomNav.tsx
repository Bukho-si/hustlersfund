import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { getAdminNav, getAdminPrimaryGroups } from '@/lib/adminNavigation';
import { useAdminQueues } from '@/hooks/useAdminQueues';
import {
  Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger,
} from '@/components/ui/sheet';
import { Menu } from 'lucide-react';
import { cn } from '@/lib/utils';

export function AdminBottomNav() {
  const { userRoles } = useAuth();
  const location = useLocation();
  const primary = getAdminPrimaryGroups(userRoles);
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

  return (
    <nav aria-label="Officer navigation" className="lg:hidden fixed bottom-0 left-0 right-0 z-50 safe-area-bottom">
      <div className="bg-card/95 backdrop-blur-xl border-t border-border/50">
        <div className="grid h-[68px]" style={{ gridTemplateColumns: `repeat(${primary.length + 1}, 1fr)` }}>
          {primary.map((group) => {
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
                  'relative flex flex-col items-center justify-center gap-1 rounded-xl transition-colors',
                  active ? 'text-accent' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <span className={cn('flex h-8 w-10 items-center justify-center rounded-xl', active && 'bg-accent/10')}>
                  <Icon className="h-5 w-5" />
                </span>
                <span className={cn('text-[11px] font-medium truncate max-w-[4rem]', active && 'font-bold')}>
                  {group.label}
                </span>
                {badge !== null && (
                  <span className="absolute top-1 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-accent text-accent-foreground text-[10px] font-bold flex items-center justify-center">
                    {badge}
                  </span>
                )}
              </Link>
            );
          })}

          <Sheet>
            <SheetTrigger asChild>
              <button
                type="button"
                className="flex flex-col items-center justify-center gap-1 h-full rounded-xl text-muted-foreground hover:text-foreground"
              >
                <span className="flex h-8 w-10 items-center justify-center rounded-xl">
                  <Menu className="h-5 w-5" />
                </span>
                <span className="text-[11px] font-medium">More</span>
              </button>
            </SheetTrigger>
            <SheetContent side="bottom" className="max-h-[80vh] overflow-y-auto">
              <SheetHeader className="text-left">
                <SheetTitle>More</SheetTitle>
              </SheetHeader>
              <div className="space-y-4 mt-4">
                {groups.map((group) => (
                  <div key={group.id}>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                      {group.label}
                    </p>
                    <div className="space-y-1">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        return (
                          <SheetClose asChild key={item.href}>
                            <Link
                              to={item.href}
                              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-muted"
                            >
                              <Icon className="h-4 w-4 text-muted-foreground" />
                              <span className="flex-1">{item.label}</span>
                            </Link>
                          </SheetClose>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </nav>
  );
}
