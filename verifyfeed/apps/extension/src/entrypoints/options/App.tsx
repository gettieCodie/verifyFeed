import { zodResolver } from '@hookform/resolvers/zod';
import { DEMO_USERS, DemoClient, errorMessage, HttpClient } from '@verifyfeed/sdk';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  cn,
  FieldError,
  Input,
  Label,
  Logo,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@verifyfeed/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2Icon, FlaskConicalIcon, Loader2Icon, LogOutIcon, RotateCcwIcon, ServerIcon } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { browser } from 'wxt/browser';
import { z } from 'zod';
import { useClient, useMeta } from '@/components/ExtensionRoot';
import { useExt } from '@/components/state';
import { getToken, KEYS, originPattern, saveSettings, setSession } from '@/lib/storage';

const serverSchema = z.object({
  apiBaseUrl: z
    .url({ protocol: /^https?$/, error: 'Enter the server address, e.g. http://localhost:8000' })
    .refine((u) => u.startsWith('https://') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u), 'Use https:// (plain http is only allowed for localhost).'),
});
const loginSchema = z.object({ email: z.email('Enter a valid email address.'), password: z.string().min(1, 'Enter your password.') });

function ModeCard({ active, onClick, icon: Icon, title, description, testId }: { active: boolean; onClick: () => void; icon: typeof ServerIcon; title: string; description: string; testId: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      data-testid={testId}
      className={cn('flex flex-1 flex-col gap-1.5 rounded-xl border p-4 text-left transition-all hover:bg-secondary/50', active && 'border-primary ring-2 ring-primary/20')}
    >
      <span className="flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4" /> {title}
        {active ? <CheckCircle2Icon className="ml-auto size-4 text-primary" /> : null}
      </span>
      <span className="text-xs leading-relaxed text-muted-foreground">{description}</span>
    </button>
  );
}

export function OptionsApp() {
  const settings = useExt((s) => s.settings);
  const user = useExt((s) => s.user);
  const demoUserId = useExt((s) => s.demoUserId);
  const client = useClient();
  const meta = useMeta();
  const qc = useQueryClient();

  const serverForm = useForm<z.infer<typeof serverSchema>>({ resolver: zodResolver(serverSchema), values: { apiBaseUrl: settings.apiBaseUrl } });
  const loginForm = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  const connect = useMutation({
    mutationFn: async ({ apiBaseUrl }: z.infer<typeof serverSchema>) => {
      // Must be the first await: permission prompts require the click's user gesture.
      const granted = await browser.permissions.request({ origins: [originPattern(apiBaseUrl)] });
      if (!granted) throw new Error('VerifyFeed needs permission to contact this server.');
      const probe = new HttpClient({ baseUrl: apiBaseUrl, getToken: () => null });
      const info = await probe.meta();
      await setSession(null, null);
      await saveSettings({ mode: 'connected', apiBaseUrl: apiBaseUrl.replace(/\/+$/, '') });
      return info;
    },
  });

  const login = useMutation({
    mutationFn: async (v: z.infer<typeof loginSchema>) => {
      const res = await client.login(v.email, v.password);
      await setSession(res.token, res.user);
      return res;
    },
    onSuccess: () => loginForm.reset(),
  });

  const logout = useMutation({
    mutationFn: async () => {
      if ((await getToken()) !== null) await client.logout().catch(() => undefined);
      await setSession(null, null);
    },
  });

  return (
    <div className="min-h-svh bg-background">
      <div className="mx-auto max-w-2xl space-y-6 px-6 py-10">
        <header className="space-y-1">
          <Logo />
          <h1 className="pt-3 text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="text-sm text-muted-foreground">Choose how VerifyFeed analyses content and where your scan history lives.</p>
        </header>

        <Card>
          <CardHeader>
            <CardTitle>Mode</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row" role="radiogroup" aria-label="Mode">
            <ModeCard
              testId="mode-demo"
              active={settings.mode === 'demo'}
              onClick={() => void saveSettings({ ...settings, mode: 'demo' })}
              icon={FlaskConicalIcon}
              title="Demo"
              description="Works offline with seeded, simulated results. Nothing leaves your browser. Not real analysis."
            />
            <ModeCard
              testId="mode-connected"
              active={settings.mode === 'connected'}
              onClick={() => serverForm.handleSubmit((v) => connect.mutate(v))()}
              icon={ServerIcon}
              title="Connected"
              description="Scans go to your VerifyFeed server. History and fact-check cases sync with the reviewer dashboard."
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Server</CardTitle>
            <CardDescription>The extension only gets access to this one address, and only after you approve it.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" noValidate onSubmit={serverForm.handleSubmit((v) => connect.mutate(v))}>
              <div className="space-y-1.5">
                <Label htmlFor="api">API address</Label>
                <div className="flex gap-2">
                  <Input id="api" aria-invalid={!!serverForm.formState.errors.apiBaseUrl} {...serverForm.register('apiBaseUrl')} />
                  <Button type="submit" disabled={connect.isPending}>
                    {connect.isPending ? <Loader2Icon className="animate-spin" /> : null} Connect
                  </Button>
                </div>
                <FieldError>{serverForm.formState.errors.apiBaseUrl?.message}</FieldError>
              </div>
              {connect.isError ? (
                <Alert tone="destructive">
                  <AlertDescription>{errorMessage(connect.error)}</AlertDescription>
                </Alert>
              ) : null}
              {settings.mode === 'connected' && meta.data ? (
                <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <CheckCircle2Icon className="size-3.5 text-clear" /> Connected to {settings.apiBaseUrl}
                  <Badge tone={meta.data.analysis_mode === 'demo' ? 'simulated' : 'primary'}>{meta.data.analysis_mode === 'demo' ? 'server runs demo analysis' : 'real analysis'}</Badge>
                </p>
              ) : null}
            </form>
          </CardContent>
        </Card>

        {settings.mode === 'connected' ? (
          <Card>
            <CardHeader>
              <CardTitle>Account</CardTitle>
              <CardDescription>Your session token is kept in memory-only extension storage and is cleared when the browser closes.</CardDescription>
            </CardHeader>
            <CardContent>
              {user ? (
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium" data-testid="signed-in-as">
                      {user.display_name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {user.email} · {user.role}
                    </p>
                  </div>
                  <Button variant="outline" onClick={() => logout.mutate()} disabled={logout.isPending}>
                    <LogOutIcon /> Sign out
                  </Button>
                </div>
              ) : (
                <form className="space-y-3" noValidate onSubmit={loginForm.handleSubmit((v) => login.mutate(v))}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="email">Email</Label>
                      <Input id="email" type="email" autoComplete="username" {...loginForm.register('email')} />
                      <FieldError>{loginForm.formState.errors.email?.message}</FieldError>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="password">Password</Label>
                      <Input id="password" type="password" autoComplete="current-password" {...loginForm.register('password')} />
                      <FieldError>{loginForm.formState.errors.password?.message}</FieldError>
                    </div>
                  </div>
                  {login.isError ? (
                    <Alert tone="destructive">
                      <AlertDescription>{errorMessage(login.error)}</AlertDescription>
                    </Alert>
                  ) : null}
                  <Button type="submit" disabled={login.isPending}>
                    {login.isPending ? <Loader2Icon className="animate-spin" /> : null} Sign in
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Demo data</CardTitle>
              <CardDescription>Demo history is stored only in this browser. Identities are a demo convenience and grant no real permissions.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-end gap-3">
              <div className="min-w-56 flex-1 space-y-1.5">
                <Label>Act as</Label>
                <Select value={demoUserId} onValueChange={(v) => void browser.storage.local.set({ [KEYS.demoUserId]: v })}>
                  <SelectTrigger aria-label="Demo identity">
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
              </div>
              <Button
                variant="outline"
                onClick={async () => {
                  if (client instanceof DemoClient) await client.reset();
                  await qc.invalidateQueries();
                }}
              >
                <RotateCcwIcon /> Reset demo data
              </Button>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Privacy</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm leading-relaxed text-muted-foreground">
            <p>VerifyFeed reads a page only when you click the toolbar button or a VerifyFeed menu item. It never runs in the background on sites you visit.</p>
            <p>
              {settings.mode === 'connected'
                ? `Scans and uploaded media are stored on ${settings.apiBaseUrl}${meta.data ? ` and deleted after ${meta.data.retention_days} days` : ''}. You can delete any scan from its full report.`
                : 'In demo mode nothing is sent anywhere.'}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
