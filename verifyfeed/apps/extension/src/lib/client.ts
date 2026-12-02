import { type ConnectionSettings, DemoClient, HttpClient, type VerifyFeedClient } from '@verifyfeed/sdk';
import { browser } from 'wxt/browser';
import { ChromeLocalStore, getDemoUserId, getToken, setSession } from './storage';

/**
 * Build the client for the current settings. Safe in the service worker
 * (no DOM): the demo engine only uses storage, crypto and timers.
 */
export function makeClient(settings: ConnectionSettings): VerifyFeedClient {
  if (settings.mode === 'demo') {
    return new DemoClient({
      store: new ChromeLocalStore(),
      // demo-media/ is added by the build:publicAssets hook, so WXT's typed PublicPath does not list it.
      mediaBaseUrl: (browser.runtime.getURL as (path: string) => string)('/demo-media/'),
      getUserId: getDemoUserId,
    });
  }
  return new HttpClient({
    baseUrl: settings.apiBaseUrl,
    clientName: 'extension',
    getToken,
    onUnauthorized: () => void setSession(null, null),
  });
}
