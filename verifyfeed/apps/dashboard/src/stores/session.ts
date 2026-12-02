import type { UserOut } from '@verifyfeed/contracts';
import { DEMO_USERS } from '@verifyfeed/sdk';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface SessionState {
  /** Connected mode: opaque bearer token issued by the API. */
  token: string | null;
  user: UserOut | null;
  /** Demo mode only: which seeded identity is acting. Not a security boundary. */
  demoUserId: string;
  setSession: (token: string, user: UserOut) => void;
  clear: () => void;
  setDemoUser: (id: string) => void;
}

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      demoUserId: DEMO_USERS[0]!.id,
      setSession: (token, user) => set({ token, user }),
      clear: () => set({ token: null, user: null }),
      setDemoUser: (demoUserId) => set({ demoUserId }),
    }),
    {
      name: 'verifyfeed.dashboard.session',
      // Session storage: tokens do not outlive the browser tab session.
      storage: createJSONStorage(() => sessionStorage),
    },
  ),
);

interface UiState {
  theme: 'light' | 'dark' | 'system';
  setTheme: (t: UiState['theme']) => void;
}

export const useUi = create<UiState>()(
  persist((set) => ({ theme: 'system', setTheme: (theme) => set({ theme }) }), { name: 'verifyfeed.dashboard.ui' }),
);
