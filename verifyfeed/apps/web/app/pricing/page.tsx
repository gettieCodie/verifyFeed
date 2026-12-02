import type { Metadata } from 'next';
import { SectionHeading } from '../../components/Landing';
import { Faq, PlanComparison, PricingPlans } from '../../components/Pricing';

export const metadata: Metadata = { title: 'Pricing' };

export default function PricingPage() {
  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[480px] bg-glow" />
      <div className="relative mx-auto max-w-6xl space-y-16 px-6 py-20">
        <SectionHeading eyebrow="Pricing" title="Choose the right plan for you" description="Start free. Upgrade anytime. Prices are illustrative." />
        <PricingPlans />
        <PlanComparison />
        <div className="space-y-10">
          <SectionHeading eyebrow="FAQ" title="Questions about plans" />
          <Faq />
        </div>
      </div>
    </div>
  );
}
