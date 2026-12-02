import type { ScanDetail, ScanSummary } from '@verifyfeed/contracts';
import { AlertOctagonIcon, ArrowRightIcon, CircleDotIcon, CopyIcon, FlaskConicalIcon, ImageOffIcon, LinkIcon, SparklesIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { cn } from '../lib/cn';
import { Alert, AlertDescription, AlertTitle, Badge } from '../primitives/basic';
import { Button } from '../primitives/button';
import { AssessmentBadge, ScoreDial, SimulatedBadge } from './badges';
import { hostOf, scanTitle } from './format';
import { type Dimension, dimensionsFor, headlineFor, indicatorsFor, sourceAnalysisLabel } from './insights';
import { assessmentMeta, sourceTypeMeta } from './meta';
import { ScanProgress } from './progress';

/** Thumbnail for a scan: stored image if available, otherwise a typed tile. */
export function ScanThumb({ scan, className }: { scan: Pick<ScanSummary, 'source_type' | 'thumbnail_url'> & { media_url?: string | null }; className?: string }) {
  const [broken, setBroken] = useState(false);
  const src = scan.thumbnail_url ?? (scan.source_type === 'image' ? scan.media_url : null);
  const Icon = sourceTypeMeta[scan.source_type].icon;
  if (src && !broken) {
    return (
      <span className={cn('relative block shrink-0 overflow-hidden rounded-xl border bg-muted', className)}>
        <img src={src} alt="" className="size-full object-cover" referrerPolicy="no-referrer" loading="lazy" onError={() => setBroken(true)} />
        {scan.source_type === 'video' ? <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-white">▶</span> : null}
      </span>
    );
  }
  return (
    <span className={cn('flex shrink-0 items-center justify-center rounded-xl border bg-gradient-to-br from-accent to-secondary text-accent-foreground', className)}>
      <Icon className="size-[38%] max-h-7 max-w-7" aria-hidden />
    </span>
  );
}

const barTone: Record<Dimension['state'], string> = {
  flagged: 'bg-signal',
  review: 'bg-caution',
  clear: 'bg-clear',
  info: 'bg-unknown/40',
  not_assessed: 'bg-transparent',
};
const valueTone: Record<Dimension['state'], string> = {
  flagged: 'text-signal',
  review: 'text-caution',
  clear: 'text-clear',
  info: 'text-muted-foreground',
  not_assessed: 'text-muted-foreground',
};

/** The four "Content Analysis" rows of the detailed report. */
export function DimensionBars({ scan, className }: { scan: Pick<ScanDetail, 'evidence' | 'source_type' | 'simulated'>; className?: string }) {
  const dims = dimensionsFor(scan);
  return (
    <ul className={cn('space-y-4', className)} data-testid="content-analysis">
      {dims.map((d, i) => {
        const Icon = sourceIconFor(d.key);
        return (
          <li key={d.key} data-dimension={d.key} data-state={d.state}>
            <div className="flex items-center gap-2.5 text-sm">
              <Icon className="size-4 text-muted-foreground" aria-hidden />
              <span className="font-medium">{d.label}</span>
              <span className={cn('ml-auto text-xs font-semibold tabular-nums', valueTone[d.state])}>{d.display}</span>
            </div>
            <div
              className={cn('mt-2 h-1.5 overflow-hidden rounded-full bg-muted', d.state === 'not_assessed' && 'bg-[repeating-linear-gradient(90deg,var(--muted)_0_6px,transparent_6px_10px)]')}
              role="meter"
              aria-label={d.label}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={d.score === null ? undefined : Math.round(d.score * 100)}
              aria-valuetext={d.display}
            >
              <motion.div
                className={cn('h-full rounded-full', barTone[d.state])}
                initial={{ width: 0 }}
                animate={{ width: d.score !== null ? `${Math.max(4, d.score * 100)}%` : d.state === 'review' ? '50%' : d.state === 'info' ? '100%' : d.state === 'flagged' ? '100%' : '0%' }}
                transition={{ duration: 0.7, delay: i * 0.06, ease: [0.2, 0, 0, 1] }}
              />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {d.note}
              {d.simulated ? <span className="font-medium text-simulated"> (demo)</span> : null}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function sourceIconFor(key: Dimension['key']) {
  return { ai_generation: SparklesIcon, recycled: CopyIcon, manipulation: ImageOffIcon, source: LinkIcon }[key];
}

/** Compact simulated notice; keeps the same test id as the full alert. */
export function SimulatedNotice({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-start gap-2 rounded-xl border border-simulated/25 bg-simulated-soft px-3 py-2 text-xs leading-relaxed text-simulated', className)} role="note" data-testid="simulated-alert">
      <FlaskConicalIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>
        <span className="font-semibold">Simulated demo result.</span> Produced from seeded scenarios, not an analysis of this content.
      </span>
    </div>
  );
}

export interface ScanResultCardProps {
  scan: ScanDetail;
  onViewReport?: () => void;
  actions?: ReactNode;
  className?: string;
}

/** "Scan Results" (wireframe screen 3): preview, score, classification, why, full report. */
export function ScanResultCard({ scan, onViewReport, actions, className }: ScanResultCardProps) {
  const done = scan.status === 'completed' && scan.assessment;
  const meta = scan.assessment ? assessmentMeta[scan.assessment] : null;
  const simulated = scan.simulated || scan.mode === 'demo';
  const indicators = indicatorsFor(scan);
  const host = hostOf(scan.page_url) ?? hostOf(scan.source_url);
  const textual = scan.source_type === 'text' || scan.source_type === 'page';

  return (
    <article className={cn('space-y-4', className)} data-testid="scan-report" data-scan-id={scan.id}>
      <div className="flex gap-4">
        {textual ? null : <ScanThumb scan={scan} className="size-24 sm:size-28" />}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="outline" className="bg-card">
              {sourceAnalysisLabel[scan.source_type]}
            </Badge>
            {simulated ? <SimulatedBadge className="px-1.5 text-[10px]" /> : null}
          </div>
          {done && meta ? (
            <div className="flex items-center gap-3">
              <ScoreDial score={scan.score} tone={meta.tone} size={68} />
              <div className="min-w-0">
                <h3 className="text-lg leading-tight font-semibold tracking-tight text-balance" data-testid="result-headline">
                  {headlineFor(scan)}
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">Signal score{simulated ? ' (demo)' : ''}</p>
                <AssessmentBadge assessment={scan.assessment!} className="mt-1.5" />
              </div>
            </div>
          ) : (
            <p className="line-clamp-2 text-sm font-medium">{scanTitle(scan)}</p>
          )}
        </div>
      </div>

      {textual && scan.text ? (
        <blockquote className="line-clamp-3 rounded-xl border-l-4 border-primary/40 bg-secondary/60 px-3 py-2 text-sm leading-relaxed">{scan.text}</blockquote>
      ) : null}

      {simulated ? <SimulatedNotice /> : null}
      {scan.status === 'queued' || scan.status === 'processing' ? <ScanProgress status={scan.status} /> : null}
      {scan.status === 'failed' ? (
        <Alert tone="destructive" data-testid="scan-error">
          <AlertOctagonIcon />
          <AlertTitle>Analysis could not be completed</AlertTitle>
          <AlertDescription>{scan.error_message ?? 'An unknown error occurred.'} Nothing has been substituted.</AlertDescription>
        </Alert>
      ) : null}

      {done ? (
        <section className="space-y-2">
          <h4 className="text-sm font-semibold">{scan.assessment === 'signals_detected' ? 'Why was this flagged?' : 'Why this result?'}</h4>
          <ul className="space-y-1.5">
            {indicators.map((ev) => (
              <li key={ev.id} className="flex items-start gap-2 text-sm text-foreground/85">
                <CircleDotIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0">{ev.label}</span>
              </li>
            ))}
            {!indicators.length ? <li className="text-sm text-muted-foreground">{scan.summary}</li> : null}
          </ul>
          {host ? <p className="text-xs text-muted-foreground">Found on {host}</p> : null}
        </section>
      ) : null}

      {scan.case ? (
        <p className="text-xs text-muted-foreground" data-testid="case-summary">
          Fact-check: <span className="font-medium text-foreground">{scan.case.resolution ? scan.case.resolution.replace(/_/g, ' ') : scan.case.status === 'open' ? 'Awaiting review' : 'In review'}</span>
        </p>
      ) : null}

      {actions || onViewReport ? (
        <div className="flex flex-wrap items-start gap-2">
          {actions}
          {onViewReport ? (
            <Button className="ml-auto" onClick={onViewReport} data-testid="view-full-report">
              View Full Report <ArrowRightIcon />
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
