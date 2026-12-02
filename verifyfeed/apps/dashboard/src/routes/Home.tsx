import { errorMessage } from '@verifyfeed/sdk';
import { Button, Card, EmptyState, HistoryList, ScanResultCard, Skeleton, UsageMeter } from '@verifyfeed/ui';
import { ArrowRightIcon, ClipboardListIcon, HistoryIcon, NewspaperIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { Link, useNavigate } from 'react-router';
import { useCases, useMe, useScan, useScans, useSubscription } from '../lib/queries';

function QueueTiles() {
  const cases = useCases('all');
  const tiles = [
    { key: 'open', label: 'Pending', hint: 'Awaiting a reviewer' },
    { key: 'in_review', label: 'In Review', hint: 'Assigned and in progress' },
    { key: 'resolved', label: 'Resolved', hint: 'Published resolutions' },
  ] as const;
  return (
    <div className="grid gap-4 sm:grid-cols-3" data-testid="queue-tiles">
      {tiles.map((t, i) => (
        <motion.div key={t.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
          <Link to={`/queue?status=${t.key}`} className="block rounded-2xl border bg-card p-5 shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-elevated">
            <p className="text-sm text-muted-foreground">{t.label}</p>
            <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{cases.data ? (cases.data.counts[t.key] ?? 0) : '–'}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t.hint}</p>
          </Link>
        </motion.div>
      ))}
    </div>
  );
}

export function HomePage() {
  const me = useMe();
  const sub = useSubscription();
  const scans = useScans({ scope: 'mine', limit: 5 });
  const latest = scans.data?.items.find((s) => s.status === 'completed') ?? scans.data?.items[0];
  const latestDetail = useScan(latest?.id);
  const navigate = useNavigate();
  const isReviewer = me.data?.user.role === 'reviewer' || me.data?.user.role === 'admin';

  return (
    <div className="space-y-8">
      <div className="relative overflow-hidden rounded-3xl border bg-card p-8 shadow-soft">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-60 [mask-image:linear-gradient(to_left,black,transparent_70%)]" />
        <div className="pointer-events-none absolute inset-0 bg-glow" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-xl space-y-2">
            <p className="text-sm font-medium text-primary">Welcome back{me.data ? `, ${me.data.user.display_name.split(' ')[0]}` : ''}</p>
            <h1 className="text-3xl font-semibold tracking-tight">Verify what you see. Trust what you share.</h1>
            <p className="text-sm text-muted-foreground">Scan images, video, audio and text, review the evidence, and escalate doubtful content to human fact-checkers.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isReviewer ? (
              <Button asChild>
                <Link to="/queue">
                  <ClipboardListIcon /> Open Fact-Check Queue
                </Link>
              </Button>
            ) : null}
            <Button variant="outline" asChild>
              <a href="/demo-feed" target="_blank" rel="noreferrer">
                <NewspaperIcon /> Try the demo feed
              </a>
            </Button>
          </div>
        </div>
      </div>

      {isReviewer ? <QueueTiles /> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">Latest result</h2>
              {latest ? (
                <Link to={`/scans/${latest.id}`} className="text-sm text-primary hover:underline">
                  Open report
                </Link>
              ) : null}
            </div>
            {scans.isPending || (latest && latestDetail.isPending) ? (
              <Skeleton className="h-48 rounded-2xl" />
            ) : latestDetail.data ? (
              <ScanResultCard scan={latestDetail.data} onViewReport={() => navigate(`/scans/${latestDetail.data.id}`)} />
            ) : (
              <EmptyState icon={HistoryIcon} title="No scans yet" description="Start with “New Scan”, or right-click media in Chrome with the extension installed." />
            )}
          </Card>
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Recent scans</h2>
              <Link to="/scans" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                Scan History <ArrowRightIcon className="size-3.5" />
              </Link>
            </div>
            {scans.isError ? (
              <EmptyState title="Could not load scans" description={errorMessage(scans.error)} />
            ) : scans.data?.items.length ? (
              <HistoryList scans={scans.data.items} onSelect={(id) => navigate(`/scans/${id}`)} />
            ) : scans.isPending ? (
              <Skeleton className="h-40 rounded-2xl" />
            ) : null}
          </section>
        </div>

        <aside className="space-y-4">
          <Card className="space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">{sub.data ? `${sub.data.plan.name} Plan` : 'Plan'}</h2>
              <Link to="/subscription" className="text-sm text-primary hover:underline">
                Manage
              </Link>
            </div>
            {sub.data ? <UsageMeter usage={sub.data.usage} /> : <Skeleton className="h-12" />}
            {sub.data?.plan.id === 'free' && sub.data.usage.enforced ? (
              <Button className="w-full" asChild>
                <Link to="/subscription">Upgrade to Pro</Link>
              </Button>
            ) : null}
          </Card>
          <Card className="space-y-2 p-5 text-sm">
            <h2 className="text-base font-semibold">How results work</h2>
            <p className="text-muted-foreground">
              Percentages come only from evaluated detectors. Context such as dates and places is flagged for human review, and doubtful posts can be escalated to fact-checkers.
            </p>
          </Card>
        </aside>
      </div>
    </div>
  );
}
