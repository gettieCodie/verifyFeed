import { errorMessage } from '@verifyfeed/sdk';
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  EmptyState,
  HistoryList,
  HistoryToolbar,
  type HistoryType,
  ScanReport,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@verifyfeed/ui';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeftIcon, DownloadIcon, HistoryIcon, Loader2Icon, RefreshCwIcon, ShieldQuestionIcon, Trash2Icon } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useClient } from '../lib/client';
import { useInvalidateAll, useMe, useScan, useScans, useSubscription } from '../lib/queries';
import { useScanFilters } from '../stores/filters';

export function ScansPage() {
  const me = useMe();
  const { scope, setScope } = useScanFilters();
  const [q, setQ] = useState('');
  const [type, setType] = useState<HistoryType>('all');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const query = useDeferredValue(q);
  const isReviewer = me.data?.user.role === 'reviewer' || me.data?.user.role === 'admin';
  const scans = useScans({ scope: isReviewer ? scope : 'mine', limit: 100, q: query || undefined, sourceType: type === 'all' ? undefined : type });
  const navigate = useNavigate();
  const items = scans.data ? (sort === 'newest' ? scans.data.items : [...scans.data.items].reverse()) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Scan History</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your analyzed content and verification reports, synced between the extension and this dashboard.</p>
        </div>
        {isReviewer ? (
          <Tabs value={scope} onValueChange={(v) => setScope(v as 'mine' | 'all')}>
            <TabsList>
              <TabsTrigger value="mine">Mine</TabsTrigger>
              <TabsTrigger value="all">Everyone</TabsTrigger>
            </TabsList>
          </Tabs>
        ) : null}
      </div>
      <HistoryToolbar
        query={q}
        onQuery={setQ}
        type={type}
        onType={setType}
        trailing={
          <Select value={sort} onValueChange={(v) => setSort(v as 'newest' | 'oldest')}>
            <SelectTrigger className="h-10 w-32" aria-label="Sort">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest</SelectItem>
              <SelectItem value="oldest">Oldest</SelectItem>
            </SelectContent>
          </Select>
        }
      />
      {scans.isPending ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : scans.isError ? (
        <EmptyState title="Could not load scans" description={errorMessage(scans.error)} />
      ) : items.length === 0 ? (
        <EmptyState icon={HistoryIcon} title={q || type !== 'all' ? 'No matching scans' : 'No scans yet'} description="Use “New Scan”, or right-click media in Chrome with the VerifyFeed extension installed." />
      ) : (
        <HistoryList scans={items} onSelect={(id) => navigate(`/scans/${id}`)} />
      )}
    </div>
  );
}

function FactCheckButton({ scanId }: { scanId: string }) {
  const client = useClient();
  const invalidate = useInvalidateAll();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const request = useMutation({
    mutationFn: () => client.requestFactCheck(scanId, { note: note.trim() || null }),
    onSuccess: async () => {
      await invalidate();
      setOpen(false);
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button data-testid="request-fact-check">
          <ShieldQuestionIcon /> Escalate to Fact-Check Queue
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send to fact-checkers</DialogTitle>
          <DialogDescription>A human reviewer will look at this scan and its context. Add anything that helps.</DialogDescription>
        </DialogHeader>
        <Textarea aria-label="Note for reviewers" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Where did you see it? What seems off?" maxLength={2000} />
        {request.isError ? (
          <Alert tone="destructive">
            <AlertDescription>{errorMessage(request.error)}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => request.mutate()} disabled={request.isPending} data-testid="confirm-fact-check">
            {request.isPending ? <Loader2Icon className="animate-spin" /> : null} Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ScanPage() {
  const { scanId } = useParams();
  const scan = useScan(scanId);
  const me = useMe();
  const client = useClient();
  const invalidate = useInvalidateAll();
  const navigate = useNavigate();
  const del = useMutation({
    mutationFn: () => client.deleteScan(scanId!),
    onSuccess: async () => {
      await invalidate();
      navigate('/scans');
    },
  });
  const retry = useMutation({ mutationFn: () => client.retryScan(scanId!), onSuccess: () => invalidate() });
  const sub = useSubscription();
  const exp = useMutation({
    mutationFn: () => client.exportScan(scanId!),
    onSuccess: (d) => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: `verifyfeed-scan-${d.id}.json` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });

  if (scan.isPending) return <Skeleton className="h-96 rounded-2xl" />;
  if (scan.isError) return <EmptyState title="Scan unavailable" description={errorMessage(scan.error)} />;
  const s = scan.data;
  const isOwner = me.data?.user.id === s.owner.id;
  const isReviewer = me.data?.user.role === 'reviewer' || me.data?.user.role === 'admin';
  const canExport = isReviewer || Boolean(sub.data?.plan.entitlements.export);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/scans" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Detailed Report
      </Link>
      <ScanReport
        scan={s}
        upgradeAction={
          <Button asChild>
            <Link to="/subscription">See plans</Link>
          </Button>
        }
        actions={
          <>
            {s.status === 'completed' && !s.case ? <FactCheckButton scanId={s.id} /> : null}
            {s.case && isReviewer ? (
              <Button variant="secondary" asChild>
                <Link to={`/cases/${s.case.id}`}>Open case</Link>
              </Button>
            ) : null}
            {s.status === 'completed' ? (
              <Button variant="outline" onClick={() => (canExport ? exp.mutate() : navigate('/subscription'))} disabled={exp.isPending} title={canExport ? 'Download JSON' : 'Exports are part of Pro'}>
                <DownloadIcon /> Export
              </Button>
            ) : null}
            {s.status === 'failed' ? (
              <Button variant="outline" onClick={() => retry.mutate()} disabled={retry.isPending}>
                <RefreshCwIcon /> Retry
              </Button>
            ) : null}
            {isOwner || me.data?.user.role === 'admin' ? (
              <Button
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={() => {
                  if (window.confirm('Delete this scan, its media and its fact-check case? This cannot be undone.')) del.mutate();
                }}
                disabled={del.isPending}
              >
                <Trash2Icon /> Delete
              </Button>
            ) : null}
          </>
        }
      />
      {del.isError || retry.isError || exp.isError ? (
        <Alert tone="destructive">
          <AlertDescription>{errorMessage(del.error ?? retry.error ?? exp.error)}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
