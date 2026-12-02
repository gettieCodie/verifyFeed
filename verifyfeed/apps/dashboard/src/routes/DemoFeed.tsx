import { demoMediaCredits, demoScenarios } from '@verifyfeed/contracts';
import { errorMessage, selectionKey, selectScenario } from '@verifyfeed/sdk';
import { Alert, AlertDescription, assessmentMeta, Badge, LogoMark, Switch } from '@verifyfeed/ui';
import { useMutation } from '@tanstack/react-query';
import { BellIcon, ChevronRightIcon, GlobeIcon, HomeIcon, Loader2Icon, MessageCircleIcon, MoreHorizontalIcon, SearchIcon, Share2Icon, ThumbsUpIcon, UsersIcon } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useClient } from '../lib/client';

/**
 * A fictional demonstration feed ("Chirpline") for trying the extension:
 * right-click an image, select text, or use the popup. Accounts and captions
 * are invented; the photos are real, public-domain or CC0 images whose actual
 * subject is credited under each post. File names carry the demo scenario tokens.
 */
const POSTS = [
  { id: 'flood', author: 'Metro Today', time: '2h', text: 'BREAKING: Flooding downtown this afternoon. Stay safe everyone! #BreakingNews', image: 'vf-demo-flood.jpg', likes: '2.4K', comments: 212, shares: '1.1K' },
  { id: 'portrait', author: 'Daily Faces', time: '3h', text: 'Unedited photo of the journalist who broke the story this morning. No filters!', image: 'vf-demo-portrait.jpg', likes: '860', comments: 74, shares: 129 },
  { id: 'crowd', author: 'City Pulse', time: '5h', text: 'Thousands at the march today. Huge turnout!', image: 'vf-demo-crowd.jpg', likes: '1.9K', comments: 341, shares: 402 },
  { id: 'quote', author: 'Quote Machine', time: '8h', text: '“Facts are optional when the headline is good enough.” — said by a famous senator yesterday (demo-quote)', image: 'vf-demo-quote.jpg', likes: '5.2K', comments: 988, shares: '2.3K' },
  { id: 'harbor', author: 'Harbor Desk', time: '1d', text: 'Sunset over the old harbor, shot this evening by our photo desk.', image: 'vf-demo-harbor.jpg', likes: '412', comments: 18, shares: 9 },
];

const INLINE: Record<string, { title: string; detail: string; tone: string }> = {
  signals_detected: { title: 'Suspicious Content Detected', detail: 'This post looks suspicious. Tap to view results.', tone: 'bg-signal-soft text-signal' },
  inconclusive: { title: 'Needs a closer look', detail: 'VerifyFeed could not settle this. Tap to view results.', tone: 'bg-caution-soft text-caution' },
  no_signals_found: { title: 'No signals found', detail: 'This does not prove it is authentic. Tap to view results.', tone: 'bg-clear-soft text-clear' },
  insufficient_evidence: { title: 'Can’t be assessed automatically', detail: 'Tap to view results or ask a fact-checker.', tone: 'bg-unknown-soft text-unknown' },
};

function Post({ post, preview }: { post: (typeof POSTS)[number]; preview: boolean }) {
  const client = useClient();
  const navigate = useNavigate();
  const src = new URL(`/demo-media/${post.image}`, window.location.origin).href;
  const scenario = selectScenario(selectionKey({ source_url: src }));
  const copy = INLINE[scenario.assessment]!;
  const Icon = assessmentMeta[scenario.assessment].icon;
  const credit = demoMediaCredits[post.image];
  const view = useMutation({
    mutationFn: () => client.createScan({ source_type: 'image', source_url: src, page_url: window.location.href, page_title: `${post.author} on Chirpline`, text: post.text }),
    onSuccess: (scan) => navigate(`/scans/${scan.id}`),
  });

  return (
    <article className="overflow-hidden rounded-2xl border bg-card shadow-soft" data-vf-post={post.id}>
      <div className="flex items-center gap-3 p-4 pb-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-gradient-to-br from-accent to-secondary font-semibold text-accent-foreground">{post.author[0]}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{post.author}</p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            {post.time} · Public <GlobeIcon className="size-3" />
          </p>
        </div>
        <MoreHorizontalIcon className="size-5 text-muted-foreground" />
      </div>
      <p className="px-4 pb-3 text-[15px] leading-relaxed">{post.text}</p>
      <div className="relative">
        <img src={`/demo-media/${post.image}`} alt={credit ? `Photo attached to ${post.author}'s post. Actual subject: ${credit.actual}` : `Photo attached to ${post.author}'s post`} className="max-h-[520px] w-full border-y object-cover" width={1000} height={665} />
        {preview && scenario.assessment !== 'no_signals_found' ? (
          <span className={`pointer-events-none absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shadow-elevated ${copy.tone}`} data-testid="inline-pill">
            <Icon className="size-3.5" aria-hidden /> {copy.title}
          </span>
        ) : null}
      </div>
      {credit ? (
        <p className="border-b bg-secondary/40 px-4 py-1.5 text-[11px] leading-snug text-muted-foreground" data-testid="photo-credit">
          <span className="font-medium text-foreground/80">Actual photo:</span> {credit.actual}. {credit.author} ·{' '}
          <a href={credit.source} target="_blank" rel="noreferrer noopener" className="underline-offset-2 hover:text-royal hover:underline">
            {credit.license}
          </a>
        </p>
      ) : null}
      <div className="flex items-center gap-4 px-4 py-2.5 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <ThumbsUpIcon className="size-4" /> {post.likes}
        </span>
        <span className="ml-auto">Comment {post.comments}</span>
        <span>Share {post.shares}</span>
      </div>
      {preview ? (
        <div className="px-4 pb-4">
          <button
            type="button"
            onClick={() => view.mutate()}
            disabled={view.isPending}
            className="group flex w-full items-center gap-3 rounded-2xl border border-primary/20 bg-accent/50 px-4 py-3 text-left transition-colors hover:border-primary/40 hover:bg-accent"
            data-testid="inline-card"
          >
            <LogoMark className="size-8" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-sm font-semibold">
                VerifyFeed
                <Badge tone="simulated" className="px-1.5 text-[10px]">
                  Preview · simulated
                </Badge>
              </span>
              <span className="block text-xs text-muted-foreground">{copy.detail}</span>
            </span>
            {view.isPending ? <Loader2Icon className="size-4 animate-spin text-primary" /> : <ChevronRightIcon className="size-5 text-primary transition-transform group-hover:translate-x-0.5" />}
          </button>
          {view.isError ? (
            <Alert tone="destructive" className="mt-2">
              <AlertDescription>{errorMessage(view.error)}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export function DemoFeedPage() {
  const [preview, setPreview] = useState(true);
  return (
    <div className="min-h-svh bg-secondary/50">
      <header className="sticky top-0 z-10 border-b bg-card/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-xl items-center gap-3 px-4">
          <span className="flex size-8 items-center justify-center rounded-full bg-foreground text-sm font-bold text-background">C</span>
          <label className="relative hidden flex-1 sm:block">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <span className="sr-only">Search Chirpline</span>
            <input className="h-9 w-full rounded-full bg-secondary pr-3 pl-9 text-sm outline-none" placeholder="Search" />
          </label>
          <nav className="ml-auto flex items-center gap-4 text-muted-foreground" aria-hidden>
            <HomeIcon className="size-5 text-primary" />
            <UsersIcon className="size-5" />
            <BellIcon className="size-5" />
            <MessageCircleIcon className="size-5" />
            <Share2Icon className="size-5" />
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-4 py-6">
        <div className="space-y-3 rounded-2xl border border-dashed bg-card p-4 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <LogoMark />
            <span className="font-semibold text-foreground">Chirpline · demonstration feed</span>
            <Badge tone="simulated" className="ml-auto">
              Fictional posts
            </Badge>
          </div>
          <p>
            The accounts and captions are fictional. The photos are real, openly licensed images (public domain or CC0); what each one actually shows is noted under it. With
            the extension installed, right-click an image and choose <strong>Verify this media with VerifyFeed</strong>, or open the popup and pick <strong>Scan Image</strong>.
          </p>
          <label className="flex items-center gap-2 text-foreground">
            <Switch checked={preview} onCheckedChange={setPreview} aria-label="Show inline preview" />
            Show a preview of the extension’s inline warnings ({demoScenarios.scenarios.length} simulated scenarios)
          </label>
        </div>
        {POSTS.map((p) => (
          <Post key={p.id} post={p} preview={preview} />
        ))}
      </main>
    </div>
  );
}
