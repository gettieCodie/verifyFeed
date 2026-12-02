/**
 * MV3 service worker. Event-driven and stateless: every handler reads what it
 * needs from chrome.storage, because the worker can be terminated at any time.
 * No DOM APIs are used here.
 */
import { errorMessage } from '@verifyfeed/sdk';
import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { makeClient } from '@/lib/client';
import { CONTENT_SCRIPT_FILE, type ContentRequest, type PageContext } from '@/lib/messages';
import { scanFromMenuClick, scanFromPage } from '@/lib/scan-input';
import { getSettings, setActiveScan } from '@/lib/storage';

const MENU = [
  { id: 'vf-media', title: 'Verify this media with VerifyFeed', contexts: ['image', 'video', 'audio'] },
  { id: 'vf-selection', title: 'Verify selected text with VerifyFeed', contexts: ['selection'] },
  { id: 'vf-link', title: 'Verify linked page with VerifyFeed', contexts: ['link'] },
  { id: 'vf-page', title: 'Verify this page with VerifyFeed', contexts: ['page'] },
] as const;

async function notifyTab(tabId: number | undefined, msg: ContentRequest) {
  if (tabId === undefined) return;
  try {
    await browser.scripting.executeScript({ target: { tabId }, files: [CONTENT_SCRIPT_FILE] });
    await browser.tabs.sendMessage(tabId, msg);
  } catch {
    // Restricted pages (chrome://, Web Store) cannot be scripted; the side panel still shows status.
  }
}

async function collectPage(tabId: number): Promise<PageContext> {
  await browser.scripting.executeScript({ target: { tabId }, files: [CONTENT_SCRIPT_FILE] });
  return (await browser.tabs.sendMessage(tabId, { type: 'vf:collect' } satisfies ContentRequest)) as PageContext;
}

async function submitFromMenu(info: Parameters<Parameters<typeof browser.contextMenus.onClicked.addListener>[0]>[0], tab?: { id?: number; title?: string }) {
  await setActiveScan({ scanId: null, error: null });
  try {
    const settings = await getSettings();
    const client = makeClient(settings);
    let input = scanFromMenuClick(info, tab?.title);
    if (info.menuItemId === 'vf-page' && tab?.id !== undefined) input = scanFromPage(await collectPage(tab.id));
    if (!input) throw new Error('Nothing to verify was found for this click.');
    const scan = await client.createScan(input);
    await setActiveScan({ scanId: scan.id, error: null, tabId: tab?.id, src: info.srcUrl ?? undefined });
    await notifyTab(tab?.id, { type: 'vf:toast', tone: 'info', text: 'VerifyFeed is checking this. Results are in the side panel.' });
  } catch (err) {
    const message = errorMessage(err);
    await setActiveScan({ scanId: null, error: message });
    await notifyTab(tab?.id, { type: 'vf:toast', tone: 'error', text: `VerifyFeed: ${message}` });
  }
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(async () => {
    await browser.contextMenus.removeAll();
    for (const item of MENU) browser.contextMenus.create({ id: item.id, title: item.title, contexts: [...item.contexts] });
    // Let the toolbar icon open the popup; the side panel opens from menus and the popup.
    await browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    // sidePanel.open must run synchronously inside the user gesture, before any await.
    if (tab?.windowId !== undefined) void browser.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
    void submitFromMenu(info, tab);
  });

  browser.runtime.onMessage.addListener((msg: { type?: string; scanId?: string }, _sender, sendResponse) => {
    if (msg?.type === 'vf:open-report') {
      const hash = msg.scanId ? `#/scan/${msg.scanId}` : '#/history';
      void browser.tabs.create({ url: browser.runtime.getURL(`/report.html${hash}`) }).then(() => sendResponse({ ok: true }));
      return true;
    }
    return undefined;
  });
});
