import { DEMO_USERS } from '@verifyfeed/sdk';
import {
  Badge,
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  LogoMark,
  Popover,
  PopoverContent,
  PopoverTrigger,
  relativeTime,
  Skeleton,
} from '@verifyfeed/ui';
import { useQueryClient } from '@tanstack/react-query';
import {
  ActivityIcon,
  ArrowLeftIcon,
  BellIcon,
  ChevronDownIcon,
  ClipboardCheckIcon,
  CreditCardIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MenuIcon,
  MoonIcon,
  ScanSearchIcon,
  Settings2Icon,
  ShieldAlertIcon,
  SunIcon,
  UsersIcon,
  XIcon,
} from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useClient } from '../lib/client';
import { useMe } from '../lib/queries';
import { useSession, useUi } from '../stores/session';
import { ALERT_META, activityHref } from './panels';
import { useActivity, useAnalytics, useSystemHealth } from './queries';
import { useAnalyticsParams } from './state';
import { EASE } from './ui';

export const SIDEBAR = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboardIcon, end: true },
  { to: '/admin/scans', label: 'Scan Analytics', icon: ScanSearchIcon },
  { to: '/admin/fact-checks', label: 'Fact-Check Analytics', icon: ClipboardCheckIcon },
  { to: '/admin/users', label: 'User Analytics', icon: UsersIcon },
  { to: '/admin/subscriptions', label: 'Subscription Analytics', icon: CreditCardIcon },
  { to: '/admin/system', label: 'System Health', icon: ActivityIcon },
];
export const TOPNAV = [
  { to: '/admin', label: 'Dashboard', end: true },
  { to: '/admin/reports', label: 'Reports' },
  { to: '/admin/reviews', label: 'Manage Reviews' },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/subscriptions', label: 'Subscriptions' },
];

function useThemeClass() {
  const theme = useUi((s) => s.theme);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && media.matches));
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}

function SideLink({ item, compact, onNavigate }: { item: (typeof SIDEBAR)[number]; compact?: boolean; onNavigate?: () => void }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      title={compact ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#334155] transition-colors duration-200 hover:bg-[#EEF5FF] hover:text-deep dark:text-muted-foreground dark:hover:bg-secondary',
          compact && 'justify-center px-0',
          isActive && 'font-semibold text-deep dark:text-primary',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive ? <motion.span layoutId={compact ? 'admin-nav-c' : 'admin-nav'} className="absolute inset-0 rounded-xl bg-[#E6F0FD] dark:bg-accent" transition={{ duration: 0.24, ease: EASE }} /> : null}
          <item.icon className="relative size-[18px] shrink-0" aria-hidden />
          {compact ? <span className="sr-only">{item.label}</span> : <span className="relative">{item.label}</span>}
        </>
      )}
    </NavLink>
  );
}

function StatusCard({ compact }: { compact?: boolean }) {
  const health = useSystemHealth();
  const h = health.data;
  const ok = h?.status === 'operational';
  const tone = !h ? 'bg-muted-foreground' : ok ? 'bg-[#16A34A]' : h.status === 'degraded' ? 'bg-[#F59E0B]' : 'bg-[#DC2626]';
  const title = !h ? 'Checking systems…' : ok ? 'All Systems Operational' : h.status === 'degraded' ? 'Degraded performance' : 'Service disruption';
  const sub = !h ? '' : h.uptime.percent !== null ? `${h.uptime.percent}% uptime · Last ${h.uptime.window_days} days` : `${h.components.filter((c) => c.status === 'ok').length}/${h.components.length} components OK · uptime not monitored`;
  if (compact) {
    return (
      <Link to="/admin/system" className="mx-auto flex size-10 items-center justify-center rounded-xl border bg-card" title={title} aria-label={title}>
        <span className={cn('size-2.5 rounded-full', tone)} />
      </Link>
    );
  }
  return (
    <Link to="/admin/system" className="block rounded-2xl border border-[#E5EDF7] bg-card p-3.5 transition-[box-shadow,border-color] duration-200 hover:border-sky/40 hover:shadow-soft dark:border-border" data-testid="system-status-card">
      <span className="flex items-center gap-2">
        <span className="relative flex size-2.5">
          {ok ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#16A34A] opacity-40 motion-reduce:hidden" /> : null}
          <span className={cn('relative inline-flex size-2.5 rounded-full', tone)} />
        </span>
        <span className="text-[13px] font-semibold">{title}</span>
      </span>
      {sub ? <span className="mt-1 block text-[11px] text-muted-foreground">{sub}</span> : null}
      {h?.data_source === 'demo' ? <span className="mt-1.5 inline-block rounded-full bg-simulated-soft px-1.5 py-0.5 text-[10px] font-semibold text-simulated">Demo data</span> : null}
    </Link>
  );
}

function Sidebar({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <Link to="/admin" onClick={onNavigate} className={cn('flex items-center gap-2 px-1.5 pt-1', compact && 'justify-center px-0')}>
        <LogoMark className="size-8" />
        {compact ? null : (
          <>
            <span className="text-[17px] font-semibold tracking-tight text-navy dark:text-foreground">VerifyFeed</span>
            <span className="rounded-md bg-deep px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase">Admin</span>
          </>
        )}
      </Link>
      <nav className="flex flex-col gap-1" aria-label="Analytics">
        {SIDEBAR.map((item) => (
          <SideLink key={item.to} item={item} compact={compact} onNavigate={onNavigate} />
        ))}
        <div className="my-2 h-px bg-[#E5EDF7] dark:bg-border" />
        <SideLink item={{ to: '/admin/settings', label: 'Settings', icon: Settings2Icon }} compact={compact} onNavigate={onNavigate} />
        <SideLink item={{ to: '/', label: 'Back to workspace', icon: ArrowLeftIcon, end: true }} compact={compact} onNavigate={onNavigate} />
      </nav>
      <div className="mt-auto">
        <StatusCard compact={compact} />
      </div>
    </div>
  );
}

function Notifications() {
  const { params } = useAnalyticsParams();
  const navigate = useNavigate();
  const analytics = useAnalytics({ start: params.start, end: params.end, compare: 'none', interval: 'day' });
  const activity = useActivity({ limit: 5 });
  const alerts = analytics.data?.alerts ?? [];
  const [open, setOpen] = useState(false);
  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative rounded-xl" aria-label={`Notifications${alerts.length ? ` (${alerts.length} alerts)` : ''}`} data-testid="notifications">
          <BellIcon />
          {alerts.length ? <span className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-[#DC2626] text-[9px] font-bold text-white">{alerts.length}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[22rem] p-0">
        <div className="border-b px-4 py-3">
          <p className="text-sm font-semibold">Notifications</p>
        </div>
        <div className="max-h-96 overflow-y-auto p-2">
          {alerts.length ? <p className="px-2 pt-1 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Needs attention</p> : null}
          {alerts.map((al) => {
            const meta = ALERT_META[al.key];
            return (
              <button key={al.key} type="button" onClick={() => go(meta.to)} className="flex w-full items-start gap-3 rounded-xl p-2 text-left hover:bg-accent/70">
                <meta.icon className={cn('mt-0.5 size-4 shrink-0', al.severity === 'critical' ? 'text-[#DC2626]' : al.severity === 'warning' ? 'text-[#B45309]' : 'text-royal')} />
                <span>
                  <span className="block text-sm font-medium">{al.title}</span>
                  <span className="block text-xs text-muted-foreground">{al.detail}</span>
                </span>
              </button>
            );
          })}
          <p className="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Recent activity</p>
          {activity.data?.items.map((it) => {
            const href = activityHref(it);
            return (
              <button key={it.id} type="button" disabled={!href} onClick={() => href && go(href)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left enabled:hover:bg-accent/70">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{it.title}</span>
                  <span className="block text-xs text-muted-foreground">{relativeTime(it.at)}</span>
                </span>
              </button>
            );
          }) ?? <Skeleton className="m-2 h-16" />}
        </div>
        <div className="border-t p-2">
          <Button variant="ghost" size="sm" className="w-full" onClick={() => go('/admin/activity')}>
            View all activity
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ProfileMenu() {
  const me = useMe();
  const client = useClient();
  const clear = useSession((s) => s.clear);
  const setDemoUser = useSession((s) => s.setDemoUser);
  const demoUserId = useSession((s) => s.demoUserId);
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const user = me.data?.user;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex items-center gap-2.5 rounded-xl py-1 pr-2 pl-1 transition-colors hover:bg-secondary" data-testid="profile-menu">
          <span className="flex size-9 items-center justify-center rounded-full bg-gradient-to-br from-royal to-deep text-sm font-semibold text-white">{user?.display_name.slice(0, 1) ?? '·'}</span>
          <span className="hidden text-left leading-tight sm:block">
            <span className="block text-sm font-semibold">{user?.display_name ?? '…'}</span>
            <span className="block text-xs text-muted-foreground">Platform administrator</span>
          </span>
          <ChevronDownIcon className="size-4 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60">
        <DropdownMenuLabel className="truncate">{user?.email}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => navigate('/')}>
          <ArrowLeftIcon /> Back to workspace
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/admin/settings')}>
          <Settings2Icon /> Admin settings
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme(isDark ? 'light' : 'dark')}>
          {isDark ? <SunIcon /> : <MoonIcon />} {isDark ? 'Light theme' : 'Dark theme'}
        </DropdownMenuItem>
        {client.kind === 'demo' ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Demo identity (not a security boundary)</DropdownMenuLabel>
            {DEMO_USERS.map((u) => (
              <DropdownMenuItem
                key={u.id}
                onSelect={async () => {
                  setDemoUser(u.id);
                  await qc.invalidateQueries();
                }}
                className={cn(u.id === demoUserId && 'font-semibold')}
              >
                {u.display_name} · {u.role}
              </DropdownMenuItem>
            ))}
          </>
        ) : (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={async () => {
                await client.logout().catch(() => undefined);
                clear();
              }}
            >
              <LogOutIcon /> Sign out
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Forbidden({ role }: { role: string }) {
  const setDemoUser = useSession((s) => s.setDemoUser);
  const client = useClient();
  const qc = useQueryClient();
  const admin = DEMO_USERS.find((u) => u.role === 'admin');
  return (
    <div className="flex min-h-svh items-center justify-center bg-[#F7FAFF] p-6 dark:bg-background">
      <div className="max-w-md space-y-4 text-center" data-testid="admin-forbidden">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#DC2626]/10 text-[#DC2626]">
          <ShieldAlertIcon className="size-6" />
        </span>
        <h1 className="text-xl font-semibold">Administrators only</h1>
        <p className="text-sm text-muted-foreground">
          Platform analytics, subscription metrics and system health are restricted to administrators. You are signed in as a <span className="font-medium text-foreground">{role}</span>. The server checks this on every request.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="outline" asChild>
            <Link to="/">Back to workspace</Link>
          </Button>
          {client.kind === 'demo' && admin ? (
            <Button
              onClick={async () => {
                setDemoUser(admin.id);
                await qc.invalidateQueries();
              }}
            >
              Switch demo identity to {admin.display_name}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function AdminShell() {
  useThemeClass();
  const client = useClient();
  const token = useSession((s) => s.token);
  const me = useMe();
  const location = useLocation();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => setDrawer(false), [location.pathname]);
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [location.hash, location.pathname]);

  if (client.kind === 'connected' && !token) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (me.isPending) {
    return (
      <div className="flex min-h-svh gap-6 bg-[#F7FAFF] p-6 dark:bg-background">
        <Skeleton className="hidden h-[calc(100svh-3rem)] w-60 rounded-2xl lg:block" />
        <div className="flex-1 space-y-4">
          <Skeleton className="h-12 w-72" />
          <div className="grid gap-4 md:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-36 rounded-2xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }
  if (me.isError) return <EmptyState title="Could not verify your account" description="Sign in again to open the admin dashboard." />;
  if (me.data.user.role !== 'admin') return <Forbidden role={me.data.user.role} />;

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-svh bg-[#F7FAFF] text-[#334155] dark:bg-background dark:text-foreground">
        <motion.aside
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.45, ease: EASE }}
          className="sticky top-0 hidden h-svh w-[76px] shrink-0 border-r border-[#E5EDF7] bg-white md:block lg:w-[256px] dark:border-border dark:bg-card print:hidden"
        >
          <div className="h-full lg:hidden">
            <Sidebar compact />
          </div>
          <div className="hidden h-full lg:block">
            <Sidebar />
          </div>
        </motion.aside>

        <AnimatePresence>
          {drawer ? (
            <>
              <motion.div className="fixed inset-0 z-40 bg-navy/30 backdrop-blur-[2px] md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
              <motion.aside
                className="fixed inset-y-0 left-0 z-50 w-72 overflow-y-auto border-r bg-white shadow-elevated md:hidden dark:bg-card"
                initial={{ x: -300 }}
                animate={{ x: 0 }}
                exit={{ x: -300 }}
                transition={{ duration: 0.25, ease: EASE }}
                role="dialog"
                aria-label="Navigation"
              >
                <Button variant="ghost" size="icon-sm" className="absolute top-4 right-3" aria-label="Close navigation" onClick={() => setDrawer(false)}>
                  <XIcon />
                </Button>
                <Sidebar onNavigate={() => setDrawer(false)} />
                <nav className="border-t p-4" aria-label="Sections">
                  {TOPNAV.slice(1, 3).map((n) => (
                    <NavLink key={n.to} to={n.to} className="block rounded-xl px-3 py-2 text-sm font-medium hover:bg-secondary">
                      {n.label}
                    </NavLink>
                  ))}
                </nav>
              </motion.aside>
            </>
          ) : null}
        </AnimatePresence>

        <div className="flex min-w-0 flex-1 flex-col">
          <motion.header
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: EASE, delay: 0.05 }}
            className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-[#E5EDF7] bg-white/90 px-4 backdrop-blur-md md:px-6 dark:border-border dark:bg-card/90 print:hidden"
          >
            <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open navigation" onClick={() => setDrawer(true)}>
              <MenuIcon />
            </Button>
            <nav className="flex min-w-0 items-center gap-1 overflow-x-auto" aria-label="Admin sections">
              {TOPNAV.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) =>
                    cn(
                      'relative shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-200',
                      isActive ? 'text-white' : 'text-[#334155] hover:bg-[#EEF5FF] hover:text-deep dark:text-muted-foreground dark:hover:bg-secondary',
                      !isActive && n.label !== 'Dashboard' && 'max-sm:hidden',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive ? <motion.span layoutId="admin-top" className="absolute inset-0 rounded-full bg-deep dark:bg-primary" transition={{ duration: 0.24, ease: EASE }} /> : null}
                      <span className="relative">{n.label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
            <div className="ml-auto flex items-center gap-1">
              {client.kind === 'demo' ? (
                <Badge tone="simulated" className="mr-1 max-lg:hidden">
                  Demo mode
                </Badge>
              ) : null}
              <Notifications />
              <Button variant="ghost" size="icon" className="rounded-xl max-sm:hidden" aria-label="Admin settings" asChild>
                <Link to="/admin/settings">
                  <Settings2Icon />
                </Link>
              </Button>
              <div className="mx-1 h-8 w-px bg-[#E5EDF7] dark:bg-border" />
              <ProfileMenu />
            </div>
          </motion.header>
          <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 md:px-8 md:py-8">
            <Outlet />
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}

