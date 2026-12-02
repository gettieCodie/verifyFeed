import { DemoClient, HttpClient, LocalStorageStore, type VerifyFeedClient } from '@verifyfeed/sdk';
import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { useSession } from '../stores/session';

export const APP_MODE: 'demo' | 'connected' = import.meta.env.VITE_VERIFYFEED_MODE === 'connected' ? 'connected' : 'demo';
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000';

export function createClient(mode: 'demo' | 'connected' = APP_MODE): VerifyFeedClient {
  if (mode === 'demo') {
    return new DemoClient({
      store: new LocalStorageStore(),
      mediaBaseUrl: `${import.meta.env.BASE_URL}demo-media/`,
      getUserId: () => useSession.getState().demoUserId,
    });
  }
  return new HttpClient({
    baseUrl: API_BASE_URL,
    clientName: 'dashboard',
    getToken: () => useSession.getState().token,
    setToken: (token) => {
      if (!token) useSession.getState().clear();
    },
    onUnauthorized: () => useSession.getState().clear(),
  });
}

const ClientContext = createContext<VerifyFeedClient | null>(null);

export function ClientProvider({ client, children }: { client?: VerifyFeedClient; children: ReactNode }) {
  const value = useMemo(() => client ?? createClient(), [client]);
  return <ClientContext.Provider value={value}>{children}</ClientContext.Provider>;
}

export function useClient(): VerifyFeedClient {
  const client = useContext(ClientContext);
  if (!client) throw new Error('useClient must be used inside <ClientProvider>');
  return client;
}
