'use client';

import { Button, Kbd } from '@verifyfeed/ui';
import { motion } from 'motion/react';
import { DASHBOARD_URL } from '../lib/fixtures';

const STEPS = [
  { title: 'Build the extension', body: <>In the project folder, run <Kbd>npm run build:extension</Kbd>.</> },
  { title: 'Open Chrome’s extensions page', body: <>Go to <Kbd>chrome://extensions</Kbd> and switch on <strong>Developer mode</strong> (top right).</> },
  { title: 'Load it', body: <>Click <strong>Load unpacked</strong> and choose <Kbd>apps/extension/.output/chrome-mv3</Kbd>.</> },
  { title: 'Pin and try it', body: <>Pin VerifyFeed from the puzzle-piece menu, open the demo feed, and right-click an image.</> },
];

export function InstallSteps() {
  return (
    <div className="space-y-8">
      <ol className="space-y-4">
        {STEPS.map((s, i) => (
          <motion.li key={s.title} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }} className="flex gap-4 rounded-3xl border bg-card p-5 shadow-soft">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground">{i + 1}</span>
            <div>
              <p className="font-semibold">{s.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
            </div>
          </motion.li>
        ))}
      </ol>
      <div className="flex flex-wrap justify-center gap-3">
        <Button size="lg" asChild>
          <a href={`${DASHBOARD_URL}/demo-feed`}>Open the demo feed</a>
        </Button>
        <Button size="lg" variant="outline" asChild>
          <a href={`${DASHBOARD_URL}/`}>Open the dashboard</a>
        </Button>
      </div>
      <p className="text-center text-xs text-muted-foreground">The extension starts in demo mode with simulated results. Connect it to a VerifyFeed server from its Settings page for real analysis.</p>
    </div>
  );
}
