import type { Metadata } from 'next';
import { SectionHeading } from '../../components/Landing';
import { InstallSteps } from '../../components/Install';

export const metadata: Metadata = { title: 'Get the extension' };

export default function InstallPage() {
  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-glow" />
      <div className="relative mx-auto max-w-3xl space-y-12 px-6 py-20">
        <SectionHeading eyebrow="Get the Extension" title="Install VerifyFeed in Chrome" description="VerifyFeed is a thesis prototype and is not listed on the Chrome Web Store yet. Load it from the project folder in under a minute." />
        <InstallSteps />
      </div>
    </div>
  );
}
