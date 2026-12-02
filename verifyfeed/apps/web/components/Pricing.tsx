'use client';

import type { BillingInterval } from '@verifyfeed/contracts';
import { planCatalog } from '@verifyfeed/contracts';
import { Button, DemoBillingNote, IntervalToggle, PlanGrid } from '@verifyfeed/ui';
import { CheckIcon, MinusIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { DASHBOARD_URL } from '../lib/fixtures';

const catalog = planCatalog();

export function PricingPlans() {
  const [interval, setPlanInterval] = useState<BillingInterval>('month');
  return (
    <div className="space-y-8">
      <div className="flex justify-center">
        <IntervalToggle value={interval} onChange={setPlanInterval} discountLabel={catalog.annual_discount_label} />
      </div>
      <PlanGrid
        catalog={catalog}
        interval={interval}
        renderAction={(plan) =>
          plan.contact_sales ? (
            <Button variant="outline" className="w-full" asChild>
              <a href="mailto:sales@verifyfeed.example?subject=VerifyFeed%20Team%20plan">Contact Sales</a>
            </Button>
          ) : plan.id === catalog.default_plan ? (
            <Button variant="outline" className="w-full" asChild>
              <Link href="/install/">Get Started</Link>
            </Button>
          ) : (
            <Button className="w-full" asChild>
              <a href={`${DASHBOARD_URL}/subscription/checkout/${plan.id}?interval=${interval}`}>Upgrade to {plan.name}</a>
            </Button>
          )
        }
      />
      <DemoBillingNote className="mx-auto max-w-3xl" />
    </div>
  );
}

export function PlanComparison() {
  const rows: { label: string; get: (p: (typeof catalog.plans)[number]) => string | boolean }[] = [
    { label: 'Scans per month', get: (p) => (p.contact_sales ? 'Custom' : p.entitlements.scans_per_month.toLocaleString()) },
    { label: 'Scan history', get: (p) => (p.entitlements.history_days >= 365 ? `${Math.round(p.entitlements.history_days / 365)} year${p.entitlements.history_days >= 730 ? 's' : ''}` : `${p.entitlements.history_days} days`) },
    { label: 'Summary, sources and evidence', get: () => true },
    { label: 'Human fact-check requests', get: () => true },
    { label: 'Detector provenance (Details tab)', get: (p) => p.entitlements.detailed_report },
    { label: 'Export reports (JSON)', get: (p) => p.entitlements.export },
    { label: 'Onboarding and dedicated support', get: (p) => p.contact_sales },
  ];
  return (
    <div className="overflow-x-auto rounded-3xl border bg-card shadow-soft">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b text-left">
            <th className="p-4 font-medium text-muted-foreground">Compare plans</th>
            {catalog.plans.map((p) => (
              <th key={p.id} className="p-4 text-center font-semibold">
                {p.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => (
            <tr key={r.label}>
              <td className="p-4">{r.label}</td>
              {catalog.plans.map((p) => {
                const v = r.get(p);
                return (
                  <td key={p.id} className="p-4 text-center">
                    {v === true ? <CheckIcon className="mx-auto size-4 text-primary" aria-label="Included" /> : v === false ? <MinusIcon className="mx-auto size-4 text-muted-foreground/50" aria-label="Not included" /> : v}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const FAQS = [
  {
    q: 'Is VerifyFeed always right?',
    a: 'No tool is. VerifyFeed shows evidence and its uncertainty, says “insufficient evidence” when no evaluated detector can judge, and lets you escalate to human fact-checkers. Treat a result as a reason to look closer, not as a verdict.',
  },
  {
    q: 'What does the percentage mean?',
    a: 'It is a signal score: how strongly evaluated detectors found patterns associated with generation or manipulation. It is only shown when a detector has an evaluation record. It is not a probability that the content is fake.',
  },
  {
    q: 'What is demo mode?',
    a: 'Demo mode runs entirely in your browser with seeded, clearly labelled simulated results, so you can try every screen without a server. Simulated results are never presented as real analysis.',
  },
  {
    q: 'What happens when I escalate to the Fact-Check Queue?',
    a: 'A reviewer picks up the case, examines the content and its context, and resolves it, for example as accurate, missing context, misleading, false, manipulated media or unverifiable, with a public rationale that appears on your report.',
  },
  {
    q: 'Do paid plans give more accurate results?',
    a: 'No. Every plan uses the same analysis. Plans change how many scans you get each month, how long history is kept, report detail and exports.',
  },
  {
    q: 'What data is stored, and for how long?',
    a: 'The content you scan, its report and any fact-check case. Scans are deleted automatically when your plan’s history window ends (30 days on Free), and you can delete any scan sooner.',
  },
];

export function Faq() {
  return (
    <div className="mx-auto max-w-3xl divide-y rounded-3xl border bg-card shadow-soft">
      {FAQS.map((f) => (
        <details key={f.q} className="group p-5 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium">
            {f.q}
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-primary transition-transform group-open:rotate-45">+</span>
          </summary>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
