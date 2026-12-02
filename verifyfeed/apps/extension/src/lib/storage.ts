/**
 * Extension storage layout.
 *
 *  storage.local   — settings, demo data (persisted; readable by content scripts,
 *                    so never put credentials here)
 *  storage.session — API bearer token + signed-in user (memory only; Chrome's
 *                    default access level keeps it out of content scripts)
 */
import type { UserOut } from '@verifyfeed/contracts';
import { type ConnectionSettings, DEFAULT_SETTINGS, DEMO_USERS, type KeyValueStore } from '@verifyfeed/sdk';
import { browser } from 'wxt/browser';

/** The extension acts as an ordinary submitter by default (demo mode). */
export const DEFAULT_DEMO_USER_ID = DEMO_USERS.find((u) => u.role === 'submitter')!.id;

export const KEYS = {
  settings: 'vf.settings',
  demoUserId: 'vf.demoUserId',
  token: 'vf.token',
  user: 'vf.user',
  activeScan: 'vf.activeScan',
} as const;

export interface ActiveScan {
  scanId: string | null;
  error: string | null;
  at: number;
  /** Where the scan was started, so the result can be marked inline on the page. */
  tabId?: number;
  src?: string;
}

export async function getSettings(): Promise<ConnectionSettings> {
  const raw = (await browser.storage.local.get(KEYS.settings))[KEYS.settings] as Partial<ConnectionSettings> | undefined;
  return { ...DEFAULT_SETTINGS, ...raw };
}

export async function saveSettings(settings: ConnectionSettings): Promise<void> {
  await browser.storage.local.set({ [KEYS.settings]: settings });
}

export async function getDemoUserId(): Promise<string> {
  return ((await browser.storage.local.get(KEYS.demoUserId))[KEYS.demoUserId] as string | undefined) ?? DEFAULT_DEMO_USER_ID;
}

export async function getToken(): Promise<string | null> {
  return ((await browser.storage.session.get(KEYS.token))[KEYS.token] as string | undefined) ?? null;
}

export async function getSessionUser(): Promise<UserOut | null> {
  return ((await browser.storage.session.get(KEYS.user))[KEYS.user] as UserOut | undefined) ?? null;
}

export async function setSession(token: string | null, user: UserOut | null): Promise<void> {
  if (token && user) await browser.storage.session.set({ [KEYS.token]: token, [KEYS.user]: user });
  else await browser.storage.session.remove([KEYS.token, KEYS.user]);
}

export async function setActiveScan(active: Omit<ActiveScan, 'at'>): Promise<void> {
  await browser.storage.session.set({ [KEYS.activeScan]: { ...active, at: Date.now() } satisfies ActiveScan });
}

export async function getActiveScan(): Promise<ActiveScan | null> {
  return ((await browser.storage.session.get(KEYS.activeScan))[KEYS.activeScan] as ActiveScan | undefined) ?? null;
}

/** KeyValueStore for the demo engine, backed by chrome.storage.local. */
export class ChromeLocalStore implements KeyValueStore {
  async get<T>(key: string) {
    return (await browser.storage.local.get(key))[key] as T | undefined;
  }
  async set<T>(key: string, value: T) {
    await browser.storage.local.set({ [key]: value });
  }
  async remove(key: string) {
    await browser.storage.local.remove(key);
  }
}

/** Origin pattern for optional host permission, e.g. http://localhost:8000 → http://localhost/* */
export function originPattern(apiBaseUrl: string): string {
  const url = new URL(apiBaseUrl);
  return `${url.protocol}//${url.hostname}/*`;
}
