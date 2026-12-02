import type { ScanStatus } from '@verifyfeed/contracts';
import { CheckIcon, ScanSearchIcon } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '../lib/cn';

/**
 * One stage per state the server actually reports. We deliberately do not
 * show finer-grained steps: the API does not expose them, so animating them
 * would depict activity that is not happening.
 */
const STEPS = [
  { key: 'queued', label: 'Preparing content', hint: 'Saved and waiting for the analysis worker', progress: 0.2 },
  { key: 'processing', label: 'Evaluating indicators', hint: 'Detectors are examining the content', progress: 0.62 },
  { key: 'completed', label: 'Generating report', hint: 'Evidence ready', progress: 1 },
] as const;

export function ScanProgress({ status }: { status: ScanStatus }) {
  const reduced = useReducedMotion();
  const active = Math.max(
    0,
    STEPS.findIndex((s) => s.key === status),
  );
  const done = status === 'completed';
  const step = STEPS[active]!;
  return (
    <div className="space-y-3 rounded-xl border bg-card p-4" aria-live="polite" data-testid="scan-progress">
      <div className="flex items-center gap-3">
        <span className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-accent text-royal dark:text-accent-foreground">
          <ScanSearchIcon className="size-4.5" aria-hidden />
          {!done && !reduced ? (
            <motion.span
              className="absolute inset-x-1.5 h-px rounded-full bg-electric shadow-[0_0_6px_var(--electric)]"
              initial={{ top: '22%', opacity: 0 }}
              animate={{ top: ['22%', '78%', '22%'], opacity: [0, 0.9, 0] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
              aria-hidden
            />
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{done ? 'Report ready' : `${step.label}…`}</span>
          <span className="block truncate text-xs text-muted-foreground">{step.hint}</span>
        </span>
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          Step {active + 1} of {STEPS.length}
        </span>
      </div>

      <div className="relative h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Scan progress" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={active + 1} aria-valuetext={step.label}>
        <motion.div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-royal to-sky" initial={false} animate={{ width: `${step.progress * 100}%` }} transition={{ duration: 0.6, ease: [0.2, 0, 0, 1] }}>
          {!done && !reduced ? (
            <motion.span
              className="absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-white/60 to-transparent"
              initial={{ left: '-40px' }}
              animate={{ left: ['-40px', '100%'] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'linear', repeatDelay: 0.4 }}
              aria-hidden
            />
          ) : null}
        </motion.div>
      </div>

      <ol className="flex items-center gap-2">
        {STEPS.map((s, i) => {
          const complete = i < active || done;
          const current = i === active && !done;
          return (
            <li key={s.key} className="flex flex-1 items-center gap-2">
              <span
                className={cn(
                  'flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold transition-colors duration-300',
                  complete && 'border-primary bg-primary text-primary-foreground',
                  current && 'border-sky text-royal',
                )}
              >
                {complete ? <CheckIcon className="size-3" /> : i + 1}
              </span>
              <span className={cn('truncate text-[11px] font-medium', !complete && !current && 'text-muted-foreground')}>{s.label}</span>
              {i < STEPS.length - 1 ? <span className={cn('h-px min-w-3 flex-1 transition-colors duration-300', complete ? 'bg-primary' : 'bg-border')} /> : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
