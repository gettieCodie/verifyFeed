import type { AnalyticsOut } from '@verifyfeed/contracts';
import { errorMessage } from '@verifyfeed/sdk';
import { Badge, Button, cn, Skeleton, Tooltip } from '@verifyfeed/ui';
import { AlertTriangleIcon, ArrowDownRightIcon, ArrowUpRightIcon, FlaskConicalIcon, InfoIcon, MinusIcon, RotateCwIcon } from 'lucide-react';
import { animate, motion, useReducedMotion } from 'motion/react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';

export const EASE = [0.2, 0, 0, 1] as const;

/** Staggered entrance: step 0 header, 1 KPI row, 2 main charts, 3 secondary panels, 4 table. */
export const reveal = (step: number, i = 0) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.55, ease: EASE, delay: 0.05 + step * 0.08 + i * 0.05 },
});

export const CHART = {
  royal: '#1A66CC',
  sky: '#2699E6',
  deep: '#0D33B3',
  electric: '#33CCFF',
  midnight: '#000099',
  grid: '#EAF1FA',
  axis: '#64748B',
  green: '#16A34A',
  amber: '#F59E0B',
  red: '#DC2626',
  gray: '#94A3B8',
};

export function Panel({ className, children, ...props }: React.ComponentProps<'section'>) {
  return (
    <section className={cn('rounded-2xl border border-[#E5EDF7] bg-card p-5 shadow-soft dark:border-border', className)} {...props}>
      {children}
    </section>
  );
}

export function PanelHeader({ title, info, action, className }: { title: ReactNode; info?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-4 flex flex-wrap items-center gap-2', className)}>
      <h2 className="text-[15px] font-semibold tracking-tight text-navy dark:text-foreground">{title}</h2>
      {info ? <InfoTip text={info} /> : null}
      {action ? <div className="ml-auto">{action}</div> : null}
    </div>
  );
}

export function InfoTip({ text, className }: { text: string; className?: string }) {
  return (
    <Tooltip content={<span className="block max-w-72 text-xs leading-relaxed">{text}</span>}>
      <button type="button" className={cn('inline-flex size-5 items-center justify-center rounded-full text-muted-foreground hover:text-royal', className)} aria-label={text}>
        <InfoIcon className="size-3.5" />
      </button>
    </Tooltip>
  );
}

/** Animates a number from its previous value; renders the final value immediately with reduced motion. */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  const from = useRef(reduced ? value : 0);
  useEffect(() => {
    if (reduced || from.current === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const controls = animate(from.current, value, { duration: 0.9, ease: EASE, onUpdate: setShown });
    from.current = value;
    return () => controls.stop();
  }, [value, reduced]);
  return <>{format(shown)}</>;
}

/**
 * Change vs the comparison period. `good` says which direction is favourable:
 * growth in scans is good, a falling failure rate is good.
 */
export function ChangePill({
  value,
  unit = '%',
  good = 'up',
  onDark = false,
  className,
}: {
  value: number | null | undefined;
  unit?: '%' | 'pp';
  good?: 'up' | 'down' | 'neutral';
  onDark?: boolean;
  className?: string;
}) {
  if (value === null || value === undefined) {
    return <span className={cn('text-xs', onDark ? 'text-white/70' : 'text-muted-foreground', className)}>No comparison</span>;
  }
  const flat = Math.abs(value) < (unit === 'pp' ? 0.05 : 0.5);
  const up = value > 0;
  const favourable = flat || good === 'neutral' ? null : (up && good === 'up') || (!up && good === 'down');
  const Icon = flat ? MinusIcon : up ? ArrowUpRightIcon : ArrowDownRightIcon;
  const text = `${up ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(unit === 'pp' ? 1 : 1)}${unit === 'pp' ? ' pp' : '%'}`;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums',
        onDark
          ? 'bg-white/15 text-white'
          : favourable === null
            ? 'bg-secondary text-muted-foreground'
            : favourable
              ? 'bg-[#16A34A]/10 text-[#15803D] dark:text-[#4ADE80]'
              : 'bg-[#DC2626]/10 text-[#B91C1C] dark:text-[#F87171]',
        className,
      )}
      data-favourable={favourable === null ? 'neutral' : favourable ? 'yes' : 'no'}
    >
      <Icon className="size-3" aria-hidden />
      {text}
    </span>
  );
}

/** Small SVG sparkline (decorative trend; exact values are in the charts). */
export function Sparkline({ values, color, className, fill = true }: { values: (number | null)[]; color: string; className?: string; fill?: boolean }) {
  const id = useId().replace(/:/g, '');
  const reduced = useReducedMotion();
  const pts = values.map((v) => v ?? 0);
  if (pts.length < 2) return <div className={cn('h-10', className)} />;
  const max = Math.max(...pts);
  const min = Math.min(...pts);
  const w = 120;
  const h = 36;
  const xy = pts.map((v, i) => [(i / (pts.length - 1)) * w, h - 3 - ((v - min) / (max - min || 1)) * (h - 6)] as const);
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn('h-10 w-full overflow-visible', className)} aria-hidden>
      <defs>
        <linearGradient id={`sp-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {fill ? <path d={`${line} L${w} ${h} L0 ${h}Z`} fill={`url(#sp-${id})`} /> : null}
      <motion.path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        initial={reduced ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.9, ease: EASE, delay: 0.3 }}
      />
    </svg>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label, size = 'sm' }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; size?: 'sm' | 'xs' }) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex items-center rounded-xl border bg-secondary/60 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'relative rounded-[10px] font-medium transition-colors duration-200',
            size === 'xs' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs',
            value === o.value ? 'text-deep dark:text-primary' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {value === o.value ? <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-[10px] bg-card shadow-xs" transition={{ duration: 0.22, ease: EASE }} /> : null}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function PanelLoading({ className }: { className?: string }) {
  return (
    <div className={cn('space-y-3', className)} aria-busy="true" aria-label="Loading">
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-40 w-full rounded-xl" />
    </div>
  );
}

export function PanelError({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-center', className)} role="alert">
      <AlertTriangleIcon className="size-5 text-[#DC2626]" aria-hidden />
      <p className="text-sm font-medium">Could not load this data</p>
      <p className="max-w-sm text-xs text-muted-foreground">{errorMessage(error)}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RotateCwIcon /> Try again
        </Button>
      ) : null}
    </div>
  );
}

export function PanelEmpty({ title = 'No data for this selection', hint = 'Try a longer date range or clear the filters.', className }: { title?: string; hint?: string; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed p-6 text-center', className)}>
      <p className="text-sm font-medium">{title}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

/** States that the figures are synthetic (demo) or live, and how much of the live data is simulated. */
export function DataSourceBadge({ data }: { data: Pick<AnalyticsOut, 'data_source' | 'simulated_share' | 'definitions'> }) {
  if (data.data_source === 'demo') {
    return (
      <Tooltip content={<span className="block max-w-72 text-xs">{data.definitions.demo ?? 'Synthetic demonstration dataset.'}</span>}>
        <Badge tone="simulated" className="cursor-help" data-testid="data-source">
          <FlaskConicalIcon /> Demo data · synthetic
        </Badge>
      </Tooltip>
    );
  }
  const sim = data.simulated_share;
  return (
    <Badge tone={sim > 0 ? 'simulated' : 'clear'} data-testid="data-source">
      Live data{sim > 0 ? ` · ${Math.round(sim * 100)}% of results simulated` : ''}
    </Badge>
  );
}

export function KpiCard({
  title,
  icon: Icon,
  value,
  footer,
  spark,
  sparkColor,
  to,
  featured = false,
  index = 0,
  info,
  testId,
}: {
  title: string;
  icon: typeof InfoIcon;
  value: ReactNode;
  footer: ReactNode;
  spark?: (number | null)[];
  sparkColor?: string;
  to?: string;
  featured?: boolean;
  index?: number;
  info?: string;
  testId?: string;
}) {
  const body = (
    <>
      {featured ? <KpiGeometry /> : null}
      <div className="relative flex items-center gap-2.5">
        <span className={cn('flex size-9 items-center justify-center rounded-xl', featured ? 'bg-white/15 text-white' : 'bg-accent text-royal dark:text-accent-foreground')}>
          <Icon className="size-[18px]" aria-hidden />
        </span>
        <span className={cn('text-sm font-medium', featured ? 'text-white/85' : 'text-[#334155] dark:text-muted-foreground')}>{title}</span>
        {info ? <InfoTip text={info} className={cn('ml-auto', featured && 'text-white/70 hover:text-white')} /> : null}
      </div>
      <div className="relative mt-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className={cn('text-[32px] leading-none font-semibold tracking-tight tabular-nums', featured ? 'text-white' : 'text-navy dark:text-foreground')}>{value}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">{footer}</div>
        </div>
        {spark ? <Sparkline values={spark} color={sparkColor ?? CHART.royal} className="w-28 shrink-0" /> : null}
      </div>
    </>
  );
  const cls = cn(
    'group relative block h-full overflow-hidden rounded-2xl border p-5 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 motion-reduce:hover:translate-y-0',
    featured
      ? 'border-transparent bg-[linear-gradient(135deg,#0D33B3_0%,#1A4FC4_55%,#1A66CC_100%)] text-white shadow-[0_14px_32px_-14px_rgb(13_51_179/0.55)] hover:shadow-[0_18px_38px_-14px_rgb(13_51_179/0.6)]'
      : 'border-[#E5EDF7] bg-card shadow-soft hover:border-sky/40 hover:shadow-lift dark:border-border',
  );
  return (
    <motion.div {...reveal(1, index)} className="h-full" data-testid={testId}>
      {to ? (
        <Link to={to} className={cn(cls, 'focus-visible:ring-2 focus-visible:ring-ring')}>
          {body}
        </Link>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </motion.div>
  );
}

/** Restrained geometric accent for the featured KPI card (decorative). */
function KpiGeometry() {
  return (
    <svg viewBox="0 0 200 120" className="pointer-events-none absolute -top-6 -right-8 h-36 w-56 opacity-[0.18]" aria-hidden>
      <g fill="none" stroke="#fff" strokeWidth="1">
        <path d="M120 20 160 42 160 86 120 108 80 86 80 42Z" />
        <path d="M120 20 120 64 160 86M120 64 80 86" />
        <path d="M168 4 186 14 186 34 168 44 150 34 150 14Z" />
        <circle cx="60" cy="30" r="2.5" fill="#33CCFF" stroke="none" />
        <path d="M62 31 118 62" strokeDasharray="3 4" />
      </g>
    </svg>
  );
}

export function PageTitle({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
  return (
    <motion.div {...reveal(0)} className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em] text-navy dark:text-foreground">{title}</h1>
        <p className="mt-1 text-sm text-[#64748B] dark:text-muted-foreground">{subtitle}</p>
      </div>
      {children}
    </motion.div>
  );
}

export function ViewAllLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="text-xs font-semibold text-royal transition-colors hover:text-deep dark:text-primary">
      {children}
    </Link>
  );
}
