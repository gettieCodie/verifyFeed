import type { Role } from '@verifyfeed/contracts';
import { DEMO_USERS, DemoClient } from '@verifyfeed/sdk';
import {
  Badge,
  Button,
  cn,
  Logo,
  ModeBadge,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Tooltip,
  UsageMeter,
} from '@verifyfeed/ui';
import { useQueryClient } from '@tanstack/react-query';
import {
  BarChart3Icon,
  ClipboardListIcon,
  CreditCardIcon,
  ExternalLinkIcon,
  HistoryIcon,
  HomeIcon,
  LogOutIcon,
  MoonIcon,
  NewspaperIcon,
  RotateCcwIcon,
  ScrollTextIcon,
  Settings2Icon,
  SunIcon,
} from 'lucide-react';
import { motion } from 'motion/react';
import { type ReactNode, useEffect } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router';
import { useClient } from '../lib/client';
import { useMe, useMeta, useSubscription } from '../lib/queries';
import { useSession, useUi } from '../stores/session';
import { NewScanDialog } from './NewScanDialog';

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

export const NAV: { to: string; label: string; icon: typeof HistoryIcon; roles?: Role[]; end?: boolean }[] = [
  { to: '/', label: 'Home', icon: HomeIcon, end: true },
  { to: '/scans', label: 'Scan History', icon: HistoryIcon },
  { to: '/queue', label: 'Fact-Check Queue', icon: ClipboardListIcon, roles: ['reviewer', 'admin'] },
  { to: '/subscription', label: 'Subscription', icon: CreditCardIcon },
  { to: '/admin', label: 'Admin analytics', icon: BarChart3Icon, roles: ['admin'] },
  { to: '/audit', label: 'Audit log', icon: ScrollTextIcon, roles: ['admin'] },
  { to: '/settings', label: 'Settings', icon: Settings2Icon },
];

export function DemoIdentity({ compact = false }: { compact?: boolean }) {
  const demoUserId = useSession((s) => s.demoUserId);
  const setDemoUser = useSession((s) => s.setDemoUser);
  const client = useClient();
  const qc = useQueryClient();
  return (
    <div className="space-y-2 rounded-2xl border border-simulated/25 bg-simulated-soft p-3">
      <p className="text-xs font-semibold text-simulated">Demo identity</p>
      <Select value={demoUserId} onValueChange={(v) => setDemoUser(v)}>
        <SelectTrigger className="h-8 bg-card text-xs" aria-label="Demo identity">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {DEMO_USERS.map((u) => (
            <SelectItem key={u.id} value={u.id}>
              {u.display_name} · {u.role}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!compact ? (
        <>
          <p className="text-[11px] leading-snug text-simulated/90">Switching identities is a demo convenience only. The real API enforces roles on the server.</p>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-full text-xs"
            onClick={async () => {
              if (client instanceof DemoClient) {
                await client.reset();
                await qc.invalidateQueries();
              }
            }}
          >
            <RotateCcwIcon /> Reset demo data
          </Button>
        </>
      ) : null}
    </div>
  );
}

function PlanCard() {
  const sub = useSubscription();
  if (!sub.data) return null;
  return (
    <Link to="/subscription" className="block space-y-2.5 rounded-2xl border bg-gradient-to-br from-accent/80 via-card to-card p-3.5 transition-shadow hover:shadow-soft" data-testid="sidebar-plan">
      <span className="flex items-center gap-2 text-sm font-semibold">
        <span className="flex size-6 items-center justify-center rounded-lg bg-primary text-[11px] text-primary-foreground">★</span>
        {sub.data.plan.name} Plan
      </span>
      <UsageMeter usage={sub.data.usage} compact />
    </Link>
  );
}

export function AppShell({ children }: { children?: ReactNode }) {
  useThemeClass();
  const client = useClient();
  const token = useSession((s) => s.token);
  const clear = useSession((s) => s.clear);
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const me = useMe();
  const meta = useMeta();
  const location = useLocation();

  if (client.kind === 'connected' && !token) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  const role = me.data?.user.role;
  const nav = NAV.filter((n) => !n.roles || (role && n.roles.includes(role)));
  const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div className="flex min-h-svh">
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col gap-6 overflow-y-auto border-r bg-card/70 p-4 backdrop-blur md:flex">
        <Link to="/" className="px-2 pt-1">
          <Logo />
        </Link>
        <nav className="flex flex-col gap-0.5" aria-label="Main">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cn(
                  'relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground',
                  isActive && 'text-accent-foreground',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive ? (
                    <motion.span layoutId="vf-nav" className="absolute inset-0 rounded-xl bg-accent" transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}>
                      <span className="absolute top-1/2 left-0 h-4 w-[3px] -translate-y-1/2 rounded-full bg-royal dark:bg-primary" />
                    </motion.span>
                  ) : null}
                  <n.icon className="relative size-4" />
                  <span className="relative">{n.label}</span>
                </>
              )}
            </NavLink>
          ))}
          <a href="/demo-feed" target="_blank" rel="noreferrer" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground">
            <NewspaperIcon className="size-4" />
            Demo feed
            <ExternalLinkIcon className="ml-auto size-3.5" />
          </a>
        </nav>
        <div className="mt-auto space-y-3">
          <PlanCard />
          {client.kind === 'demo' ? <DemoIdentity compact /> : null}
          {me.data ? (
            <div className="flex items-center gap-2 rounded-2xl border bg-card p-2.5">
              <span className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{me.data.user.display_name.slice(0, 1)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{me.data.user.display_name}</span>
                <span className="block text-xs text-muted-foreground capitalize">{me.data.user.role}</span>
              </span>
              {client.kind === 'connected' ? (
                <Tooltip content="Sign out">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Sign out"
                    onClick={async () => {
                      await client.logout().catch(() => undefined);
                      clear();
                    }}
                  >
                    <LogOutIcon />
                  </Button>
                </Tooltip>
              ) : null}
            </div>
          ) : (
            <Skeleton className="h-14 w-full rounded-2xl" />
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur-md md:px-8">
          <Logo className="md:hidden" withWordmark={false} />
          <nav className="flex gap-1 overflow-x-auto md:hidden" aria-label="Main mobile">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cn('rounded-lg px-2 py-1 text-sm whitespace-nowrap', isActive && 'bg-accent font-medium text-accent-foreground')}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {client.kind === 'demo' ? <ModeBadge mode="offline-demo" /> : meta.data ? <ModeBadge mode={meta.data.analysis_mode} /> : meta.isError ? <Badge tone="signal">API unreachable</Badge> : null}
            <NewScanDialog />
            <Tooltip content={isDark ? 'Light theme' : 'Dark theme'}>
              <Button variant="ghost" size="icon-sm" aria-label="Toggle theme" onClick={() => setTheme(isDark ? 'light' : 'dark')}>
                {isDark ? <SunIcon /> : <MoonIcon />}
              </Button>
            </Tooltip>
          </div>
        </header>
        <motion.main key={location.pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 md:px-8">
          {children ?? <Outlet />}
        </motion.main>
      </div>
    </div>
  );
}
