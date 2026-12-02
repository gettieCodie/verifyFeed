import type { BillingInterval } from '@verifyfeed/contracts';
import { errorMessage } from '@verifyfeed/sdk';
import { Button, CheckoutView, EmptyState, Skeleton, SubscriptionOverview } from '@verifyfeed/ui';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useBillingMutations, usePlans, useSubscription } from '../lib/queries';

export function SubscriptionPage() {
  const sub = useSubscription();
  const plans = usePlans();
  const m = useBillingMutations();
  const navigate = useNavigate();
  if (sub.isError) return <EmptyState title="Subscription unavailable" description={errorMessage(sub.error)} />;
  if (!sub.data || !plans.data) return <Skeleton className="h-96 rounded-2xl" />;
  const err = m.cancel.error ?? m.resume.error ?? m.checkout.error;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Subscription</h1>
        <p className="mt-1 text-sm text-muted-foreground">Your plan, scan usage and billing.</p>
      </div>
      <SubscriptionOverview
        sub={sub.data}
        catalog={plans.data}
        onChoosePlan={(plan, interval) => navigate(`/subscription/checkout/${plan.id}?interval=${interval}`)}
        onDowngrade={() => m.checkout.mutate({ planId: plans.data.default_plan, interval: 'month' })}
        onCancel={() => m.cancel.mutate()}
        onResume={() => m.resume.mutate()}
        pending={m.cancel.isPending || m.resume.isPending || m.checkout.isPending}
        error={err ? errorMessage(err) : null}
      />
    </div>
  );
}

export function CheckoutPage() {
  const { planId } = useParams();
  const [params] = useSearchParams();
  const [interval, setPlanInterval] = useState<BillingInterval>(params.get('interval') === 'year' ? 'year' : 'month');
  const plans = usePlans();
  const { checkout } = useBillingMutations();
  const navigate = useNavigate();
  if (!plans.data) return <Skeleton className="h-96 rounded-2xl" />;
  const plan = plans.data.plans.find((p) => p.id === planId);
  if (!plan || plan.contact_sales || plan.id === plans.data.default_plan) {
    return <EmptyState title="This plan cannot be purchased here" description="Choose a plan from the Subscription page." action={<Button asChild><Link to="/subscription">Back to plans</Link></Button>} />;
  }
  return (
    <CheckoutView
      catalog={plans.data}
      plan={plan}
      interval={interval}
      onInterval={setPlanInterval}
      onConfirm={() => checkout.mutate({ planId: plan.id, interval })}
      onBack={() => navigate('/subscription')}
      pending={checkout.isPending}
      error={checkout.error ? errorMessage(checkout.error) : null}
      result={checkout.data}
      doneAction={
        <div className="flex justify-center gap-2">
          <Button asChild>
            <Link to="/subscription">View subscription</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/scans">Scan History</Link>
          </Button>
        </div>
      }
    />
  );
}
