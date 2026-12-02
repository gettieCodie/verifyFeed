import { DEFAULT_SETTINGS, DemoClient } from '@verifyfeed/sdk';
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { makeClient } from './client';
import { isFetchableUrl } from './messages';
import { scanFromMenuClick, scanFromPage } from './scan-input';
import { getSettings, getToken, KEYS, originPattern, saveSettings, setSession } from './storage';

describe('context-menu mapping', () => {
  it('maps media clicks to media scans', () => {
    const scan = scanFromMenuClick({ menuItemId: 'vf-media', mediaType: 'image', srcUrl: 'https://cdn.test/a.jpg', pageUrl: 'https://site.test/p' }, 'Title');
    expect(scan).toMatchObject({ source_type: 'image', source_url: 'https://cdn.test/a.jpg', page_url: 'https://site.test/p', page_title: 'Title' });
    expect(scan?.client_ref).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('maps selections to text scans and ignores empty input', () => {
    expect(scanFromMenuClick({ menuItemId: 'vf-selection', selectionText: '  a claim ' })).toMatchObject({ source_type: 'text', text: 'a claim' });
    expect(scanFromMenuClick({ menuItemId: 'vf-selection', selectionText: '   ' })).toBeNull();
    expect(scanFromMenuClick({ menuItemId: 'vf-media', mediaType: 'image' })).toBeNull();
  });

  it('builds page scans from collected context', () => {
    const scan = scanFromPage({ url: 'https://a.test', title: 'T', selection: '', description: 'desc', media: [] });
    expect(scan).toMatchObject({ source_type: 'page', page_url: 'https://a.test', text: 'desc' });
  });

  it('only treats http(s) media as server-fetchable', () => {
    expect(isFetchableUrl('https://x.test/a.png')).toBe(true);
    expect(isFetchableUrl('data:image/png;base64,AAA')).toBe(false);
    expect(isFetchableUrl('blob:https://x.test/123')).toBe(false);
  });
});

describe('storage and client selection', () => {
  beforeEach(() => fakeBrowser.reset());

  it('defaults to demo mode with the offline demo client', async () => {
    const settings = await getSettings();
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(makeClient(settings)).toBeInstanceOf(DemoClient);
  });

  it('switches to the HTTP client in connected mode', async () => {
    await saveSettings({ mode: 'connected', apiBaseUrl: 'http://localhost:8000' });
    expect(makeClient(await getSettings()).kind).toBe('connected');
    expect(originPattern('http://localhost:8000')).toBe('http://localhost/*');
  });

  it('keeps the token in session storage, never in local storage', async () => {
    await setSession('secret-token', { id: 'u', email: 'a@b.test', display_name: 'A', role: 'submitter' });
    expect(await getToken()).toBe('secret-token');
    const local = await fakeBrowser.storage.local.get(null);
    expect(JSON.stringify(local)).not.toContain('secret-token');
    await setSession(null, null);
    expect(await getToken()).toBeNull();
    expect((await fakeBrowser.storage.session.get(KEYS.user))[KEYS.user]).toBeUndefined();
  });

  it('runs a demo scan end-to-end through chrome.storage', async () => {
    const client = makeClient(DEFAULT_SETTINGS);
    const scan = await client.createScan({ source_type: 'image', source_url: 'https://x.test/vf-demo-crowd.svg' });
    expect(scan.mode).toBe('demo');
    const page = await client.listScans();
    expect(page.items.some((s) => s.id === scan.id)).toBe(true);
    // The extension acts as an ordinary submitter: plan allowance applies, the queue does not.
    const sub = await client.subscription();
    expect(sub.plan.id).toBe('free');
    expect(sub.usage.enforced).toBe(true);
    await expect(client.listScans({ scope: 'all' })).rejects.toMatchObject({ status: 403 });
  });
});
