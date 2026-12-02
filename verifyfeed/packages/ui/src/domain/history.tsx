import type { ScanSummary, SourceType } from '@verifyfeed/contracts';
import { ChevronRightIcon, SearchIcon } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Badge, Input } from '../primitives/basic';
import { CaseStatusBadge, SimulatedBadge, StatusPill } from './badges';
import { absoluteTime, hostOf, scanTitle } from './format';
import { assessmentMeta, sourceTypeMeta } from './meta';
import { ScanThumb } from './result';

export type HistoryType = 'all' | SourceType;

export const HISTORY_FILTERS: { value: HistoryType; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'image', label: 'Images' },
  { value: 'video', label: 'Videos' },
  { value: 'audio', label: 'Audio' },
  { value: 'text', label: 'Text' },
];

export function HistoryToolbar({
  query,
  onQuery,
  type,
  onType,
  trailing,
}: {
  query: string;
  onQuery: (q: string) => void;
  type: HistoryType;
  onType: (t: HistoryType) => void;
  trailing?: ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-56 flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <span className="sr-only">Search scans</span>
          <Input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Search by keyword, URL, or file name…" className="pl-9" data-testid="history-search" />
        </label>
        {trailing}
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Content type">
        {HISTORY_FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            role="radio"
            aria-checked={type === f.value}
            onClick={() => onType(f.value)}
            className={cn(
              'rounded-full border px-3.5 py-1 text-xs font-medium transition-colors',
              type === f.value ? 'border-primary bg-primary text-primary-foreground shadow-sm' : 'bg-card text-muted-foreground hover:border-primary/30 hover:text-foreground',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const chipTone: Record<string, string> = {
  signal: 'bg-signal-soft text-signal',
  caution: 'bg-caution-soft text-caution',
  clear: 'bg-clear-soft text-clear',
  unknown: 'bg-unknown-soft text-unknown',
};

/** "72% · Signals detected" result chip used in history and queue rows. */
export function ResultChip({ scan }: { scan: Pick<ScanSummary, 'status' | 'assessment' | 'score'> }) {
  if (scan.status !== 'completed' || !scan.assessment) return <StatusPill status={scan.status} />;
  const meta = assessmentMeta[scan.assessment];
  const Icon = meta.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap', chipTone[meta.tone])} data-assessment={scan.assessment}>
      <Icon className="size-3" aria-hidden />
      {typeof scan.score === 'number' ? `${Math.round(scan.score * 100)}% · ` : ''}
      {meta.label}
    </span>
  );
}

export function HistoryRow({ scan, onSelect, selected }: { scan: ScanSummary; onSelect?: (id: string) => void; selected?: boolean }) {
  const host = hostOf(scan.page_url) ?? hostOf(scan.source_url);
  const body = (
    <>
      <ScanThumb scan={scan} className="size-12" />
      <span className="w-14 shrink-0 text-xs font-medium text-muted-foreground max-sm:hidden">{sourceTypeMeta[scan.source_type].label}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{scanTitle(scan)}</span>
        <span className="mt-1 flex flex-wrap items-center gap-1.5">
          <ResultChip scan={scan} />
          {scan.simulated || scan.mode === 'demo' ? <SimulatedBadge className="px-1.5 text-[10px]" /> : null}
          {scan.case_status ? <CaseStatusBadge status={scan.case_status} /> : null}
          {host ? <span className="truncate text-xs text-muted-foreground max-sm:hidden">{host}</span> : null}
        </span>
      </span>
      <time dateTime={scan.created_at} className="shrink-0 text-xs whitespace-nowrap text-muted-foreground max-md:hidden">
        {absoluteTime(scan.created_at)}
      </time>
      {onSelect ? <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden /> : null}
    </>
  );
  const cls = cn('group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors', onSelect && 'hover:bg-secondary/70', selected && 'bg-accent/60');
  return (
    <motion.li layout="position" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} data-testid="scan-row" data-scan-id={scan.id}>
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

export function HistoryList({ scans, onSelect, selectedId, className }: { scans: ScanSummary[]; onSelect?: (id: string) => void; selectedId?: string | null; className?: string }) {
  return (
    <ul className={cn('divide-y rounded-2xl border bg-card p-1.5 shadow-soft', className)} data-testid="history-list">
      {scans.map((s) => (
        <HistoryRow key={s.id} scan={s} onSelect={onSelect} selected={s.id === selectedId} />
      ))}
    </ul>
  );
}

export function TypeBadge({ type }: { type: SourceType }) {
  const Icon = sourceTypeMeta[type].icon;
  return (
    <Badge tone="outline">
      <Icon aria-hidden /> {sourceTypeMeta[type].label}
    </Badge>
  );
}
