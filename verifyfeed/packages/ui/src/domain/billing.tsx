import type { BillingInterval, PlanCatalog, PlanOut, SubscriptionOut } from '@verifyfeed/contracts';
import { CheckIcon, CrownIcon, InfoIcon, LayersIcon, UsersIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Badge } from '../primitives/basic';

export function formatMoney(catalog: Pick<PlanCatalog, 'currency_symbol'>, amount: number): string {
  return `${catalog.currency_symbol}${amount.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

/** "₱199" / "₱0" / "Custom" */
export function planPrice(catalog: Pick<PlanCatalog, 'currency_symbol'>, plan: PlanOut, interval: BillingInterval): string {
  const amount = plan.price[interval];
  if (plan.contact_sales || amount === null || amount === undefined) return 'Custom';
  return formatMoney(catalog, amount);
}

export const planIcon: Record<string, typeof LayersIcon> = { free: LayersIcon, pro: CrownIcon, team: UsersIcon };

export function IntervalToggle({ value, onChange, discountLabel }: { value: BillingInterval; onChange: (v: BillingInterval) => void; discountLabel?: string }) {
  return (
    <div className="inline-flex items-center gap-1 rounded-full border bg-card p-1 shadow-soft" role="radiogroup" aria-label="Billing interval">
      {(['month', 'year'] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn('relative rounded-full px-4 py-1.5 text-xs font-semibold transition-colors', value === v ? 'text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
        >
          {value === v ? <motion.span layoutId="vf-interval" className="absolute inset-0 rounded-full bg-primary" transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }} /> : null}
          <span className="relative">{v === 'month' ? 'Monthly' : 'Annual'}</span>
        </button>
      ))}
      {discountLabel ? <span className="mr-1.5 ml-1 rounded-full bg-caution-soft px-2 py-0.5 text-[10px] font-semibold text-caution">{discountLabel}</span> : null}
    </div>
  );
}

export function PlanCard({
  catalog,
  plan,
  interval,
  current,
  action,
}: {
  catalog: PlanCatalog;
  plan: PlanOut;
  interval: BillingInterval;
  current?: boolean;
  action?: ReactNode;
}) {
  const Icon = planIcon[plan.id] ?? LayersIcon;
  const price = planPrice(catalog, plan, interval);
  return (
    <div
      className={cn(
        'relative flex flex-col rounded-3xl border bg-card p-6 shadow-soft transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-[3px] hover:border-sky/45 hover:shadow-lift motion-reduce:hover:translate-y-0',
        plan.highlight && 'border-royal/70 ring-4 ring-royal/6 hover:border-royal',
      )}
      data-testid={`plan-${plan.id}`}
    >
      {plan.highlight ? (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-deep px-3 py-1 text-[11px] font-semibold text-white shadow-sm dark:bg-primary dark:text-primary-foreground">Most popular</span>
      ) : null}
      <div className="flex items-center gap-2">
        <span className="flex size-9 items-center justify-center rounded-xl bg-accent text-royal dark:text-accent-foreground">
          <Icon className="size-4.5" aria-hidden />
        </span>
        <span className="text-base font-semibold">{plan.name}</span>
        {current ? (
          <Badge tone="clear" className="ml-auto">
            Current plan
          </Badge>
        ) : null}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{plan.tagline}</p>
      <p className="mt-5 flex h-10 items-baseline gap-1" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={`${price}-${interval}`}
            className="flex items-baseline gap-1"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            <span className="text-4xl font-semibold tracking-tight">{price}</span>
            {price !== 'Custom' ? <span className="text-sm text-muted-foreground">/ {interval === 'month' ? 'month' : 'year'}</span> : null}
          </motion.span>
        </AnimatePresence>
      </p>
      <ul className="mt-5 flex-1 space-y-2.5 text-sm">
        {plan.features.map((f) => (
          <li key={f} className="flex gap-2">
            <CheckIcon className="mt-0.5 size-4 shrink-0 text-sky" aria-hidden />
            <span>{f}</span>
          </li>
        ))}
      </ul>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}

export function PlanGrid({
  catalog,
  interval,
  currentPlanId,
  renderAction,
  className,
}: {
  catalog: PlanCatalog;
  interval: BillingInterval;
  currentPlanId?: string | null;
  renderAction?: (plan: PlanOut) => ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('grid gap-5 md:grid-cols-3', className)}>
      {catalog.plans.map((p) => (
        <PlanCard key={p.id} catalog={catalog} plan={p} interval={interval} current={currentPlanId === p.id} action={renderAction?.(p)} />
      ))}
    </div>
  );
}

/** Scan usage for the current period. */
export function UsageMeter({ usage, compact = false, className }: { usage: SubscriptionOut['usage']; compact?: boolean; className?: string }) {
  const pct = usage.limit ? Math.min(100, (usage.used / usage.limit) * 100) : 0;
  const tone = pct >= 100 ? 'bg-signal' : pct >= 80 ? 'bg-caution' : 'bg-primary';
  return (
    <div className={cn('space-y-1.5', className)} data-testid="usage-meter">
      <div className={cn('flex justify-between gap-x-2 text-xs', compact ? 'flex-col' : 'items-baseline')}>
        <span className={cn('font-medium', compact ? 'text-muted-foreground' : 'text-sm text-foreground')}>Scan usage</span>
        <span className="tabular-nums text-muted-foreground">
          {usage.enforced ? (
            <>
              <span className="font-semibold text-foreground">{usage.used.toLocaleString()}</span> / {usage.limit.toLocaleString()} scans
            </>
          ) : (
            `${usage.used.toLocaleString()} scans · no limit (staff)`
          )}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <motion.div className={cn('h-full rounded-full', tone)} initial={{ width: 0 }} animate={{ width: `${usage.enforced ? pct : 0}%` }} transition={{ duration: 0.8, ease: [0.2, 0, 0, 1] }} />
      </div>
      {!compact ? (
        <p className="text-xs text-muted-foreground">
          {usage.enforced ? `${usage.remaining} left · ` : ''}Renews {new Date(usage.period_end).toLocaleDateString(undefined, { dateStyle: 'medium' })}
        </p>
      ) : null}
    </div>
  );
}

/** Stated wherever plans can be changed. */
export function DemoBillingNote({ className }: { className?: string }) {
  return (
    <p className={cn('flex items-start gap-2 rounded-xl border border-dashed bg-secondary/50 px-3 py-2 text-xs leading-relaxed text-muted-foreground', className)} data-testid="demo-billing-note">
      <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>
        <span className="font-medium text-foreground">Demonstration billing.</span> Prices are illustrative. No payment details are collected and no charges are made. A paid plan
        buys a larger allowance and more report detail; it does not make any verification result more correct.
      </span>
    </p>
  );
}
