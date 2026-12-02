import { errorMessage } from '@verifyfeed/sdk';
import { Alert, AlertDescription, AlertTitle, Button, EmptyState, HistoryList, Logo, ScanReport, Skeleton } from '@verifyfeed/ui';
import { AlertOctagonIcon, HistoryIcon, MousePointerClickIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { useNeedsSignIn, useRecentScans, useScan } from '@/components/ExtensionRoot';
import { openReport, ScanActions } from '@/components/ScanActions';
import { useExt } from '@/components/state';
import { INLINE_COPY, type InlineMark } from '@/lib/messages';

/** Follows the scan started from the context menu, live, beside the page. */
export function SidePanelApp() {
  const active = useExt((s) => s.activeScan);
  const needsSignIn = useNeedsSignIn();
  const recent = useRecentScans(8);
  const [picked, setPicked] = useState<string | null>(null);
  const scanId = picked ?? active?.scanId ?? recent.data?.items[0]?.id ?? null;
  const scan = useScan(scanId);
  // A submission is "in flight" until the worker records a scan id or an error,
  // or 15 s pass (the worker may have been terminated mid-request).
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    setExpired(false);
    if (!active || active.scanId || active.error) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, 15_000 - (Date.now() - active.at)));
    return () => clearTimeout(timer);
  }, [active]);
  const pendingSubmit = Boolean(active && !active.scanId && !active.error && !expired);

  // When the right-clicked scan completes, mark it inline on the page (once).
  const marked = useRef<string | null>(null);
  const data = scan.data;
  useEffect(() => {
    if (!data || !active?.tabId || active.scanId !== data.id || data.status !== 'completed' || !data.assessment) return;
    if (marked.current === data.id) return;
    marked.current = data.id;
    const copy = INLINE_COPY[data.assessment]!;
    const msg: InlineMark = { type: 'vf:mark', scanId: data.id, src: active.src ?? null, simulated: data.simulated || data.mode === 'demo', ...copy };
    void browser.tabs.sendMessage(active.tabId, msg).catch(() => undefined);
  }, [data, active]);

  return (
    <div className="min-h-svh bg-background">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b bg-background/85 px-4 py-3 backdrop-blur">
        <Logo />
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => openReport()}>
          <HistoryIcon /> History
        </Button>
      </header>
      <main className="space-y-6 p-4">
        {needsSignIn ? (
          <EmptyState title="Not signed in" description="Sign in from the extension settings to scan with your VerifyFeed server." action={<Button onClick={() => void browser.runtime.openOptionsPage()}>Settings</Button>} />
        ) : (
          <>
            {active?.error && !picked ? (
              <Alert tone="destructive" data-testid="sidepanel-error">
                <AlertOctagonIcon />
                <AlertTitle>Could not start the scan</AlertTitle>
                <AlertDescription>{active.error}</AlertDescription>
              </Alert>
            ) : null}
            {pendingSubmit && !picked ? <Skeleton className="h-40 rounded-2xl" /> : null}
            {scan.data ? (
              <section className="rounded-2xl border bg-card p-4 shadow-soft">
                <h2 className="mb-3 text-sm font-semibold">Scan Results</h2>
                <ScanReport scan={scan.data} compact onViewReport={() => openReport(scan.data.id)} actions={<ScanActions scan={scan.data} showOpen={false} />} />
              </section>
            ) : scan.isError ? (
              <Alert tone="destructive">
                <AlertDescription>{errorMessage(scan.error)}</AlertDescription>
              </Alert>
            ) : !scanId && !pendingSubmit ? (
              <EmptyState icon={MousePointerClickIcon} title="Right-click to verify" description="Right-click an image, video or selected text on any page and choose “Verify with VerifyFeed”. Results appear here." />
            ) : scanId ? (
              <Skeleton className="h-64 rounded-2xl" />
            ) : null}

            {recent.data?.items.length ? (
              <section className="space-y-2">
                <h2 className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Recent scans</h2>
                <HistoryList scans={recent.data.items} selectedId={scanId} onSelect={setPicked} />
              </section>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
