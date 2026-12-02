import type { DetectorRunOut, EvidenceOut, ScanDetail } from '@verifyfeed/contracts';
import { AlertOctagonIcon, ChevronRightIcon, ExternalLinkIcon, FlaskConicalIcon, InfoIcon, LockIcon, ScaleIcon, ShieldCheckIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { cn } from '../lib/cn';
import { Alert, AlertDescription, AlertTitle, Badge, Card } from '../primitives/basic';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../primitives/overlay';
import { AssessmentBadge, CaseStatusBadge, ResolutionBadge, ScoreDial, SimulatedBadge, StatusPill } from './badges';
import { absoluteTime, hostOf, percent, scanTitle } from './format';
import { headlineFor, sourceAnalysisLabel } from './insights';
import { assessmentMeta, evidenceKindLabel, resolutionMeta, sourceTypeMeta } from './meta';
import { ScanProgress } from './progress';
import { DimensionBars, ScanResultCard, ScanThumb } from './result';

// Static class names so Tailwind's scanner can see them.
const toneSurface: Record<string, string> = {
  signal: 'bg-signal-soft',
  caution: 'bg-caution-soft',
  clear: 'bg-clear-soft',
  unknown: 'bg-unknown-soft',
  simulated: 'bg-simulated-soft',
};

const detectorStatusTone: Record<string, 'clear' | 'unknown' | 'signal' | 'neutral'> = {
  completed: 'clear',
  unavailable: 'unknown',
  unsupported: 'neutral',
  failed: 'signal',
};

function MediaPreview({ scan }: { scan: ScanDetail }) {
  const [showArtifact, setShowArtifact] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const artifacts = scan.evidence.filter((e) => e.artifact_url);
  if (!scan.media_url && scan.source_type !== 'text' && scan.source_type !== 'page') return null;
  if (scan.source_type === 'text' || scan.source_type === 'page') {
    if (!scan.text) return null;
    return (
      <blockquote className="rounded-xl border-l-4 border-primary/40 bg-secondary/60 px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap">{scan.text}</blockquote>
    );
  }
  const src = showArtifact ?? scan.media_url!;
  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-xl border bg-muted/60">
        {broken && !showArtifact ? (
          <p className="px-4 py-6 text-center text-xs text-muted-foreground">Media preview unavailable (the source may have moved or blocks embedding).</p>
        ) : scan.source_type === 'image' || showArtifact ? (
          <img
            src={src}
            alt={showArtifact ? 'Error level analysis map' : 'Scanned media'}
            className="mx-auto max-h-80 w-auto object-contain"
            referrerPolicy="no-referrer"
            onError={() => !showArtifact && setBroken(true)}
          />
        ) : scan.source_type === 'video' ? (
          <video src={src} controls className="mx-auto max-h-80 w-full" preload="metadata" />
        ) : (
          <audio src={src} controls className="w-full p-4" preload="metadata" />
        )}
      </div>
      {artifacts.length ? (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => setShowArtifact(null)} className={cn('rounded-md px-2 py-1 text-xs font-medium', !showArtifact ? 'bg-foreground text-background' : 'bg-secondary')}>
            Original
          </button>
          {artifacts.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setShowArtifact(a.artifact_url!)}
              className={cn('rounded-md px-2 py-1 text-xs font-medium', showArtifact === a.artifact_url ? 'bg-foreground text-background' : 'bg-secondary')}
            >
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function EvidenceList({ evidence }: { evidence: EvidenceOut[] }) {
  if (!evidence.length) return <p className="text-sm text-muted-foreground">No evidence items were produced.</p>;
  return (
    <ul className="divide-y rounded-xl border bg-card" data-testid="evidence-list">
      {evidence.map((ev, i) => (
        <motion.li
          key={ev.id}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.04 }}
          className={cn('flex gap-3 p-4', ev.simulated && 'bg-simulated-stripes')}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-medium">{ev.label}</span>
              <Badge tone="outline">{evidenceKindLabel[ev.kind] ?? ev.kind}</Badge>
              {ev.simulated ? <SimulatedBadge /> : null}
              {!ev.contributes ? (
                <Badge tone="outline" title="Shown for reviewers; does not affect the overall assessment">
                  informational
                </Badge>
              ) : null}
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">{ev.detail}</p>
          </div>
          {typeof ev.score === 'number' ? (
            <div className="w-20 shrink-0 text-right">
              <div className="text-sm font-semibold tabular-nums">{percent(ev.score)}</div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                <motion.div className="h-full rounded-full bg-foreground/70" initial={{ width: 0 }} animate={{ width: `${ev.score * 100}%` }} transition={{ duration: 0.6 }} />
              </div>
            </div>
          ) : null}
        </motion.li>
      ))}
    </ul>
  );
}

function DetectorRow({ run }: { run: DetectorRunOut }) {
  const [open, setOpen] = useState(false);
  const metrics = (run.evaluation as { metrics?: Record<string, number> } | null)?.metrics;
  return (
    <li className="p-3">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 text-left" aria-expanded={open}>
        <ChevronRightIcon className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{run.name}</span>
        <span className="font-mono text-[11px] text-muted-foreground">{/^\d/.test(run.version) ? `v${run.version}` : run.version}</span>
        <Badge tone={detectorStatusTone[run.status] ?? 'neutral'}>{run.status}</Badge>
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <dl className="mt-2 grid gap-x-4 gap-y-1.5 pl-6 text-xs sm:grid-cols-[8rem_1fr]">
              <dt className="text-muted-foreground">Detector</dt>
              <dd className="font-mono">{run.detector_id}</dd>
              {run.model_id ? (
                <>
                  <dt className="text-muted-foreground">Model</dt>
                  <dd className="font-mono break-all">
                    {run.model_id}
                    {run.model_revision ? `@${run.model_revision}` : ''}
                  </dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">Method</dt>
              <dd>{run.method || '—'}</dd>
              <dt className="text-muted-foreground">Limitations</dt>
              <dd>{run.limitations || '—'}</dd>
              <dt className="text-muted-foreground">Evaluation</dt>
              <dd>
                {metrics
                  ? Object.entries(metrics)
                      .filter(([k]) => ['accuracy', 'precision', 'recall', 'false_positive_rate', 'auroc', 'n'].includes(k))
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(' · ')
                  : run.simulated
                    ? 'Not applicable (simulated)'
                    : 'No evaluation record. Output is descriptive and not used for the assessment.'}
              </dd>
              {run.message ? (
                <>
                  <dt className="text-muted-foreground">Note</dt>
                  <dd>{run.message}</dd>
                </>
              ) : null}
              {run.duration_ms ? (
                <>
                  <dt className="text-muted-foreground">Runtime</dt>
                  <dd className="tabular-nums">{run.duration_ms} ms</dd>
                </>
              ) : null}
            </dl>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </li>
  );
}

export interface ScanReportProps {
  scan: ScanDetail;
  /** Slot for context-specific actions (escalate to fact-check, delete, export). */
  actions?: ReactNode;
  /** Compact = the "Scan Results" card (popup, side panel). */
  compact?: boolean;
  /** Compact only: shows "View Full Report". */
  onViewReport?: () => void;
  /** Shown in place of detector details when the plan has summary reports only. */
  upgradeAction?: ReactNode;
  defaultTab?: 'summary' | 'sources' | 'details';
  className?: string;
}

function SimulatedAlert() {
  return (
    <Alert tone="simulated" data-testid="simulated-alert">
      <FlaskConicalIcon />
      <AlertTitle>Simulated result</AlertTitle>
      <AlertDescription>This report was produced by the demo engine from seeded scenarios. It is not an analysis of this content and must not be cited as evidence.</AlertDescription>
    </Alert>
  );
}

function CaseCard({ scan }: { scan: ScanDetail }) {
  if (!scan.case) return null;
  return (
    <Card className="flex flex-wrap items-center gap-2 p-4" data-testid="case-summary">
      <ShieldCheckIcon className="size-4 text-primary" aria-hidden />
      <span className="text-sm font-medium">Human fact-check</span>
      <CaseStatusBadge status={scan.case.status} />
      {scan.case.resolution ? <ResolutionBadge resolution={scan.case.resolution} /> : null}
      {scan.case.resolution_note ? <p className="w-full text-sm leading-relaxed text-muted-foreground">“{scan.case.resolution_note}”</p> : null}
      {scan.case.resolution ? <p className="w-full text-xs text-muted-foreground">{resolutionMeta[scan.case.resolution].description}</p> : null}
    </Card>
  );
}

function Panel({ title, children, className, aside }: { title: string; children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <section className={cn('rounded-2xl border bg-card p-5 shadow-soft', className)}>
      <div className="mb-4 flex items-center gap-2">
        <h3 className="text-sm font-semibold tracking-tight">{title}</h3>
        <div className="ml-auto">{aside}</div>
      </div>
      {children}
    </section>
  );
}

function RecordList({ scan }: { scan: ScanDetail }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-[9rem_1fr]">
      <dt className="text-muted-foreground">Scan ID</dt>
      <dd className="font-mono break-all">{scan.id}</dd>
      <dt className="text-muted-foreground">Analysis mode</dt>
      <dd>{scan.mode === 'demo' ? 'Demo (simulated)' : 'Real analysis'}</dd>
      <dt className="text-muted-foreground">Submitted by</dt>
      <dd>{scan.owner.display_name}</dd>
      <dt className="text-muted-foreground">Submitted</dt>
      <dd>{absoluteTime(scan.created_at)}</dd>
      <dt className="text-muted-foreground">Deleted after</dt>
      <dd>{absoluteTime(scan.expires_at)}</dd>
    </dl>
  );
}

function SourcesTab({ scan }: { scan: ScanDetail }) {
  const provenance = scan.evidence.filter((e) => e.kind === 'provenance' || e.kind === 'context');
  const simulated = scan.simulated || scan.mode === 'demo';
  const rows: { label: string; value: ReactNode }[] = [];
  if (scan.page_url)
    rows.push({
      label: 'Found on',
      value: (
        <a href={scan.page_url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 break-all text-primary hover:underline">
          {scan.page_url} <ExternalLinkIcon className="size-3 shrink-0" />
        </a>
      ),
    });
  if (scan.page_title) rows.push({ label: 'Page title', value: scan.page_title });
  if (scan.source_url) rows.push({ label: 'Media URL', value: <span className="font-mono break-all">{scan.source_url.length > 160 ? `${scan.source_url.slice(0, 160)}…` : scan.source_url}</span> });
  if (scan.original_filename) rows.push({ label: 'Uploaded file', value: scan.original_filename });
  if (scan.media_sha256) rows.push({ label: 'SHA-256', value: <span className="font-mono break-all">{scan.media_sha256}</span> });

  return (
    <div className="space-y-4">
      <MediaPreview scan={scan} />
      <Panel title="Where this content came from">
        {rows.length ? (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[8rem_1fr]">
            {rows.map((r) => (
              <div key={r.label} className="contents">
                <dt className="text-muted-foreground">{r.label}</dt>
                <dd className="min-w-0">{r.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">No page or source information was submitted with this scan.</p>
        )}
      </Panel>
      <Panel title="Provenance and context checks" aside={<span className="text-xs text-muted-foreground">{provenance.length} items</span>}>
        {provenance.length ? <EvidenceList evidence={provenance} /> : <p className="text-sm text-muted-foreground">No provenance or context checks applied to this content.</p>}
        <p className="mt-3 flex gap-2 rounded-xl bg-secondary/70 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {simulated
            ? 'Simulated: no reverse-image search or source lookup was performed. Matches and citations are never invented.'
            : 'VerifyFeed does not run reverse-image or web source searches. Request a human fact-check to have a reviewer trace the original source.'}
        </p>
      </Panel>
    </div>
  );
}

function DetailsTab({ scan, upgradeAction }: { scan: ScanDetail; upgradeAction?: ReactNode }) {
  const locked = scan.report_level === 'summary';
  return (
    <div className="space-y-4">
      <Panel title="Evidence" aside={<span className="text-xs text-muted-foreground">{scan.evidence.length} items</span>}>
        <EvidenceList evidence={scan.evidence} />
      </Panel>
      <Panel title="Detectors & provenance">
        {locked ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-accent/40 px-6 py-8 text-center" data-testid="details-locked">
            <LockIcon className="size-5 text-primary" aria-hidden />
            <p className="text-sm font-medium">Detector details are part of the Pro plan</p>
            <p className="max-w-sm text-xs text-muted-foreground">Model versions, methods, limitations and evaluation records for each detector.</p>
            {upgradeAction ? <div className="mt-2">{upgradeAction}</div> : null}
          </div>
        ) : scan.detectors.length ? (
          <ul className="-m-2 divide-y">
            {scan.detectors.map((run) => (
              <DetectorRow key={run.detector_id} run={run} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No detectors ran.</p>
        )}
      </Panel>
      <Panel title="Record">
        <RecordList scan={scan} />
      </Panel>
    </div>
  );
}

export function ScanReport({ scan, actions, compact = false, onViewReport, upgradeAction, defaultTab = 'summary', className }: ScanReportProps) {
  const [tab, setTab] = useState(defaultTab);
  if (compact) return <ScanResultCard scan={scan} actions={actions} onViewReport={onViewReport} className={className} />;

  const done = scan.status === 'completed' && scan.assessment;
  const meta = scan.assessment ? assessmentMeta[scan.assessment] : null;
  const SourceIcon = sourceTypeMeta[scan.source_type].icon;
  const host = hostOf(scan.page_url) ?? hostOf(scan.source_url);
  const simulated = scan.simulated || scan.mode === 'demo';

  return (
    <article className={cn('space-y-6', className)} data-testid="scan-report" data-scan-id={scan.id}>
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <SourceIcon className="size-3.5" aria-hidden />
          <span>{sourceAnalysisLabel[scan.source_type]}</span>
          {host ? <span>· {host}</span> : null}
          <span>· {absoluteTime(scan.created_at)}</span>
          <span className="ml-auto flex gap-1.5">
            {simulated ? <SimulatedBadge /> : null}
            <StatusPill status={scan.status} />
          </span>
        </div>
        <h2 className="text-2xl font-semibold tracking-tight text-balance">{scanTitle(scan)}</h2>
      </header>

      {simulated ? <SimulatedAlert /> : null}
      {scan.status === 'queued' || scan.status === 'processing' ? <ScanProgress status={scan.status} /> : null}
      {scan.status === 'failed' ? (
        <Alert tone="destructive" data-testid="scan-error">
          <AlertOctagonIcon />
          <AlertTitle>Analysis could not be completed</AlertTitle>
          <AlertDescription>
            {scan.error_message ?? 'An unknown error occurred.'} {scan.error_code ? <span className="font-mono text-xs">({scan.error_code})</span> : null}
            <div className="mt-1">No result is shown because no analysis succeeded. Nothing has been substituted.</div>
          </AlertDescription>
        </Alert>
      ) : null}

      {done && meta ? (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="overflow-hidden p-0">
            <div className={cn('flex flex-wrap items-center gap-5 p-5', toneSurface[meta.tone])}>
              {scan.source_type !== 'text' && scan.source_type !== 'page' ? <ScanThumb scan={scan} className="size-20" /> : null}
              <ScoreDial score={scan.score} tone={meta.tone} size={92} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-lg font-semibold tracking-tight">{headlineFor(scan)}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <AssessmentBadge assessment={scan.assessment!} className="bg-card/70" />
                  <span className="text-xs text-muted-foreground">Signal score{simulated ? ' (demo)' : ''}</span>
                </div>
              </div>
            </div>
          </Card>
        </motion.div>
      ) : null}

      {!done ? (
        <>
          <CaseCard scan={scan} />
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
          {scan.source_type === 'text' || scan.source_type === 'page' ? <MediaPreview scan={scan} /> : null}
        </>
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
          <TabsList variant="underline" aria-label="Report sections">
            <TabsTrigger value="summary">Summary</TabsTrigger>
            <TabsTrigger value="sources">Sources</TabsTrigger>
            <TabsTrigger value="details">
              Details {scan.report_level === 'summary' ? <LockIcon className="size-3.5!" aria-label="Pro" /> : null}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="summary" className="pt-5">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <Panel title="Content Analysis">
                <DimensionBars scan={scan} />
              </Panel>
              <div className="space-y-4">
                <Panel title="Explanation">
                  <p className="text-sm leading-relaxed">{scan.summary}</p>
                  {scan.uncertainty ? (
                    <p className="mt-3 flex gap-2 text-xs leading-relaxed text-muted-foreground">
                      <ScaleIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                      <span>
                        <span className="font-medium text-foreground/80">How certain is this? </span>
                        {scan.uncertainty}
                      </span>
                    </p>
                  ) : null}
                  {(scan.source_type === 'text' || scan.source_type === 'page') && scan.text ? (
                    <blockquote className="mt-3 rounded-xl border-l-4 border-primary/40 bg-secondary/60 px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap">{scan.text}</blockquote>
                  ) : null}
                </Panel>
                <CaseCard scan={scan} />
                {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
              </div>
            </div>
          </TabsContent>
          <TabsContent value="sources" className="pt-5">
            <SourcesTab scan={scan} />
          </TabsContent>
          <TabsContent value="details" className="pt-5">
            <DetailsTab scan={scan} upgradeAction={upgradeAction} />
          </TabsContent>
        </Tabs>
      )}
    </article>
  );
}
