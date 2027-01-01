import { ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { AdminSidebar } from './AdminSidebar';
import { AdminBottomNav } from './AdminBottomNav';
import { AppBrandWidget } from '@/components/layout/AppBrandWidget';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { NotificationBell } from '@/components/notifications/NotificationBell';

export function AdminShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-background pb-[68px] lg:pb-0">
      {/* Mobile top bar */}
      <header className="lg:hidden sticky top-0 z-40 bg-card/80 backdrop-blur-xl border-b border-border/50">
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <AppBrandWidget />
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            {user && <NotificationBell />}
          </div>
        </div>
      </header>

      <div className="lg:flex">
        <AdminSidebar />

        <div className="flex-1 min-w-0">
          {/* Desktop top bar */}
          <header className="hidden lg:flex sticky top-0 z-40 bg-card/80 backdrop-blur-xl border-b border-border/50 items-center justify-end gap-1.5 px-6 py-3">
            <ThemeToggle />
            {user && <NotificationBell />}
          </header>
          <main className="px-4 lg:px-8 py-6 lg:max-w-[1200px] lg:mx-auto">{children}</main>
        </div>
      </div>

      <AdminBottomNav />
    </div>
  );
}
