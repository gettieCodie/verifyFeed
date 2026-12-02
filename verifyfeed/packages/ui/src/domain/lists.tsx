import type { AuditEventOut, ScanSummary } from '@verifyfeed/contracts';
import { ShieldCheckIcon } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { AssessmentBadge, CaseStatusBadge, SimulatedBadge, StatusPill } from './badges';
import { absoluteTime, hostOf, relativeTime, scanTitle } from './format';
import { resolutionMeta, sourceTypeMeta } from './meta';
import { ScanThumb } from './result';

export function ScanRow({ scan, onSelect, selected, trailing }: { scan: ScanSummary; onSelect?: (id: string) => void; selected?: boolean; trailing?: ReactNode }) {
  const Icon = sourceTypeMeta[scan.source_type].icon;
  const host = hostOf(scan.page_url) ?? hostOf(scan.source_url);
  const body = (
    <>
      {scan.thumbnail_url ? (
        <ScanThumb scan={scan} className="size-9 rounded-lg" />
      ) : (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
          <Icon className="size-4" aria-hidden />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{scanTitle(scan)}</span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <time dateTime={scan.created_at} title={absoluteTime(scan.created_at)} className="shrink-0 whitespace-nowrap">
            {relativeTime(scan.created_at)}
          </time>
          {host ? <span className="min-w-0 truncate">· {host}</span> : null}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {scan.status === 'completed' && scan.assessment ? <AssessmentBadge assessment={scan.assessment} /> : <StatusPill status={scan.status} />}
        <span className="flex gap-1">
          {scan.simulated || scan.mode === 'demo' ? <SimulatedBadge className="px-1.5 text-[10px]" /> : null}
          {scan.case_status ? <CaseStatusBadge status={scan.case_status} /> : null}
        </span>
      </span>
      {trailing}
    </>
  );
  const cls = cn('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors', onSelect && 'hover:bg-secondary/70', selected && 'bg-secondary');
  return (
    <motion.li layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} data-testid="scan-row" data-scan-id={scan.id}>
      {onSelect ? (
        <button type="button" className={cls} onClick={() => onSelect(scan.id)} aria-current={selected ? 'true' : undefined}>
          {body}
        </button>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </motion.li>
  );
}

const actionLabel: Record<string, string> = {
  'scan.created': 'submitted the scan',
  'scan.deleted': 'deleted the scan',
  'scan.retried': 'retried the scan',
  'case.opened': 'requested a fact-check',
  'case.assigned': 'changed the assignee',
  'case.resolved': 'resolved the case',
  'case.reopened': 'reopened the case',
  'auth.login': 'signed in',
  'auth.register': 'registered',
  'retention.purged': 'purged expired scans',
  'scan.exported': 'exported the report',
  'billing.subscribed': 'changed plan',
  'billing.canceled': 'canceled the subscription',
  'billing.resumed': 'resumed the subscription',
};

export function AuditTimeline({ events }: { events: AuditEventOut[] }) {
  return (
    <ol className="relative space-y-4 border-l pl-5" data-testid="audit-timeline">
      {events.map((e) => {
        const resolution = typeof e.data.resolution === 'string' ? (e.data.resolution as keyof typeof resolutionMeta) : null;
        const note = (e.data.note ?? e.data.reason) as string | undefined;
        return (
          <li key={e.id} className="relative">
            <span className="absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-card bg-primary ring-4 ring-accent" />
            <p className="text-sm">
              <span className="font-medium">{e.actor?.display_name ?? 'System'}</span> {actionLabel[e.action] ?? e.action}
              {resolution && resolutionMeta[resolution] ? <span className="font-medium"> as {resolutionMeta[resolution].label.toLowerCase()}</span> : null}
            </p>
            {note ? <p className="mt-0.5 text-sm text-muted-foreground">“{note}”</p> : null}
            <time className="text-xs text-muted-foreground" dateTime={e.created_at} title={absoluteTime(e.created_at)}>
              {relativeTime(e.created_at)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}

export function EmptyState({ title, description, icon: Icon = ShieldCheckIcon, action }: { title: string; description?: string; icon?: typeof ShieldCheckIcon; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-6 py-12 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-secondary text-muted-foreground">
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="text-sm font-medium">{title}</p>
      {description ? <p className="max-w-sm text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
