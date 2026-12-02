import { errorMessage } from '@verifyfeed/sdk';
import {
  Alert,
  AlertDescription,
  AuditTimeline,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CaseStatusBadge,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  EmptyState,
  ResolutionBadge,
  ScanReport,
  Skeleton,
  Textarea,
  relativeTime,
} from '@verifyfeed/ui';
import { ArrowLeftIcon, ArrowUpIcon, Loader2Icon, RotateCcwIcon, UserCheckIcon, UserMinusIcon } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ResolveForm } from '../components/ResolveForm';
import { useCase, useCaseMutations, useMe } from '../lib/queries';

function ReopenDialog({ onReopen, pending }: { onReopen: (reason: string) => Promise<unknown>; pending: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const valid = reason.trim().length >= 5;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="w-full">
          <RotateCcwIcon /> Reopen case
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reopen this case?</DialogTitle>
          <DialogDescription>The current resolution is withdrawn and the change is recorded in the audit log.</DialogDescription>
        </DialogHeader>
        <Textarea aria-label="Reason for reopening" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What changed?" />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={!valid || pending}
            onClick={async () => {
              await onReopen(reason.trim());
              setOpen(false);
              setReason('');
            }}
          >
            {pending ? <Loader2Icon className="animate-spin" /> : null} Reopen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CaseWorkspace() {
  const { caseId } = useParams();
  const detail = useCase(caseId);
  const me = useMe();
  const m = useCaseMutations(caseId ?? '');

  if (detail.isPending) {
    return (
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Skeleton className="h-96 rounded-2xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }
  if (detail.isError) return <EmptyState title="Case unavailable" description={errorMessage(detail.error)} />;

  const { case: c, scan, events } = detail.data;
  const myId = me.data?.user.id;
  const assignedToMe = c.assignee?.id === myId;

  return (
    <div className="space-y-6">
      <Link to="/queue" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Review queue
      </Link>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <ScanReport scan={scan} />
        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Fact-check case</CardTitle>
                <span className="ml-auto flex gap-1">
                  {c.priority === 'high' ? (
                    <Badge tone="signal">
                      <ArrowUpIcon /> High
                    </Badge>
                  ) : null}
                  <CaseStatusBadge status={c.status} />
                </span>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <dl className="grid grid-cols-[6rem_1fr] gap-y-1.5">
                <dt className="text-muted-foreground">Requested</dt>
                <dd>
                  {c.requester.display_name} · {relativeTime(c.created_at)}
                </dd>
                <dt className="text-muted-foreground">Assignee</dt>
                <dd>{c.assignee?.display_name ?? 'Unassigned'}</dd>
              </dl>
              {c.requester_note ? <blockquote className="rounded-lg bg-secondary px-3 py-2 text-sm">“{c.requester_note}”</blockquote> : null}

              {c.status !== 'resolved' && myId ? (
                assignedToMe ? (
                  <Button variant="outline" size="sm" className="w-full" disabled={m.assign.isPending} onClick={() => m.assign.mutate(null)}>
                    <UserMinusIcon /> Unassign me
                  </Button>
                ) : (
                  <Button variant="secondary" size="sm" className="w-full" disabled={m.assign.isPending} onClick={() => m.assign.mutate(myId)} data-testid="assign-me">
                    <UserCheckIcon /> Assign to me
                  </Button>
                )
              ) : null}
              {m.assign.isError ? (
                <Alert tone="destructive">
                  <AlertDescription>{errorMessage(m.assign.error)}</AlertDescription>
                </Alert>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{c.status === 'resolved' ? 'Resolution' : 'Resolve'}</CardTitle>
            </CardHeader>
            <CardContent>
              {c.status === 'resolved' && c.resolution ? (
                <div className="space-y-3" data-testid="resolution">
                  <ResolutionBadge resolution={c.resolution} />
                  <p className="text-sm leading-relaxed">{c.resolution_note}</p>
                  <p className="text-xs text-muted-foreground">
                    By {c.resolved_by?.display_name} · {c.resolved_at ? relativeTime(c.resolved_at) : ''}
                  </p>
                  <ReopenDialog pending={m.reopen.isPending} onReopen={(r) => m.reopen.mutateAsync(r)} />
                </div>
              ) : (
                <ResolveForm pending={m.resolve.isPending} error={m.resolve.error} onSubmit={(v) => m.resolve.mutate(v)} />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Activity</CardTitle>
            </CardHeader>
            <CardContent>
              <AuditTimeline events={events} />
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
