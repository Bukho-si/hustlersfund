import { ReactNode } from 'react';

interface AdminPageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  /** Legacy alias for `actions` (kept so pages can migrate without prop edits). */
  action?: ReactNode;
  /** Accepted for legacy compatibility; the console shell already provides navigation. */
  showBack?: boolean;
}

export function AdminPageHeader({ title, subtitle, actions, action }: AdminPageHeaderProps) {
  const actionsNode = actions ?? action;
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
      <div className="min-w-0">
        <h1 className="text-xl lg:text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>}
      </div>
      {actionsNode && <div className="flex items-center gap-2">{actionsNode}</div>}
    </div>
  );
}
