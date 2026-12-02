import type { UserOut } from '@verifyfeed/contracts';
import { type ConnectionSettings, DEFAULT_SETTINGS } from '@verifyfeed/sdk';
import { browser } from 'wxt/browser';
import { create } from 'zustand';
import { type ActiveScan, DEFAULT_DEMO_USER_ID, getActiveScan, getDemoUserId, getSessionUser, getSettings, KEYS } from '@/lib/storage';

/** UI-side mirror of extension storage. Storage stays the source of truth. */
interface ExtState {
  hydrated: boolean;
  settings: ConnectionSettings;
  demoUserId: string;
  user: UserOut | null;
  activeScan: ActiveScan | null;
  /** Bumped whenever demo data or the session changes in another context. */
  revision: number;
  hydrate: () => Promise<void>;
}

export const useExt = create<ExtState>((set) => ({
  hydrated: false,
  settings: DEFAULT_SETTINGS,
  demoUserId: DEFAULT_DEMO_USER_ID,
  user: null,
  activeScan: null,
  revision: 0,
  hydrate: async () => {
    const [settings, demoUserId, user, activeScan] = await Promise.all([getSettings(), getDemoUserId(), getSessionUser(), getActiveScan()]);
    set({ hydrated: true, settings, demoUserId, user, activeScan });
  },
}));

let listening = false;
export function listenToStorage(): void {
  if (listening) return;
  listening = true;
  browser.storage.onChanged.addListener((changes, area) => {
    const s = useExt.getState();
    if (area === 'local') {
      if (KEYS.settings in changes) useExt.setState({ settings: { ...DEFAULT_SETTINGS, ...(changes[KEYS.settings]!.newValue as object) } });
      if (KEYS.demoUserId in changes) useExt.setState({ demoUserId: changes[KEYS.demoUserId]!.newValue as string, revision: s.revision + 1 });
      if (Object.keys(changes).some((k) => k.startsWith('verifyfeed.demo'))) useExt.setState({ revision: useExt.getState().revision + 1 });
    }
    if (area === 'session') {
      if (KEYS.user in changes) useExt.setState({ user: (changes[KEYS.user]!.newValue as UserOut | undefined) ?? null, revision: s.revision + 1 });
      if (KEYS.activeScan in changes) useExt.setState({ activeScan: (changes[KEYS.activeScan]!.newValue as ActiveScan | undefined) ?? null });
    }
  });
}
