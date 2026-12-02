import { Card, CardContent, CardDescription, CardHeader, CardTitle, cn } from '@verifyfeed/ui';
import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import { DemoIdentity } from '../components/AppShell';
import { API_BASE_URL, useClient } from '../lib/client';
import { useMe, useMeta } from '../lib/queries';
import { useUi } from '../stores/session';

const THEMES = [
  { value: 'light', label: 'Light', icon: SunIcon },
  { value: 'dark', label: 'Dark', icon: MoonIcon },
  { value: 'system', label: 'System', icon: MonitorIcon },
] as const;

export function SettingsPage() {
  const client = useClient();
  const me = useMe();
  const meta = useMeta();
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
            {THEMES.map((t) => (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={theme === t.value}
                onClick={() => setTheme(t.value)}
                className={cn('flex flex-col items-center gap-2 rounded-xl border p-4 text-sm transition-colors hover:bg-secondary', theme === t.value && 'border-primary bg-accent text-accent-foreground')}
              >
                <t.icon className="size-5" /> {t.label}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>{client.kind === 'demo' ? 'Demo mode uses seeded identities stored in this browser.' : `Signed in to ${API_BASE_URL}.`}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {me.data ? (
            <dl className="grid grid-cols-[8rem_1fr] gap-y-1.5">
              <dt className="text-muted-foreground">Name</dt>
              <dd>{me.data.user.display_name}</dd>
              <dt className="text-muted-foreground">Email</dt>
              <dd>{me.data.user.email}</dd>
              <dt className="text-muted-foreground">Role</dt>
              <dd className="capitalize">{me.data.user.role}</dd>
            </dl>
          ) : null}
          {client.kind === 'demo' ? <DemoIdentity /> : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Analysis</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          {meta.data ? (
            <dl className="grid grid-cols-[8rem_1fr] gap-y-1.5">
              <dt className="text-muted-foreground">Mode</dt>
              <dd>{meta.data.analysis_mode === 'demo' ? 'Demo (simulated results)' : 'Real analysis'}</dd>
              <dt className="text-muted-foreground">Detectors</dt>
              <dd>{meta.data.detectors.map((d) => d.name).join(', ')}</dd>
              <dt className="text-muted-foreground">Retention</dt>
              <dd>Scans follow your plan’s history window ({meta.data.retention_days} days on the default plan).</dd>
            </dl>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
