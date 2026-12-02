import { isTerminal, VerifyFeedError, type VerifyFeedClient } from '@verifyfeed/sdk';
import { Skeleton, TooltipProvider } from '@verifyfeed/ui';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, StrictMode, useContext, useEffect, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { makeClient } from '@/lib/client';
import { listenToStorage, useExt } from './state';
import '@verifyfeed/design-tokens/fonts';
import '@/styles/app.css';

const ClientContext = createContext<VerifyFeedClient | null>(null);

export function useClient(): VerifyFeedClient {
  const c = useContext(ClientContext);
  if (!c) throw new Error('useClient outside ExtensionRoot');
  return c;
}

function useSystemTheme() {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.classList.toggle('dark', media.matches);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);
}

function Providers({ children }: { children: ReactNode }) {
  const hydrated = useExt((s) => s.hydrated);
  const settings = useExt((s) => s.settings);
  const revision = useExt((s) => s.revision);
  const qc = useQueryClient();
  const client = useMemo(() => makeClient(settings), [settings]);
  useSystemTheme();

  useEffect(() => {
    listenToStorage();
    void useExt.getState().hydrate();
  }, []);
  // Another context (service worker, popup, options) changed data or session.
  useEffect(() => {
    void qc.invalidateQueries();
  }, [revision, client, qc]);

  if (!hydrated) return <Skeleton className="m-4 h-40" />;
  return <ClientContext.Provider value={client}>{children}</ClientContext.Provider>;
}

export function mount(App: () => ReactNode) {
  const qc = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 3_000,
        retry: (n, err) => !(err instanceof VerifyFeedError && err.status >= 400 && err.status < 500) && n < 1,
      },
    },
  });
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={qc}>
        <TooltipProvider>
          <Providers>
            <App />
          </Providers>
        </TooltipProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

// ── queries ───────────────────────────────────────────────────────────────
function useIdentityKey() {
  const settings = useExt((s) => s.settings);
  const demoUserId = useExt((s) => s.demoUserId);
  const user = useExt((s) => s.user);
  return settings.mode === 'demo' ? `demo:${demoUserId}` : `api:${settings.apiBaseUrl}:${user?.id ?? 'anon'}`;
}

export function useNeedsSignIn(): boolean {
  const settings = useExt((s) => s.settings);
  const user = useExt((s) => s.user);
  return settings.mode === 'connected' && !user;
}

export function useScan(scanId: string | null | undefined) {
  const client = useClient();
  const id = useIdentityKey();
  return useQuery({
    queryKey: ['scan', id, scanId],
    queryFn: () => client.getScan(scanId!),
    enabled: Boolean(scanId),
    refetchInterval: (q) => (q.state.data && !isTerminal(q.state.data.status) ? 1200 : false),
  });
}

export function useRecentScans(limit = 5) {
  const client = useClient();
  const id = useIdentityKey();
  const needsSignIn = useNeedsSignIn();
  return useQuery({
    queryKey: ['scans', id, limit],
    queryFn: () => client.listScans({ limit }),
    enabled: !needsSignIn,
    refetchInterval: (q) => (q.state.data?.items.some((s) => !isTerminal(s.status)) ? 1500 : false),
  });
}

export function useMeta() {
  const client = useClient();
  return useQuery({ queryKey: ['meta', client.kind, useExt.getState().settings.apiBaseUrl], queryFn: () => client.meta(), staleTime: 60_000 });
}

export function useSubscription() {
  const client = useClient();
  const id = useIdentityKey();
  const needsSignIn = useNeedsSignIn();
  return useQuery({ queryKey: ['subscription', id], queryFn: () => client.subscription(), enabled: !needsSignIn, staleTime: 5_000 });
}

export function usePlans() {
  const client = useClient();
  return useQuery({ queryKey: ['plans', client.kind], queryFn: () => client.plans(), staleTime: 300_000 });
}
