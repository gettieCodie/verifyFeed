'use client';

import {
  Badge,
  Button,
  cn,
  GeometricArt,
  LogoMark,
  ResultChip,
  ScanReport,
  ScanResultCard,
  ScanThumb,
  SimulatedBadge,
  sourceTypeMeta,
} from '@verifyfeed/ui';
import {
  ArrowRightIcon,
  ChevronRightIcon,
  ClipboardCheckIcon,
  CoinsIcon,
  CopyIcon,
  ExternalLinkIcon,
  FileSearchIcon,
  HistoryIcon,
  ImageOffIcon,
  LinkIcon,
  MousePointerClickIcon,
  PlayCircleIcon,
  ScanSearchIcon,
  Settings2Icon,
  ShieldCheckIcon,
  SparklesIcon,
  UsersIcon,
  ZapIcon,
} from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { demoScan } from '../lib/fixtures';

const EASE_OUT = [0.2, 0, 0, 1] as const;

/** Section reveal: once, small upward offset. */
const fadeUp = { initial: { opacity: 0, y: 16 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.55, ease: EASE_OUT } };

/** Delay for the nth card in a group. */
const stagger = (i: number) => ({ ...fadeUp.transition, delay: i * 0.075 });

/** Hero entrance: one step per element, ~90 ms apart. */
const enter = (step: number) => ({
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.6, ease: 'easeOut' as const, delay: 0.05 + step * 0.09 },
});

export function SectionHeading({ eyebrow, title, description, center = true }: { eyebrow: string; title: ReactNode; description?: string; center?: boolean }) {
  return (
    <motion.div {...fadeUp} className={cn('max-w-2xl space-y-3', center && 'mx-auto text-center')}>
      <span className="inline-flex items-center rounded-full border border-sky/25 bg-accent px-3 py-1 text-xs font-semibold text-royal">{eyebrow}</span>
      <h2 className="text-3xl font-semibold tracking-tight text-balance md:text-4xl">{title}</h2>
      {description ? <p className="text-base leading-relaxed text-muted-foreground">{description}</p> : null}
    </motion.div>
  );
}

// ── 1. Hero ───────────────────────────────────────────────────────────────
export function Hero() {
  const strip = [
    { icon: ShieldCheckIcon, label: 'AI Content Analysis' },
    { icon: LinkIcon, label: 'Source Verification' },
    { icon: UsersIcon, label: 'Human Fact-Checking' },
    { icon: ZapIcon, label: 'Real-Time, In-Browser' },
  ];
  return (
    <section className="relative -mt-16 overflow-hidden pt-16">
      <div className="pointer-events-none absolute inset-0 bg-glow" />
      <div className="pointer-events-none absolute inset-0 bg-grid [mask-image:radial-gradient(ellipse_at_70%_30%,black,transparent_70%)]" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-6 pt-14 pb-10 md:grid-cols-[1.2fr_1fr] md:pt-20">
        <div className="space-y-7">
          <motion.span {...enter(0)} className="inline-flex items-center gap-2 rounded-full border border-sky/25 bg-accent px-3 py-1.5 text-xs font-semibold text-royal">
            <ShieldCheckIcon className="size-3.5" /> AI Content Verification
          </motion.span>
          <motion.h1 {...enter(1)} className="text-5xl leading-[1.04] font-semibold tracking-[-0.035em] text-navy md:text-[clamp(2.25rem,4.9vw,3.75rem)] md:whitespace-nowrap dark:text-foreground">
            Verify what you see.
            <br />
            <span className="text-royal dark:text-primary">Trust</span> what you share.
          </motion.h1>
          <motion.p {...enter(2)} className="max-w-lg text-lg leading-relaxed text-muted-foreground">
            Analyze images, videos, audio, and text for signs of AI generation, manipulation, and misleading information—right from your browser.
          </motion.p>
          <motion.div {...enter(3)} className="flex flex-wrap gap-3">
            <Button size="xl" asChild>
              <Link href="/install/">
                <ChromeGlyph /> Add to Chrome — It’s Free
              </Link>
            </Button>
            <Button size="xl" variant="outline" className="[&:hover_svg]:translate-x-0.5 [&_svg]:text-royal" asChild>
              <Link href="/#how">
                <PlayCircleIcon /> See How It Works
              </Link>
            </Button>
          </motion.div>
        </div>
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.8, ease: EASE_OUT, delay: 0.5 }}
          className="relative mx-auto w-full max-w-[340px] sm:max-w-[440px] md:max-w-[520px]"
        >
          <GeometricArt />
        </motion.div>
      </div>
      <div className="relative mx-auto max-w-6xl px-6 pb-14">
        <motion.ul {...enter(4)} className="grid grid-cols-2 gap-4 border-t pt-8 md:grid-cols-4" data-testid="hero-strip">
          {strip.map((s) => (
            <li key={s.label} className="group flex items-center gap-2.5 text-sm font-medium text-foreground/85 transition-colors duration-200 hover:text-foreground">
              <s.icon className="size-5 shrink-0 text-sky transition-[transform,color] duration-200 group-hover:-translate-y-0.5 group-hover:text-royal motion-reduce:group-hover:translate-y-0" aria-hidden /> {s.label}
            </li>
          ))}
        </motion.ul>
        <motion.div {...fadeUp} className="mt-8 grid gap-4 rounded-3xl border bg-card/70 p-6 shadow-soft backdrop-blur md:grid-cols-3 md:divide-x">
          {[
            ['4', 'content types', 'Images, video, audio and text'],
            ['100%', 'of results show evidence', 'Every score links to what produced it'],
            ['Human', 'review on request', 'Escalate any scan to fact-checkers'],
          ].map(([big, label, hint]) => (
            <div key={label} className="text-center md:px-4">
              <p className="text-3xl font-semibold tracking-tight">
                {big} <span className="text-base font-medium text-muted-foreground">{label}</span>
              </p>
              <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

function ChromeGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <circle cx="12" cy="12" r="11" fill="#fff" />
      <path d="M12 1a11 11 0 0 1 9.53 5.5H12a5.5 5.5 0 0 0-4.76 2.75L3.47 3.73A11 11 0 0 1 12 1Z" fill="#EA4335" />
      <path d="M21.53 6.5A11 11 0 0 1 12 23l4.76-8.25A5.5 5.5 0 0 0 17.5 12a5.47 5.47 0 0 0-1.1-3.3Z" fill="#FBBC04" />
      <path d="M12 23A11 11 0 0 1 3.47 3.73l4.77 8.27A5.5 5.5 0 0 0 16.76 14.75Z" fill="#34A853" />
      <circle cx="12" cy="12" r="4.2" fill="#4285F4" stroke="#fff" strokeWidth="1.3" />
    </svg>
  );
}

// ── 2. Product features ───────────────────────────────────────────────────
const FEATURES = [
  { icon: SparklesIcon, title: 'AI generation signals', body: 'Evaluated classifiers look for patterns typical of image and voice generators. Scores are shown only when a detector has an evaluation record.' },
  { icon: ImageOffIcon, title: 'Manipulation signs', body: 'Error-level analysis and metadata checks surface edits and recompression, labelled as informational when no threshold has been validated.' },
  { icon: CopyIcon, title: 'Recycled content', body: 'Claims about dates and places are flagged for review, because old photos reshared as news can only be settled by checking sources.' },
  { icon: LinkIcon, title: 'Source verification', body: 'See where content was found, its file fingerprint, and any provenance metadata or content credentials it carries.' },
  { icon: UsersIcon, title: 'Human fact-checking', body: 'Escalate any scan to a queue of human reviewers. Their resolution and public rationale come back to your report.' },
  { icon: HistoryIcon, title: 'History and reports', body: 'Every scan keeps a detailed report with summary, sources and evidence, synced between the extension and the dashboard.' },
];

export function Features() {
  return (
    <section id="product" className="scroll-mt-20 py-24">
      <div className="mx-auto max-w-6xl space-y-14 px-6">
        <SectionHeading eyebrow="Product" title="Evidence you can read, not a black box" description="VerifyFeed explains every result, says when it cannot judge, and hands hard cases to people." />
        <div className="grid gap-5 md:grid-cols-3">
          {FEATURES.map((f, i) => (
            <motion.div key={f.title} {...fadeUp} transition={stagger(i)} className="group rounded-3xl border bg-card p-6 shadow-soft transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-[3px] hover:border-sky/40 hover:shadow-lift motion-reduce:hover:translate-y-0">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-accent text-royal transition-colors duration-200 group-hover:bg-royal group-hover:text-white">
                <f.icon className="size-5" aria-hidden />
              </span>
              <h3 className="mt-5 text-base font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ── 3. How it works ───────────────────────────────────────────────────────
export function HowItWorks() {
  const steps = [
    { icon: MousePointerClickIcon, title: 'Spot it in your feed', body: 'Right-click an image, video or selected text, or open the VerifyFeed popup.' },
    { icon: ScanSearchIcon, title: 'Scan in one click', body: 'Choose Scan Image, Video, Audio or Text. Analysis runs on the VerifyFeed server.' },
    { icon: FileSearchIcon, title: 'Read the evidence', body: 'See the signal score, why it was flagged, sources and every detector that ran.' },
    { icon: ClipboardCheckIcon, title: 'Escalate if unsure', body: 'Send it to the Fact-Check Queue. A reviewer resolves it with a public rationale.' },
  ];
  return (
    <section id="how" className="relative scroll-mt-20 overflow-hidden border-y bg-card py-24">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-50 [mask-image:linear-gradient(to_bottom,transparent,black,transparent)]" />
      <div className="relative mx-auto max-w-6xl space-y-14 px-6">
        <SectionHeading eyebrow="How It Works" title="From doubt to evidence in four steps" />
        <ol className="relative grid gap-8 md:grid-cols-4">
          <span className="pointer-events-none absolute top-6 right-[12%] left-[12%] hidden h-px bg-[repeating-linear-gradient(90deg,var(--sky)_0_6px,transparent_6px_12px)] opacity-50 md:block" />
          {steps.map((s, i) => (
            <motion.li key={s.title} {...fadeUp} transition={stagger(i)} className="group relative text-center">
              <span className="relative mx-auto flex size-12 items-center justify-center rounded-2xl border bg-background text-royal shadow-soft transition-[transform,border-color] duration-200 group-hover:-translate-y-0.5 group-hover:border-sky/50 motion-reduce:group-hover:translate-y-0">
                <s.icon className="size-5" aria-hidden />
                <span className="absolute -top-2 -right-2 flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">{i + 1}</span>
              </span>
              <h3 className="mt-5 text-base font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
            </motion.li>
          ))}
        </ol>
      </div>
    </section>
  );
}

// ── 4. Browser extension preview ──────────────────────────────────────────
function PopupMock() {
  return (
    <div className="w-[340px] overflow-hidden rounded-3xl border bg-background shadow-elevated" aria-label="Extension popup preview">
      <div className="flex items-center gap-1.5 border-b bg-secondary/60 px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-[#ff5f57]" />
        <span className="size-2.5 rounded-full bg-[#febc2e]" />
        <span className="size-2.5 rounded-full bg-[#28c840]" />
      </div>
      <div className="space-y-4 p-5">
        <div className="flex items-center gap-2">
          <LogoMark />
          <span className="font-semibold">VerifyFeed</span>
          <Settings2Icon className="ml-auto size-4 text-muted-foreground" />
        </div>
        <div className="text-center">
          <p className="text-xl font-semibold tracking-tight">Check this content?</p>
          <p className="mt-1 text-sm text-muted-foreground">Scan for AI generation, manipulation, or misleading content.</p>
        </div>
        <div className="space-y-2.5">
          {(['image', 'video', 'audio', 'text'] as const).map((k) => {
            const Icon = sourceTypeMeta[k].icon;
            return (
              <div key={k} className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-3 shadow-soft">
                <span className="flex size-9 items-center justify-center rounded-xl bg-accent text-primary">
                  <Icon className="size-4.5" />
                </span>
                <span className="text-sm font-semibold">Scan {sourceTypeMeta[k].label}</span>
                <ChevronRightIcon className="ml-auto size-4 text-muted-foreground" />
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between border-t pt-3 text-xs">
          <span className="inline-flex items-center gap-1 font-medium text-primary underline">
            <ExternalLinkIcon className="size-3.5" /> Go to VerifyFeed
          </span>
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <CoinsIcon className="size-3.5" /> 12 free scans left
          </span>
        </div>
      </div>
    </div>
  );
}

function FeedMock() {
  return (
    <div className="w-[360px] overflow-hidden rounded-3xl border bg-card shadow-elevated" aria-label="Inline warning preview">
      <div className="flex items-center gap-3 p-4">
        <span className="flex size-9 items-center justify-center rounded-full bg-accent font-semibold text-accent-foreground">M</span>
        <div>
          <p className="text-sm font-semibold">Metro Today</p>
          <p className="text-xs text-muted-foreground">2h · Public</p>
        </div>
      </div>
      <p className="px-4 pb-3 text-sm">BREAKING: Flooding downtown this afternoon. #BreakingNews</p>
      <div className="relative">
        <img src="/demo-media/vf-demo-flood.jpg" alt="Flooded main street (Kingfisher, Oklahoma, 2007; public-domain FEMA photo)" className="aspect-[3/2] w-full border-y object-cover" />
        <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-signal-soft px-3 py-1.5 text-xs font-semibold text-signal shadow-elevated">⚠ Suspicious Content Detected</span>
      </div>
      <div className="flex justify-between px-4 py-2 text-xs text-muted-foreground">
        <span>👍 2.4K</span>
        <span>Comment 212 · Share 1.1K</span>
      </div>
      <div className="px-4 pb-4">
        <div className="flex items-center gap-3 rounded-2xl border border-primary/20 bg-accent/50 px-4 py-3">
          <LogoMark className="size-8" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">VerifyFeed</span>
            <span className="block text-xs text-muted-foreground">This post looks suspicious. Tap to view results.</span>
          </span>
          <ChevronRightIcon className="size-5 text-primary" />
        </div>
      </div>
    </div>
  );
}

export function ExtensionPreview() {
  return (
    <section className="py-24">
      <div className="mx-auto max-w-6xl space-y-14 px-6">
        <SectionHeading eyebrow="Browser Extension" title="Right where you scroll" description="Open the popup to scan anything on the page, or right-click media. Results appear beside your feed and inline on the post." />
        <div className="relative flex flex-wrap items-start justify-center gap-10">
          <div className="pointer-events-none absolute inset-x-0 top-1/3 h-40 bg-glow blur-2xl" />
          <motion.div {...fadeUp} className="relative">
            <PopupMock />
          </motion.div>
          <motion.div {...fadeUp} transition={stagger(1)} className="relative md:mt-14">
            <FeedMock />
          </motion.div>
        </div>
        <p className="text-center text-xs text-muted-foreground">Previews use fictional posts with real public-domain photos, and simulated results from VerifyFeed’s demo mode.</p>
      </div>
    </section>
  );
}

// ── 5 & 6. Scan results + detailed report ─────────────────────────────────
export function ReportsPreview() {
  const flagged = demoScan('synthetic-portrait', { media: 'vf-demo-portrait.jpg' });
  const detailed = demoScan('recycled-disaster-image', { media: 'vf-demo-flood.jpg', text: 'Happening right now downtown!' });
  return (
    <section className="border-y bg-card/60 py-24">
      <div className="mx-auto max-w-6xl space-y-14 px-6">
        <SectionHeading eyebrow="Scan Results & Reports" title="A clear answer, and the evidence behind it" description="Every scan shows a signal score, why it was flagged and where the content came from. The detailed report has summary, sources and detector details." />
        <div className="grid items-start gap-8 lg:grid-cols-[400px_1fr]">
          <motion.div {...fadeUp} className="rounded-3xl border bg-background p-5 shadow-elevated">
            <p className="mb-4 flex items-center justify-between text-sm font-semibold">
              Scan Results <SimulatedBadge className="px-1.5 text-[10px]" />
            </p>
            <ScanResultCard scan={flagged} onViewReport={() => document.getElementById('detailed-report')?.scrollIntoView({ behavior: 'smooth', block: 'center' })} />
          </motion.div>
          <motion.div {...fadeUp} transition={stagger(1)} id="detailed-report" className="rounded-3xl border bg-background p-6 shadow-elevated">
            <p className="mb-4 text-sm font-semibold">Detailed Report</p>
            <ScanReport
              scan={detailed}
              actions={
                <Button variant="outline" className="w-full" asChild>
                  <Link href="/install/">
                    <ShieldCheckIcon /> Escalate to Fact-Check Queue
                  </Link>
                </Button>
              }
            />
          </motion.div>
        </div>
      </div>
    </section>
  );
}

// ── 7. Fact-check queue preview ───────────────────────────────────────────
export function QueuePreview() {
  const rows = [
    { scan: demoScan('recycled-disaster-image', { media: 'vf-demo-flood.jpg', hoursAgo: 1 }), note: 'Is this photo really from today?' },
    { scan: demoScan('cloned-voice-clip', { type: 'audio', hoursAgo: 4 }), note: 'Voice note shared in a family group' },
    { scan: demoScan('misattributed-quote', { type: 'text', text: '“Facts are optional when the headline is good enough.”', hoursAgo: 20 }), note: 'Did the senator actually say this?' },
  ];
  return (
    <section className="py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-[1fr_1.3fr]">
        <SectionHeading
          center={false}
          eyebrow="Fact-Check Queue"
          title="People make the final call"
          description="Escalated scans land in a queue for trained reviewers. They assign themselves, examine the evidence and context, and publish a resolution with a rationale. Every action is recorded in an audit log."
        />
        <motion.div {...fadeUp} className="overflow-hidden rounded-3xl border bg-card shadow-elevated">
          <div className="flex border-b px-3 text-sm">
            {['Pending (3)', 'In Review (1)', 'Resolved (4)'].map((t, i) => (
              <span key={t} className={cn('-mb-px border-b-2 px-4 py-3 font-medium', i === 0 ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground')}>
                {t}
              </span>
            ))}
          </div>
          <ul className="divide-y">
            {rows.map(({ scan, note }) => (
              <li key={scan.id} className="flex items-center gap-4 px-4 py-3.5">
                <ScanThumb scan={scan} className="size-12" />
                <span className="w-12 text-sm font-medium max-sm:hidden">{sourceTypeMeta[scan.source_type].label}</span>
                <span className="min-w-0 flex-1 space-y-1">
                  <ResultChip scan={scan} />
                  <span className="block truncate text-xs text-muted-foreground">“{note}”</span>
                </span>
                <Button variant="outline" size="sm" className="rounded-full px-4" tabIndex={-1}>
                  Review
                </Button>
              </li>
            ))}
          </ul>
          <p className="border-t bg-secondary/40 px-4 py-2 text-[11px] text-muted-foreground">
            <Badge tone="simulated" className="mr-1.5 px-1.5 text-[10px]">
              Demo
            </Badge>
            Simulated cases from the demo dataset.
          </p>
        </motion.div>
      </div>
    </section>
  );
}

export function FinalCta() {
  return (
    <section className="px-6 pb-24">
      <motion.div {...fadeUp} className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-navy px-8 py-16 text-center text-white">
        <div className="pointer-events-none absolute inset-0 opacity-40 [background-image:radial-gradient(50%_80%_at_80%_0%,#1a66cc,transparent),radial-gradient(40%_60%_at_0%_100%,#0d33b3,transparent)]" />
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-20" />
        <div className="relative space-y-6">
          <h2 className="text-3xl font-semibold tracking-tight md:text-4xl">Pause before you share.</h2>
          <p className="mx-auto max-w-xl text-white/70">Install VerifyFeed and check the next post that makes you wonder.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button size="xl" className="bg-white text-navy hover:bg-white/90" asChild>
              <Link href="/install/">
                Get the Extension <ArrowRightIcon />
              </Link>
            </Button>
            <Button size="xl" variant="outline" className="border-white/20 bg-white/5 text-white hover:bg-white/10" asChild>
              <Link href="/pricing/">See pricing</Link>
            </Button>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
