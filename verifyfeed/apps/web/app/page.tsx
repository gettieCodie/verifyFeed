import { ExtensionPreview, Features, FinalCta, Hero, HowItWorks, QueuePreview, ReportsPreview, SectionHeading } from '../components/Landing';
import { Faq, PricingPlans } from '../components/Pricing';

export default function HomePage() {
  return (
    <>
      <Hero />
      <Features />
      <HowItWorks />
      <ExtensionPreview />
      <ReportsPreview />
      <QueuePreview />
      <section id="pricing" className="scroll-mt-20 border-t bg-card/60 py-24">
        <div className="mx-auto max-w-6xl space-y-12 px-6">
          <SectionHeading eyebrow="Pricing" title="Choose the right plan for you" description="Start free. Upgrade anytime." />
          <PricingPlans />
        </div>
      </section>
      <section id="faq" className="scroll-mt-20 py-24">
        <div className="mx-auto max-w-6xl space-y-12 px-6">
          <SectionHeading eyebrow="FAQ" title="Frequently asked questions" />
          <Faq />
        </div>
      </section>
      <FinalCta />
    </>
  );
}
