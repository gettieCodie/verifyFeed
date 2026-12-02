import type { BillingInterval, PlanCatalog, PlanOut, SubscriptionOut } from '@verifyfeed/contracts';
import { ArrowLeftIcon, CheckCircle2Icon, CheckIcon, CreditCardIcon, Loader2Icon, ShieldCheckIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { cn } from '../lib/cn';
import { Alert, AlertDescription, Badge, Card } from '../primitives/basic';
import { Button } from '../primitives/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../primitives/overlay';
import { DemoBillingNote, IntervalToggle, PlanGrid, planIcon, planPrice, UsageMeter } from './billing';

const SALES_MAILTO = 'mailto:sales@verifyfeed.example?subject=VerifyFeed%20Team%20plan';

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });

export interface SubscriptionOverviewProps {
  sub: SubscriptionOut;
  catalog: PlanCatalog;
  /** Navigate to checkout for a paid plan. */
  onChoosePlan: (plan: PlanOut, interval: BillingInterval) => void;
  onDowngrade: () => void;
  onCancel: () => void;
  onResume: () => void;
  pending?: boolean;
  error?: string | null;
}

/** Account billing dashboard: current plan, usage, plan management. */
export function SubscriptionOverview({ sub, catalog, onChoosePlan, onDowngrade, onCancel, onResume, pending, error }: SubscriptionOverviewProps) {
  const [interval, setPlanInterval] = useState<BillingInterval>(sub.interval ?? 'month');
  const [billingOpen, setBillingOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const Icon = planIcon[sub.plan.id] ?? CreditCardIcon;
  const paid = sub.status !== 'free';

  return (
    <div className="space-y-8" data-testid="subscription">
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center gap-4 bg-gradient-to-r from-accent via-accent/50 to-transparent p-6">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-card text-primary shadow-soft">
            <Icon className="size-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold tracking-tight" data-testid="current-plan">
                {sub.plan.name} Plan
              </h2>
              {sub.status === 'active' ? <Badge tone="clear">Active</Badge> : sub.status === 'canceling' ? <Badge tone="caution">Ends {fmtDate(sub.current_period_end)}</Badge> : <Badge>Free</Badge>}
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {paid && sub.interval
                ? `${planPrice(catalog, sub.plan, sub.interval)} / ${sub.interval} · ${sub.status === 'canceling' ? 'Access until' : 'Next renewal'}: ${fmtDate(sub.current_period_end)}`
                : `Allowance resets ${fmtDate(sub.current_period_end)}`}
            </p>
          </div>
        </div>
        <div className="space-y-5 p-6">
          <UsageMeter usage={sub.usage} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => document.getElementById('vf-plans')?.scrollIntoView({ behavior: 'smooth' })}>
              Change Plan
            </Button>
            <Button variant="outline" onClick={() => setBillingOpen(true)}>
              Manage Billing
            </Button>
            {sub.status === 'active' ? (
              <Button variant="outline" className="border-destructive/30 text-destructive hover:bg-destructive/5 hover:text-destructive" onClick={() => setConfirmCancel(true)} disabled={pending}>
                Cancel Subscription
              </Button>
            ) : null}
            {sub.status === 'canceling' ? (
              <Button onClick={onResume} disabled={pending} data-testid="resume-subscription">
                {pending ? <Loader2Icon className="animate-spin" /> : null} Resume subscription
              </Button>
            ) : null}
          </div>
          {error ? (
            <Alert tone="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      </Card>

      <section id="vf-plans" className="space-y-5 scroll-mt-20">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Plans</h2>
            <p className="text-sm text-muted-foreground">Upgrade, downgrade or switch billing interval at any time.</p>
          </div>
          <IntervalToggle value={interval} onChange={setPlanInterval} discountLabel={catalog.annual_discount_label} />
        </div>
        <PlanGrid
          catalog={catalog}
          interval={interval}
          currentPlanId={sub.plan.id}
          renderAction={(plan) => {
            const isCurrent = plan.id === sub.plan.id && (plan.id === 'free' || sub.interval === interval) && sub.status !== 'canceling';
            if (plan.contact_sales)
              return (
                <Button variant="outline" className="w-full" asChild>
                  <a href={SALES_MAILTO}>Contact Sales</a>
                </Button>
              );
            if (isCurrent)
              return (
                <Button variant="secondary" className="w-full" disabled>
                  Current plan
                </Button>
              );
            if (plan.id === catalog.default_plan)
              return paid && sub.status !== 'canceling' ? (
                <Button variant="outline" className="w-full" onClick={onDowngrade} disabled={pending}>
                  Downgrade at period end
                </Button>
              ) : (
                <Button variant="secondary" className="w-full" disabled>
                  {sub.status === 'canceling' ? 'Starts after current period' : 'Current plan'}
                </Button>
              );
            return (
              <Button className="w-full" onClick={() => onChoosePlan(plan, interval)} data-testid={`choose-${plan.id}`}>
                {plan.id === sub.plan.id ? `Switch to ${interval === 'year' ? 'annual' : 'monthly'}` : `Upgrade to ${plan.name}`}
              </Button>
            );
          }}
        />
        <DemoBillingNote />
      </section>

      <Dialog open={billingOpen} onOpenChange={setBillingOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Billing</DialogTitle>
            <DialogDescription>This deployment uses demonstration billing.</DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
            <dt className="text-muted-foreground">Plan</dt>
            <dd>{sub.plan.name}</dd>
            <dt className="text-muted-foreground">Payment method</dt>
            <dd>None on file (demo)</dd>
            <dt className="text-muted-foreground">Invoices</dt>
            <dd>None. No charges are made in demo billing.</dd>
            <dt className="text-muted-foreground">Period</dt>
            <dd>
              {fmtDate(sub.current_period_start)} – {fmtDate(sub.current_period_end)}
            </dd>
          </dl>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBillingOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel your {sub.plan.name} subscription?</DialogTitle>
            <DialogDescription>
              You keep {sub.plan.name} until {fmtDate(sub.current_period_end)}, then move to the Free plan. You can resume before then.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmCancel(false)}>
              Keep plan
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => {
                onCancel();
                setConfirmCancel(false);
              }}
              data-testid="confirm-cancel"
            >
              Cancel subscription
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export interface CheckoutViewProps {
  catalog: PlanCatalog;
  plan: PlanOut;
  interval: BillingInterval;
  onInterval: (i: BillingInterval) => void;
  onConfirm: () => void;
  onBack: () => void;
  pending?: boolean;
  error?: string | null;
  /** Set after a successful checkout. */
  result?: SubscriptionOut | null;
  doneAction?: ReactNode;
}

/** Checkout demonstration. Asks for no payment details. */
export function CheckoutView({ catalog, plan, interval, onInterval, onConfirm, onBack, pending, error, result, doneAction }: CheckoutViewProps) {
  const amount = plan.price[interval] ?? 0;
  const monthlyEquivalent = interval === 'year' && plan.price.month ? plan.price.month * 12 : null;

  if (result) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="mx-auto max-w-md space-y-4 text-center" data-testid="checkout-success">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-clear-soft text-clear">
          <CheckCircle2Icon className="size-7" />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">You’re on {result.plan.name}</h1>
        <p className="text-sm text-muted-foreground">
          {result.usage.remaining.toLocaleString()} scans available until {fmtDate(result.current_period_end)}. No payment was taken (demonstration billing).
        </p>
        {doneAction}
      </motion.div>
    );
  }

  return (
    <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-[1fr_340px]" data-testid="checkout">
      <div className="space-y-6">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-4" /> Back to plans
        </button>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Checkout</h1>
          <p className="mt-1 text-sm text-muted-foreground">Confirm your plan. This is a demonstration: nothing is charged.</p>
        </div>
        <Card className="space-y-4 p-6">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold">Billing interval</span>
            <IntervalToggle value={interval} onChange={onInterval} discountLabel={catalog.annual_discount_label} />
          </div>
          <ul className="space-y-2 text-sm">
            {plan.features.map((f) => (
              <li key={f} className="flex gap-2">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" /> {f}
              </li>
            ))}
          </ul>
        </Card>
        <Card className="space-y-3 p-6">
          <div className="flex items-center gap-2">
            <CreditCardIcon className="size-4 text-muted-foreground" />
            <span className="text-sm font-semibold">Payment</span>
            <Badge tone="simulated" className="ml-auto">
              Demo
            </Badge>
          </div>
          <div className="rounded-xl border border-dashed bg-secondary/60 p-4 text-sm text-muted-foreground">
            No card or payment details are requested. Confirming records the plan on your account so the demo can show plan limits and features.
          </div>
        </Card>
      </div>

      <aside className="space-y-4 md:sticky md:top-20 md:self-start">
        <Card className="space-y-4 p-6">
          <h2 className="text-sm font-semibold">Order summary</h2>
          <div className="flex items-center justify-between text-sm">
            <span>
              VerifyFeed {plan.name} · {interval === 'year' ? 'Annual' : 'Monthly'}
            </span>
            <span className="tabular-nums">{planPrice(catalog, plan, interval)}</span>
          </div>
          {monthlyEquivalent && monthlyEquivalent > amount ? (
            <div className="flex items-center justify-between text-sm text-clear">
              <span>Annual saving</span>
              <span className="tabular-nums">
                −{catalog.currency_symbol}
                {(monthlyEquivalent - amount).toLocaleString()}
              </span>
            </div>
          ) : null}
          <div className="flex items-center justify-between border-t pt-4 text-base font-semibold">
            <span>Due today</span>
            <span className="tabular-nums">
              {catalog.currency_symbol}0 <span className="text-xs font-normal text-muted-foreground">(demo)</span>
            </span>
          </div>
          <Button size="lg" className="w-full" onClick={onConfirm} disabled={pending} data-testid="confirm-checkout">
            {pending ? <Loader2Icon className="animate-spin" /> : <ShieldCheckIcon />} Start {plan.name}
          </Button>
          {error ? (
            <Alert tone="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <p className={cn('text-xs leading-relaxed text-muted-foreground')}>
            Plans change scan allowances and report detail. They never change how a result is calculated or guarantee that it is correct.
          </p>
        </Card>
      </aside>
    </div>
  );
}
