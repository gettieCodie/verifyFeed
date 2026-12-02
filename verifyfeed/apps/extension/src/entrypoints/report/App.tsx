import type { BillingInterval } from '@verifyfeed/contracts';
import { errorMessage } from '@verifyfeed/sdk';
import {
  Alert,
  AlertDescription,
  Button,
  CheckoutView,
  cn,
  EmptyState,
  type HistoryType,
  HistoryList,
  HistoryToolbar,
  Logo,
  ModeBadge,
  ScanReport,
  Skeleton,
  SubscriptionOverview,
  UsageMeter,
} from '@verifyfeed/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftIcon, CreditCardIcon, DownloadIcon, HistoryIcon, Settings2Icon, Trash2Icon } from 'lucide-react';
import { useDeferredValue, useState, useSyncExternalStore } from 'react';
import { browser } from 'wxt/browser';
import { useClient, useMeta, useNeedsSignIn, usePlans, useScan, useSubscription } from '@/components/ExtensionRoot';
import { ScanActions } from '@/components/ScanActions';
import { useExt } from '@/components/state';

function useHash(): string {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('hashchange', cb);
      return () => window.removeEventListener('hashchange', cb);
    },
    () => window.location.hash,
  );
}

const go = (hash: string) => {
  window.location.hash = hash;
};

function downloadJson(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function FullReport({ scanId }: { scanId: string }) {
  const scan = useScan(scanId);
  const sub = useSubscription();
  const client = useClient();
  const qc = useQueryClient();
  const del = useMutation({
    mutationFn: () => client.deleteScan(scanId),
    onSuccess: async () => {
      await qc.invalidateQueries();
      go('#/history');
    },
  });
  const exp = useMutation({ mutationFn: () => client.exportScan(scanId), onSuccess: (d) => downloadJson(`verifyfeed-scan-${d.id}.json`, d) });
  if (scan.isPending) return <Skeleton className="h-96 rounded-2xl" />;
  if (scan.isError) return <EmptyState title="Scan unavailable" description={errorMessage(scan.error)} />;
  const canExport = sub.data ? sub.data.plan.entitlements.export || !sub.data.usage.enforced : false;
  return (
    <div className="space-y-4">
      <ScanReport
        scan={scan.data}
        upgradeAction={<Button onClick={() => go('#/subscription')}>See plans</Button>}
        actions={
          <div className="flex w-full flex-wrap items-start gap-2">
            <div className="min-w-64 flex-1">
              <ScanActions scan={scan.data} showOpen={false} />
            </div>
            {scan.data.status === 'completed' ? (
              <Button variant="ghost" size="sm" disabled={exp.isPending} onClick={() => (canExport ? exp.mutate() : go('#/subscription'))} title={canExport ? 'Download JSON' : 'Exports are part of Pro'}>
                <DownloadIcon /> Export
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive"
              disabled={del.isPending}
              onClick={() => {
                if (window.confirm('Delete this scan and any stored media? This cannot be undone.')) del.mutate();
              }}
            >
              <Trash2Icon /> Delete
            </Button>
          </div>
        }
      />
      {del.isError || exp.isError ? (
        <Alert tone="destructive">
          <AlertDescription>{errorMessage(del.error ?? exp.error)}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

function History() {
  const client = useClient();
  const settings = useExt((s) => s.settings);
  const demoUserId = useExt((s) => s.demoUserId);
  const [q, setQ] = useState('');
  const [type, setType] = useState<HistoryType>('all');
  const query = useDeferredValue(q);
  const scans = useQuery({
    queryKey: ['scans', settings.mode, demoUserId, 'history', query, type],
    queryFn: () => client.listScans({ limit: 100, q: query, sourceType: type === 'all' ? undefined : type }),
    refetchInterval: (qq) => (qq.state.data?.items.some((s) => s.status === 'queued' || s.status === 'processing') ? 1500 : false),
  });
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Scan History</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {settings.mode === 'demo' ? 'Your analyzed content and verification reports, stored in this browser (demo mode).' : `Synced with ${settings.apiBaseUrl}, the same records reviewers see.`}
        </p>
      </div>
      <HistoryToolbar query={q} onQuery={setQ} type={type} onType={setType} />
      {scans.isPending ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : scans.isError ? (
        <EmptyState title="History unavailable" description={errorMessage(scans.error)} />
      ) : scans.data.items.length ? (
        <HistoryList scans={scans.data.items} onSelect={(id) => go(`#/scan/${id}`)} />
      ) : (
        <EmptyState icon={HistoryIcon} title={q || type !== 'all' ? 'No matching scans' : 'No scans yet'} description="Scans you start from the popup or the right-click menu appear here." />
      )}
    </div>
  );
}

function Subscription() {
  const client = useClient();
  const qc = useQueryClient();
  const sub = useSubscription();
  const plans = usePlans();
  const done = () => qc.invalidateQueries({ queryKey: ['subscription'] });
  const cancel = useMutation({ mutationFn: () => client.cancelSubscription(), onSuccess: done });
  const resume = useMutation({ mutationFn: () => client.resumeSubscription(), onSuccess: done });
  const downgrade = useMutation({ mutationFn: () => client.checkout('free', 'month'), onSuccess: done });
  if (!sub.data || !plans.data) return sub.isError ? <EmptyState title="Subscription unavailable" description={errorMessage(sub.error)} /> : <Skeleton className="h-96 rounded-2xl" />;
  const err = cancel.error ?? resume.error ?? downgrade.error;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Subscription</h1>
      <SubscriptionOverview
        sub={sub.data}
        catalog={plans.data}
        onChoosePlan={(p, i) => go(`#/checkout/${p.id}/${i}`)}
        onDowngrade={() => downgrade.mutate()}
        onCancel={() => cancel.mutate()}
        onResume={() => resume.mutate()}
        pending={cancel.isPending || resume.isPending || downgrade.isPending}
        error={err ? errorMessage(err) : null}
      />
    </div>
  );
}

function Checkout({ planId, initial }: { planId: string; initial: BillingInterval }) {
  const client = useClient();
  const qc = useQueryClient();
  const plans = usePlans();
  const [interval, setPlanInterval] = useState<BillingInterval>(initial);
  const checkout = useMutation({ mutationFn: () => client.checkout(planId, interval), onSuccess: () => qc.invalidateQueries() });
  const plan = plans.data?.plans.find((p) => p.id === planId);
  if (!plans.data) return <Skeleton className="h-96 rounded-2xl" />;
  if (!plan) return <EmptyState title="Unknown plan" />;
  return (
    <CheckoutView
      catalog={plans.data}
      plan={plan}
      interval={interval}
      onInterval={setPlanInterval}
      onConfirm={() => checkout.mutate()}
      onBack={() => go('#/subscription')}
      pending={checkout.isPending}
      error={checkout.error ? errorMessage(checkout.error) : null}
      result={checkout.data}
      doneAction={<Button onClick={() => go('#/history')}>Back to Scan History</Button>}
    />
  );
}

const NAV = [
  { hash: '#/history', label: 'Scan History', icon: HistoryIcon, match: /^#\/(history|scan)/ },
  { hash: '#/subscription', label: 'Subscription', icon: CreditCardIcon, match: /^#\/(subscription|checkout)/ },
];

export function ReportApp() {
  const hash = useHash() || '#/history';
  const settings = useExt((s) => s.settings);
  const meta = useMeta();
  const needsSignIn = useNeedsSignIn();
  const sub = useSubscription();
  const scanId = /^#\/scan\/([\w-]+)/.exec(hash)?.[1];
  const checkout = /^#\/checkout\/([\w-]+)(?:\/(month|year))?/.exec(hash);

  return (
    <div className="flex min-h-svh bg-background">
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col gap-6 border-r bg-card/70 p-4 md:flex">
        <Logo className="px-2 pt-1" />
        <nav className="flex flex-col gap-1" aria-label="Main">
          {NAV.map((n) => (
            <a
              key={n.hash}
              href={n.hash}
              className={cn(
                'flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground',
                n.match.test(hash) && 'bg-accent text-accent-foreground',
              )}
            >
              <n.icon className="size-4" /> {n.label}
            </a>
          ))}
          <button type="button" onClick={() => void browser.runtime.openOptionsPage()} className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground">
            <Settings2Icon className="size-4" /> Settings
          </button>
        </nav>
        {sub.data ? (
          <a href="#/subscription" className="mt-auto block space-y-2 rounded-2xl border bg-gradient-to-br from-accent/70 to-card p-3">
            <span className="text-sm font-semibold">{sub.data.plan.name} Plan</span>
            <UsageMeter usage={sub.data.usage} compact />
          </a>
        ) : null}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b bg-background/85 px-6 backdrop-blur">
          <Logo className="md:hidden" />
          <span className="ml-auto">{settings.mode === 'demo' ? <ModeBadge mode="offline-demo" /> : meta.data ? <ModeBadge mode={meta.data.analysis_mode} /> : null}</span>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-6 py-8">
          {needsSignIn ? (
            <EmptyState title="Not signed in" description="Sign in from settings to see your scans." action={<Button onClick={() => void browser.runtime.openOptionsPage()}>Settings</Button>} />
          ) : scanId ? (
            <>
              <a href="#/history" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                <ArrowLeftIcon className="size-4" /> Detailed Report
              </a>
              <FullReport scanId={scanId} />
            </>
          ) : checkout ? (
            <Checkout planId={checkout[1]!} initial={(checkout[2] as BillingInterval | undefined) ?? 'month'} />
          ) : hash.startsWith('#/subscription') ? (
            <Subscription />
          ) : (
            <History />
          )}
        </main>
      </div>
    </div>
  );
}
