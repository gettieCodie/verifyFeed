import type { ScanCreate, SourceType } from '@verifyfeed/contracts';
import { errorMessage, VerifyFeedError } from '@verifyfeed/sdk';
import { Alert, AlertDescription, Button, EmptyState, Input, Logo, ModeBadge, ScanReport, Skeleton, sourceTypeMeta, Textarea, Tooltip } from '@verifyfeed/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftIcon,
  ChevronRightIcon,
  CoinsIcon,
  ExternalLinkIcon,
  FileUpIcon,
  LinkIcon,
  Loader2Icon,
  LogInIcon,
  MousePointerClickIcon,
  PanelRightOpenIcon,
  SendIcon,
  Settings2Icon,
  TextSelectIcon,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { useClient, useMeta, useNeedsSignIn, useScan, useSubscription } from '@/components/ExtensionRoot';
import { openApp, openReport, ScanActions } from '@/components/ScanActions';
import { useExt } from '@/components/state';
import { CONTENT_SCRIPT_FILE, type ContentRequest, isFetchableUrl, type PageContext, type PageMedia } from '@/lib/messages';
import { scanFromMedia, scanFromPage } from '@/lib/scan-input';

type MediaKind = 'image' | 'video' | 'audio';
type View = { name: 'home' } | { name: 'media'; kind: MediaKind } | { name: 'text' } | { name: 'result'; scanId: string };

const ROWS: { kind: MediaKind | 'text'; title: string; hint: string }[] = [
  { kind: 'image', title: 'Scan Image', hint: 'Photos and graphics' },
  { kind: 'video', title: 'Scan Video', hint: 'Clips and reels' },
  { kind: 'audio', title: 'Scan Audio', hint: 'Voice notes and clips' },
  { kind: 'text', title: 'Scan Text', hint: 'Claims, quotes and posts' },
];

const ACCEPT: Record<MediaKind, string> = { image: 'image/*', video: 'video/*', audio: 'audio/*' };

async function collectActiveTab(): Promise<PageContext> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new Error('No active tab.');
  try {
    await browser.scripting.executeScript({ target: { tabId: tab.id }, files: [CONTENT_SCRIPT_FILE] });
    return (await browser.tabs.sendMessage(tab.id, { type: 'vf:collect' } satisfies ContentRequest)) as PageContext;
  } catch {
    throw new Error('This page cannot be read by extensions (for example chrome:// pages or the Web Store). Paste a link instead.');
  }
}

function ScansLeft() {
  const sub = useSubscription();
  if (!sub.data) return <span className="h-4 w-24 animate-pulse rounded bg-muted" />;
  const { usage, plan } = sub.data;
  const label = !usage.enforced ? `${plan.name} · reviewer` : plan.id === 'free' ? `${usage.remaining} free scans left` : `${usage.remaining} scans left`;
  return (
    <button
      type="button"
      onClick={() => openApp('#/subscription')}
      className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
      data-testid="scans-left"
      title={`${plan.name} plan: ${usage.used} of ${usage.limit} scans used this period`}
    >
      <CoinsIcon className="size-3.5" aria-hidden /> {label}
    </button>
  );
}

function QuotaError({ error }: { error: unknown }) {
  const quota = error instanceof VerifyFeedError && error.code === 'quota_exceeded';
  return (
    <Alert tone="destructive" data-testid="popup-error">
      <AlertDescription>
        {errorMessage(error)}
        {quota ? (
          <button type="button" className="mt-1 block font-medium underline underline-offset-2" onClick={() => openApp('#/subscription')}>
            See plans
          </button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

function BackHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <Button variant="ghost" size="icon-sm" aria-label="Back" onClick={onBack}>
        <ArrowLeftIcon />
      </Button>
      <h2 className="text-base font-semibold">{title}</h2>
    </div>
  );
}

function MediaPicker({ kind, busy, onPick }: { kind: MediaKind; busy: boolean; onPick: (m: PageMedia, page: PageContext) => void }) {
  const settings = useExt((s) => s.settings);
  const collect = useMutation({ mutationFn: collectActiveTab });
  const media = collect.data?.media.filter((m) => m.kind === kind) ?? [];
  return (
    <div className="space-y-2">
      <Button variant="outline" className="h-11 w-full justify-start" onClick={() => collect.mutate()} disabled={busy || collect.isPending} data-testid="pick-from-page">
        {collect.isPending ? <Loader2Icon className="animate-spin" /> : <MousePointerClickIcon />} Pick {kind === 'audio' ? 'audio' : `${kind}s`} from this page
      </Button>
      {collect.isError ? <p className="text-xs text-destructive">{errorMessage(collect.error)}</p> : null}
      <AnimatePresence>
        {collect.data ? (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="overflow-hidden" data-testid="page-picker">
            {media.length ? (
              <div className="grid grid-cols-3 gap-2 pt-1">
                {media.slice(0, 9).map((m) => {
                  const blocked = settings.mode === 'connected' && !isFetchableUrl(m.src);
                  return (
                    <button
                      key={m.src}
                      type="button"
                      disabled={busy || blocked}
                      title={blocked ? 'Embedded media cannot be fetched by the server. Save and upload it instead.' : m.alt || m.src}
                      onClick={() => onPick(m, collect.data!)}
                      className="relative aspect-square overflow-hidden rounded-xl border bg-muted transition hover:ring-2 hover:ring-primary disabled:opacity-40"
                      data-testid="media-option"
                    >
                      {m.kind === 'image' ? <img src={m.src} alt={m.alt} className="size-full object-cover" referrerPolicy="no-referrer" /> : <span className="text-xs capitalize">{m.kind}</span>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-xl bg-secondary/70 px-3 py-2 text-xs text-muted-foreground">No {kind === 'audio' ? 'audio' : `${kind}s`} large enough were found on this page.</p>
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function PopupApp() {
  const client = useClient();
  const qc = useQueryClient();
  const settings = useExt((s) => s.settings);
  const needsSignIn = useNeedsSignIn();
  const meta = useMeta();
  const [view, setView] = useState<View>({ name: 'home' });
  const [link, setLink] = useState('');
  const [text, setText] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const current = useScan(view.name === 'result' ? view.scanId : null);

  const submit = useMutation({
    mutationFn: (input: ScanCreate | File) =>
      input instanceof File ? client.uploadScan({ file: input, filename: input.name, clientRef: crypto.randomUUID() }) : client.createScan(input),
    onSuccess: (scan) => {
      setView({ name: 'result', scanId: scan.id });
      setLink('');
      setText('');
      void qc.invalidateQueries({ queryKey: ['scans'] });
      void qc.invalidateQueries({ queryKey: ['subscription'] });
    },
  });
  const pageText = useMutation({ mutationFn: collectActiveTab, onSuccess: (page) => submit.mutate(scanFromPage(page)) });

  const openSidePanel = async () => {
    const win = await browser.windows.getCurrent();
    if (win.id !== undefined) await browser.sidePanel.open({ windowId: win.id });
    window.close();
  };

  const go = (v: View) => {
    submit.reset();
    pageText.reset();
    setLinkError(null);
    setView(v);
  };
  const busy = submit.isPending || pageText.isPending;
  const error = submit.error ?? pageText.error;

  return (
    <div className="flex min-h-[540px] w-[380px] flex-col bg-background">
      <header className="flex items-center gap-1.5 px-4 pt-4 pb-2">
        <Logo />
        <span className="ml-auto">
          {settings.mode === 'demo' ? <ModeBadge mode="offline-demo" /> : meta.data ? <ModeBadge mode={meta.data.analysis_mode} /> : null}
        </span>
        <Tooltip content="Open side panel">
          <Button variant="ghost" size="icon-sm" aria-label="Open side panel" onClick={openSidePanel}>
            <PanelRightOpenIcon />
          </Button>
        </Tooltip>
        <Tooltip content="Settings">
          <Button variant="ghost" size="icon-sm" aria-label="Settings" onClick={() => void browser.runtime.openOptionsPage()}>
            <Settings2Icon />
          </Button>
        </Tooltip>
      </header>

      <main className="flex-1 px-4 pb-4">
        {needsSignIn ? (
          <EmptyState
            icon={LogInIcon}
            title="Sign in to your VerifyFeed server"
            description={`Connected mode uses ${settings.apiBaseUrl}. Sign in from settings, or switch to demo mode.`}
            action={<Button onClick={() => void browser.runtime.openOptionsPage()}>Open settings</Button>}
          />
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={view.name + ('kind' in view ? view.kind : '')} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.16 }} className="space-y-4 pt-2">
              {view.name === 'home' ? (
                <>
                  <div className="space-y-1.5 px-1 pt-3 pb-1 text-center">
                    <h1 className="text-[22px] font-semibold tracking-tight">Check this content?</h1>
                    <p className="text-sm leading-relaxed text-muted-foreground">Scan for AI generation, manipulation, or misleading content.</p>
                  </div>
                  <nav className="space-y-2.5" aria-label="Scan type">
                    {ROWS.map((row) => {
                      const Icon = sourceTypeMeta[row.kind].icon;
                      return (
                        <button
                          key={row.kind}
                          type="button"
                          onClick={() => go(row.kind === 'text' ? { name: 'text' } : { name: 'media', kind: row.kind })}
                          className="group flex w-full items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-left shadow-soft transition-all hover:-translate-y-px hover:border-primary/40 hover:shadow-elevated"
                          data-testid={`scan-type-${row.kind}`}
                        >
                          <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-primary">
                            <Icon className="size-5" aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-semibold">{row.title}</span>
                            <span className="block text-xs text-muted-foreground">{row.hint}</span>
                          </span>
                          <ChevronRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
                        </button>
                      );
                    })}
                  </nav>
                </>
              ) : null}

              {view.name === 'media' ? (
                <>
                  <BackHeader title={`Scan ${view.kind[0]!.toUpperCase()}${view.kind.slice(1)}`} onBack={() => go({ name: 'home' })} />
                  <MediaPicker kind={view.kind} busy={busy} onPick={(m, page) => submit.mutate(scanFromMedia(m, page))} />
                  <div className="flex items-center gap-3 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                    <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
                  </div>
                  <form
                    className="space-y-1.5"
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!/^https?:\/\/\S+$/i.test(link.trim())) return setLinkError('Paste a link that starts with http:// or https://');
                      setLinkError(null);
                      submit.mutate({ source_type: view.kind as SourceType, source_url: link.trim(), client_ref: crypto.randomUUID() });
                    }}
                  >
                    <div className="flex gap-2">
                      <label className="relative flex-1">
                        <LinkIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                        <Input className="pl-9" placeholder={`Paste ${view.kind} link…`} aria-label="Media link" aria-invalid={!!linkError} value={link} onChange={(e) => setLink(e.target.value)} />
                      </label>
                      <Button type="submit" size="icon" className="size-10" aria-label="Verify link" disabled={busy}>
                        {submit.isPending ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
                      </Button>
                    </div>
                    {linkError ? <p className="text-xs text-destructive">{linkError}</p> : null}
                  </form>
                  <Button variant="soft" className="h-11 w-full" disabled={busy} onClick={() => fileRef.current?.click()} data-testid="upload-file">
                    <FileUpIcon /> Upload {view.kind === 'audio' ? 'an audio file' : `a ${view.kind}`}
                  </Button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept={ACCEPT[view.kind]}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) submit.mutate(f);
                      e.target.value = '';
                    }}
                  />
                </>
              ) : null}

              {view.name === 'text' ? (
                <>
                  <BackHeader title="Scan Text" onBack={() => go({ name: 'home' })} />
                  <Button variant="outline" className="h-11 w-full justify-start" disabled={busy} onClick={() => pageText.mutate()} data-testid="scan-page-text">
                    {pageText.isPending ? <Loader2Icon className="animate-spin" /> : <TextSelectIcon />} Use selected text on this page
                  </Button>
                  <form
                    className="space-y-2"
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (text.trim().length < 3) return setLinkError('Paste a claim or at least a few words.');
                      setLinkError(null);
                      submit.mutate({ source_type: 'text', text: text.trim(), client_ref: crypto.randomUUID() });
                    }}
                  >
                    <Textarea rows={5} maxLength={20_000} placeholder="Paste a claim, quote or post…" aria-label="Claim or post text" aria-invalid={!!linkError} value={text} onChange={(e) => setText(e.target.value)} />
                    {linkError ? <p className="text-xs text-destructive">{linkError}</p> : null}
                    <Button type="submit" className="h-11 w-full" disabled={busy}>
                      {submit.isPending ? <Loader2Icon className="animate-spin" /> : null} Scan Text
                    </Button>
                  </form>
                </>
              ) : null}

              {view.name === 'result' ? (
                <>
                  <BackHeader title="Scan Results" onBack={() => go({ name: 'home' })} />
                  {current.data ? (
                    <ScanReport scan={current.data} compact onViewReport={() => openReport(current.data.id)} actions={<ScanActions scan={current.data} showOpen={false} />} />
                  ) : (
                    <Skeleton className="h-56 rounded-2xl" />
                  )}
                  {current.isError ? (
                    <Alert tone="destructive">
                      <AlertDescription>{errorMessage(current.error)}</AlertDescription>
                    </Alert>
                  ) : null}
                </>
              ) : null}

              {error && view.name !== 'result' ? <QuotaError error={error} /> : null}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      <footer className="flex items-center justify-between border-t px-4 py-3">
        <button type="button" onClick={() => openReport()} className="inline-flex items-center gap-1.5 text-xs font-medium text-primary underline-offset-2 hover:underline" data-testid="go-to-verifyfeed">
          <ExternalLinkIcon className="size-3.5" aria-hidden /> Go to VerifyFeed
        </button>
        {!needsSignIn ? <ScansLeft /> : null}
      </footer>
    </div>
  );
}
