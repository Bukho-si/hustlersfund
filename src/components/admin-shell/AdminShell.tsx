import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useMemberSeason } from '@/hooks/useMemberSeason';
import { useCurrentCycle } from '@/hooks/useContributionCycles';
import { formatSastDate, getSastDateKey } from '@/lib/constants';
import { AdminSidebar } from './AdminSidebar';
import { AdminBottomNav } from './AdminBottomNav';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { ArrowLeft } from 'lucide-react';

export function AdminShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { activeSeason } = useMemberSeason();
  const { data: currentCycle } = useCurrentCycle();

  const today = getSastDateKey();
  const seasonLine = !activeSeason
    ? 'No open season'
    : currentCycle
      ? `${activeSeason.label} · current week`
      : activeSeason.start_date > today
        ? `${activeSeason.label} · starts ${formatSastDate(activeSeason.start_date, true)}`
        : `${activeSeason.label} · no open week`;

  return (
    <div className="min-h-screen bg-background pb-[68px] lg:pb-0">
      {/* Mobile top bar (navy) */}
      <header className="lg:hidden sticky top-0 z-40 bg-hero text-hero-foreground border-b border-hero/20">
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-7 w-7 rounded-lg bg-accent flex items-center justify-center text-accent-foreground font-extrabold text-sm shrink-0">H</div>
            <span className="font-bold truncate">Hustlers Fund</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <ThemeToggle />
            {user && <NotificationBell />}
          </div>
        </div>
        <div className="px-4 pb-2.5">
          <p className="text-[11px] text-hero-foreground/60 truncate">{seasonLine}</p>
        </div>
      </header>

      <div className="lg:flex">
        <AdminSidebar />

        <div className="flex-1 min-w-0">
          {/* Desktop top bar */}
          <header className="hidden lg:flex sticky top-0 z-40 bg-card/80 backdrop-blur-xl border-b border-border/50 items-center justify-between gap-3 px-6 py-3">
            <p className="text-sm text-muted-foreground truncate">{seasonLine}</p>
            <div className="flex items-center gap-1.5">
              <Link to="/dashboard" className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1">
                <ArrowLeft className="h-4 w-4" /> Member view
              </Link>
              <ThemeToggle />
              {user && <NotificationBell />}
            </div>
          </header>
          <main className="px-4 lg:px-8 py-6 lg:max-w-[1200px] lg:mx-auto">{children}</main>
        </div>
      </div>

      <AdminBottomNav />
    </div>
  );
}
