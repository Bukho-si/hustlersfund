import { Link, useLocation } from 'react-router-dom';
import {
  Home, CreditCard, Wallet, AlertTriangle, User, Users, FileCheck, Fuel,
  RefreshCw, BarChart3, Settings, DollarSign, Heart, Car, Activity,
  FileText, Menu, ChevronRight, type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { AppRole } from '@/lib/roles';
import { getDashboardRoute } from '@/lib/roleRedirect';
import {
  Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader,
  SheetTitle, SheetTrigger,
} from '@/components/ui/sheet';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  description?: string;
}

const memberPrimaryItems: NavItem[] = [
  { href: '/dashboard', label: 'Home', icon: Home },
  { href: '/wallet', label: 'Wallet', icon: Wallet },
  { href: '/loans', label: 'Loans', icon: DollarSign },
];

const memberMoreItems: NavItem[] = [
  { href: '/statement', label: 'Statement', icon: FileText, description: 'Your clear financial record' },
  { href: '/emergencies', label: 'Emergency', icon: AlertTriangle, description: 'Events and contributions' },
  { href: '/activity', label: 'Activity', icon: Activity, description: 'Payments, loans and notices' },
  { href: '/profile', label: 'Profile', icon: User, description: 'Your details and settings' },
];

function getAdminNavItems(roles: AppRole[], dashRoute: string): NavItem[] {
  const isSuperOrAdmin = roles.includes('super_admin') || roles.includes('admin');
  if (isSuperOrAdmin) {
    return [
      { href: dashRoute, label: 'Dashboard', icon: Home },
      { href: '/admin/members', label: 'Members', icon: Users },
      { href: '/admin/verify', label: 'Verify', icon: FileCheck },
      { href: '/admin/cycles', label: 'Cycles', icon: RefreshCw },
      { href: '/admin/petrol-loans', label: 'Petrol', icon: Fuel },
      { href: '/admin/personal-loans', label: 'Personal', icon: DollarSign },
      { href: '/admin/emergency-dashboard', label: 'Emergency', icon: AlertTriangle },
      { href: '/admin/reports', label: 'Reports', icon: BarChart3 },
      { href: '/admin/settings', label: 'Settings', icon: Settings },
    ];
  }
  if (roles.includes('petrol_loan_admin')) {
    return [
      { href: dashRoute, label: 'Dashboard', icon: Home },
      { href: '/admin/petrol-loans', label: 'Petrol Loans', icon: Fuel },
      { href: '/admin/petrol-loan-reports', label: 'Reports', icon: BarChart3 },
    ];
  }
  if (roles.includes('personal_loan_admin')) {
    return [
      { href: dashRoute, label: 'Dashboard', icon: Home },
      { href: '/admin/personal-loans', label: 'Personal Loans', icon: DollarSign },
      { href: '/admin/personal-loan-reports', label: 'Reports', icon: BarChart3 },
    ];
  }
  if (roles.includes('accident_admin')) {
    return [
      { href: dashRoute, label: 'Dashboard', icon: Home },
      { href: '/admin/accident-events', label: 'Accidents', icon: Car },
      { href: '/admin/accident-payments', label: 'Payments', icon: FileCheck },
      { href: '/admin/accident-reports', label: 'Reports', icon: BarChart3 },
    ];
  }
  if (roles.includes('funeral_admin')) {
    return [
      { href: dashRoute, label: 'Dashboard', icon: Home },
      { href: '/admin/funeral-events', label: 'Funerals', icon: Heart },
      { href: '/admin/funeral-payments', label: 'Payments', icon: FileCheck },
      { href: '/admin/funeral-reports', label: 'Reports', icon: BarChart3 },
    ];
  }
  if (roles.includes('emergency_admin')) {
    return [
      { href: dashRoute, label: 'Dashboard', icon: Home },
      { href: '/admin/events', label: 'Events', icon: AlertTriangle },
      { href: '/admin/emergency-payments', label: 'Payments', icon: FileCheck },
      { href: '/admin/emergency-reports', label: 'Reports', icon: BarChart3 },
    ];
  }
  return [{ href: dashRoute, label: 'Dashboard', icon: Home }];
}

function MemberNavLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      to={item.href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex flex-col items-center justify-center gap-1 rounded-xl transition-colors',
        active ? 'text-accent' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      <span className={cn('flex h-8 w-10 items-center justify-center rounded-xl', active && 'bg-accent/10')}>
        <Icon className="h-5 w-5" />
      </span>
      <span className={cn('text-[10px] font-medium', active && 'font-bold')}>{item.label}</span>
    </Link>
  );
}

function MemberNavigation() {
  const location = useLocation();
  const payActive = location.pathname.startsWith('/payments');
  const moreActive = memberMoreItems.some((item) => location.pathname === item.href);

  return (
    <div className="grid grid-cols-5 items-center h-[76px] px-1">
      <MemberNavLink item={memberPrimaryItems[0]} active={location.pathname === '/dashboard'} />
      <MemberNavLink item={memberPrimaryItems[1]} active={location.pathname === '/wallet'} />

      <Link
        to="/payments/submit"
        aria-label="Pay"
        aria-current={payActive ? 'page' : undefined}
        className="group flex flex-col items-center justify-end pb-1 text-accent"
      >
        <span className="-translate-y-4 flex h-14 w-14 items-center justify-center rounded-2xl border-4 border-background bg-accent text-accent-foreground shadow-gold transition-transform duration-200 group-hover:-translate-y-5 group-active:scale-95">
          <CreditCard className="h-6 w-6" />
        </span>
        <span className="-translate-y-2 text-[10px] font-bold">Pay</span>
      </Link>

      <MemberNavLink item={memberPrimaryItems[2]} active={location.pathname.startsWith('/loans')} />

      <Sheet>
        <SheetTrigger asChild>
          <button
            type="button"
            className={cn(
              'flex flex-col items-center justify-center gap-1 h-full rounded-xl',
              moreActive ? 'text-accent' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <span className={cn('flex h-8 w-10 items-center justify-center rounded-xl', moreActive && 'bg-accent/10')}>
              <Menu className="h-5 w-5" />
            </span>
            <span className={cn('text-[10px] font-medium', moreActive && 'font-bold')}>More</span>
          </button>
        </SheetTrigger>
        <SheetContent side="bottom" className="w-full max-w-[720px] mx-auto rounded-t-3xl border-border/60 p-5 pb-8">
          <SheetHeader className="text-left pr-8">
            <SheetTitle>More</SheetTitle>
            <SheetDescription>Your records, activity and account</SheetDescription>
          </SheetHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
            {memberMoreItems.map((item) => {
              const Icon = item.icon;
              return (
                <SheetClose asChild key={item.href}>
                  <Link
                    to={item.href}
                    className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-4 hover:border-accent/40 hover:bg-accent/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="fintech-icon-box-sm bg-accent/10"><Icon className="h-4 w-4 text-accent" /></span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold">{item.label}</span>
                      <span className="block text-xs text-muted-foreground mt-0.5">{item.description}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </Link>
                </SheetClose>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function MobileNav() {
  const location = useLocation();
  const { isAdmin, userRoles } = useAuth();
  const isAdminRoute = location.pathname.startsWith('/admin');
  const adminDashRoute = getDashboardRoute(userRoles);
  const navItems = isAdminRoute && isAdmin ? getAdminNavItems(userRoles, adminDashRoute) : [];

  return (
    <nav aria-label={isAdminRoute ? 'Admin navigation' : 'Member navigation'} className="fixed bottom-0 left-0 right-0 z-50 safe-area-bottom">
      <div className="w-full max-w-[720px] mx-auto px-2">
        <div className="bg-card/95 backdrop-blur-xl rounded-t-2xl border border-b-0 border-border/50 shadow-nav">
          {isAdminRoute && isAdmin ? (
            <div className="flex items-center h-[68px] px-2 overflow-x-auto gap-0.5 justify-start">
              {navItems.map((item) => {
                const isActive = location.pathname === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    to={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'flex flex-col items-center justify-center h-full gap-1 min-w-[4rem] px-1.5 rounded-xl transition-colors',
                      isActive ? 'text-accent' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <span className={cn('flex items-center justify-center w-8 h-8 rounded-xl', isActive && 'bg-accent/10')}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className={cn('text-[10px] font-medium whitespace-nowrap', isActive && 'font-semibold')}>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ) : <MemberNavigation />}
        </div>
      </div>
    </nav>
  );
}
