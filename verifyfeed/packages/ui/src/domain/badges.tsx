import type { AnalysisMode, Assessment, CaseStatus, Resolution, ScanStatus } from '@verifyfeed/contracts';
import { FlaskConicalIcon, Loader2Icon, ServerIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { Badge } from '../primitives/basic';
import { Tooltip } from '../primitives/overlay';
import { cn } from '../lib/cn';
import { assessmentMeta, caseStatusMeta, resolutionMeta, scanStatusMeta } from './meta';

export function AssessmentBadge({ assessment, className }: { assessment: Assessment; className?: string }) {
  const meta = assessmentMeta[assessment];
  const Icon = meta.icon;
  return (
    <Badge tone={meta.tone as never} className={className} data-assessment={assessment}>
      <Icon aria-hidden />
      {meta.label}
    </Badge>
  );
}

export function StatusPill({ status, className }: { status: ScanStatus; className?: string }) {
  const meta = scanStatusMeta[status];
  const busy = status === 'queued' || status === 'processing';
  return (
    <Badge tone={meta.tone as never} className={className} data-status={status}>
      {busy ? <Loader2Icon className="animate-spin" aria-hidden /> : null}
      {meta.label}
    </Badge>
  );
}

export function CaseStatusBadge({ status }: { status: CaseStatus }) {
  const meta = caseStatusMeta[status];
  return <Badge tone={meta.tone as never}>{meta.label}</Badge>;
}

export function ResolutionBadge({ resolution }: { resolution: Resolution }) {
  const meta = resolutionMeta[resolution];
  return (
    <Tooltip content={meta.description}>
      <Badge tone={meta.tone as never} tabIndex={0}>
        {meta.label}
      </Badge>
    </Tooltip>
  );
}

/** Always visible on simulated results. Never hide it. */
export function SimulatedBadge({ className }: { className?: string }) {
  return (
    <Tooltip content="Produced by the demo engine from seeded scenarios. No analysis was performed.">
      <Badge tone="simulated" className={cn('uppercase tracking-wide', className)} tabIndex={0} data-testid="simulated-badge">
        <FlaskConicalIcon aria-hidden />
        Simulated
      </Badge>
    </Tooltip>
  );
}

export function ModeBadge({ mode, connected }: { mode: AnalysisMode | 'offline-demo'; connected?: boolean }) {
  if (mode === 'offline-demo') {
    return (
      <Badge tone="simulated" data-testid="mode-badge">
        <FlaskConicalIcon aria-hidden /> Demo mode
      </Badge>
    );
  }
  return (
    <Badge tone={mode === 'demo' ? 'simulated' : 'primary'} data-testid="mode-badge">
      <ServerIcon aria-hidden />
      {connected === false ? 'Offline' : mode === 'demo' ? 'Server · demo analysis' : 'Server · real analysis'}
    </Badge>
  );
}

export function ScoreDial({ score, tone = 'unknown', size = 88 }: { score: number | null | undefined; tone?: string; size?: number }) {
  const r = (size - 10) / 2;
  const c = 2 * Math.PI * r;
  const value = typeof score === 'number' ? Math.max(0, Math.min(1, score)) : null;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={value === null ? 'No score' : `Signal score ${Math.round(value * 100)} percent`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={size > 80 ? 7 : 6} className="stroke-muted" />
        {value !== null ? (
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={size > 80 ? 7 : 6}
            strokeLinecap="round"
            style={{ stroke: `var(--${tone})` }}
            strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            animate={{ strokeDashoffset: c * (1 - value) }}
            transition={{ duration: 1, ease: [0.2, 0, 0, 1], delay: 0.1 }}
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={cn('font-semibold tabular-nums tracking-tight', size > 80 ? 'text-2xl' : 'text-lg')}>
          {value === null ? '—' : `${Math.round(value * 100)}%`}
        </span>
        {size > 60 ? <span className="text-[9px] font-medium tracking-wide text-muted-foreground uppercase">{value === null ? 'no score' : 'signal'}</span> : null}
      </div>
    </div>
  );
}
