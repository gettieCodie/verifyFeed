import type { CaseOut, CaseStatus } from '@verifyfeed/contracts';
import {
  absoluteTime,
  Badge,
  Button,
  EmptyState,
  ResolutionBadge,
  ResultChip,
  ScanThumb,
  scanTitle,
  SimulatedBadge,
  Skeleton,
  sourceTypeMeta,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@verifyfeed/ui';
import { errorMessage } from '@verifyfeed/sdk';
import { ArrowUpIcon, ChevronRightIcon, InboxIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useCases } from '../lib/queries';
import { useQueueFilters } from '../stores/filters';

const TABS: { value: CaseStatus | 'all'; label: string }[] = [
  { value: 'open', label: 'Pending' },
  { value: 'in_review', label: 'In Review' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'all', label: 'All' },
];

function CaseRow({ c }: { c: CaseOut }) {
  return (
    <motion.li layout="position" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
      <Link to={`/cases/${c.id}`} className="group flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-secondary/60" data-testid="case-row">
        <ScanThumb scan={c.scan} className="size-14" />
        <span className="w-16 shrink-0 text-sm font-medium max-sm:hidden">{sourceTypeMeta[c.scan.source_type].label}</span>
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex items-center gap-2">
            {c.priority === 'high' ? (
              <Badge tone="signal">
                <ArrowUpIcon /> High
              </Badge>
            ) : null}
            <span className="truncate text-sm font-medium group-hover:text-primary">{scanTitle(c.scan)}</span>
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            <ResultChip scan={c.scan} />
            {c.scan.simulated ? <SimulatedBadge className="px-1.5 text-[10px]" /> : null}
            {c.resolution ? <ResolutionBadge resolution={c.resolution} /> : null}
            {c.assignee ? <span className="text-xs text-muted-foreground">· {c.assignee.display_name}</span> : null}
          </span>
          {c.requester_note ? <span className="block truncate text-xs text-muted-foreground">“{c.requester_note}”</span> : null}
        </span>
        <span className="shrink-0 text-right text-xs text-muted-foreground max-md:hidden">
          Submitted
          <br />
          <time dateTime={c.created_at}>{absoluteTime(c.created_at)}</time>
        </span>
        <Button variant="outline" size="sm" className="shrink-0 rounded-full px-4 max-sm:hidden" tabIndex={-1}>
          {c.status === 'resolved' ? 'View' : 'Review'}
        </Button>
        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </motion.li>
  );
}

export function QueuePage() {
  const { status, mine, setStatus, setMine } = useQueueFilters();
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get('status') as CaseStatus | 'all' | null;
  useEffect(() => {
    if (fromUrl && TABS.some((t) => t.value === fromUrl) && fromUrl !== status) setStatus(fromUrl);
  }, [fromUrl, status, setStatus]);
  const cases = useCases(status, mine);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Fact-Check Queue</h1>
          <p className="mt-1 text-sm text-muted-foreground">Human review of escalated content, highest priority and oldest first.</p>
        </div>
        <label className="flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-sm shadow-soft">
          <Switch checked={mine} onCheckedChange={setMine} aria-label="Assigned to me" /> Assigned to me
        </label>
      </div>
      <div className="overflow-hidden rounded-2xl border bg-card shadow-soft">
        <Tabs
          value={status}
          onValueChange={(v) => {
            setStatus(v as CaseStatus | 'all');
            setParams({}, { replace: true });
          }}
        >
          <TabsList variant="underline" className="px-2">
            {TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="flex-none px-4">
                {t.label}
                {t.value !== 'all' && cases.data ? <span className="tabular-nums">({cases.data.counts[t.value] ?? 0})</span> : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {cases.isPending ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        ) : cases.isError ? (
          <div className="p-4">
            <EmptyState title="Could not load the queue" description={errorMessage(cases.error)} />
          </div>
        ) : cases.data.items.length === 0 ? (
          <div className="p-4">
            <EmptyState icon={InboxIcon} title="Nothing here" description="New fact-check requests from the extension and dashboard appear here." />
          </div>
        ) : (
          <ul className="divide-y">
            {cases.data.items.map((c) => (
              <CaseRow key={c.id} c={c} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
