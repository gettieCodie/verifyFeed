/**
 * Content script. Registered at runtime and injected only after a user gesture
 * (popup action or context menu) via chrome.scripting + activeTab, so it never
 * runs on pages the user did not ask about. Plain DOM code, no React, no
 * credentials: it only reads page context and shows a small toast.
 */
import { defineContentScript } from 'wxt/utils/define-content-script';
import { browser } from 'wxt/browser';
import type { ContentRequest, InlineMark, PageContext, PageMedia } from '@/lib/messages';

const MIN_SIDE = 120;
const MAX_MEDIA = 12;

function collect(): PageContext {
  const media: PageMedia[] = [];
  const seen = new Set<string>();
  const push = (m: PageMedia) => {
    if (!m.src || seen.has(m.src) || media.length >= MAX_MEDIA) return;
    seen.add(m.src);
    media.push(m);
  };
  for (const img of Array.from(document.images)) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w >= MIN_SIDE && h >= MIN_SIDE) push({ kind: 'image', src: img.currentSrc || img.src, width: w, height: h, alt: img.alt.slice(0, 200) });
  }
  for (const v of Array.from(document.querySelectorAll('video'))) {
    push({ kind: 'video', src: v.currentSrc || v.src, width: v.videoWidth, height: v.videoHeight, alt: v.title.slice(0, 200) });
  }
  for (const a of Array.from(document.querySelectorAll('audio'))) {
    push({ kind: 'audio', src: a.currentSrc || a.src, width: 0, height: 0, alt: a.title.slice(0, 200) });
  }
  media.sort((a, b) => b.width * b.height - a.width * a.height);
  const meta = (name: string) =>
    document.querySelector<HTMLMetaElement>(`meta[property="${name}"], meta[name="${name}"]`)?.content?.trim() ?? '';
  return {
    url: location.href,
    title: document.title.slice(0, 500),
    selection: (window.getSelection()?.toString() ?? '').trim().slice(0, 20_000),
    description: (meta('og:description') || meta('description')).slice(0, 2000),
    media,
  };
}

function toast(text: string, tone: 'info' | 'error') {
  document.getElementById('verifyfeed-toast-host')?.remove();
  const host = document.createElement('div');
  host.id = 'verifyfeed-toast-host';
  host.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;';
  const root = host.attachShadow({ mode: 'closed' });
  const box = document.createElement('div');
  box.setAttribute('role', 'status');
  box.textContent = text;
  box.style.cssText = [
    'font:500 13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif',
    'max-width:320px;padding:10px 14px;border-radius:12px',
    'box-shadow:0 8px 24px rgba(0,0,0,.18)',
    tone === 'error' ? 'background:#fff1f0;color:#a8071a;border:1px solid #ffccc7' : 'background:#0b1026;color:#eaf3fe;border:1px solid #1a2f6e',
    'transition:opacity .3s, transform .3s;opacity:0;transform:translateY(6px)',
  ].join(';');
  root.append(box);
  document.documentElement.append(host);
  requestAnimationFrame(() => {
    box.style.opacity = '1';
    box.style.transform = 'none';
  });
  setTimeout(() => {
    box.style.opacity = '0';
    setTimeout(() => host.remove(), 300);
  }, 4500);
}

const TONES: Record<InlineMark['tone'], { fg: string; bg: string; icon: string }> = {
  signal: { fg: '#b42318', bg: '#fff4f2', icon: '⚠' },
  caution: { fg: '#93370d', bg: '#fffaeb', icon: '?' },
  clear: { fg: '#067647', bg: '#ecfdf3', icon: '✓' },
  unknown: { fg: '#344054', bg: '#f2f4f7', icon: '•' },
};

function findMedia(src: string): HTMLElement | null {
  const all = [...Array.from(document.images), ...Array.from(document.querySelectorAll<HTMLMediaElement>('video, audio'))];
  return (all.find((el) => (el as HTMLImageElement).currentSrc === src || (el as HTMLImageElement).src === src) as HTMLElement | undefined) ?? null;
}

/** Inline result on the page (wireframe screen 2). Shadow DOM, no page CSS leaks in or out. */
function mark(msg: InlineMark) {
  document.querySelectorAll(`[data-verifyfeed-mark="${CSS.escape(msg.scanId)}"]`).forEach((n) => n.remove());
  const target = msg.src ? findMedia(msg.src) : null;
  const t = TONES[msg.tone];
  const host = document.createElement('div');
  host.dataset.verifyfeedMark = msg.scanId;
  const root = host.attachShadow({ mode: 'closed' });
  const font = 'font:500 13px/1.35 ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif';
  const demo = msg.simulated
    ? '<span style="margin-left:6px;padding:1px 6px;border-radius:999px;background:#e0f7fb;color:#0e7490;font-size:10px;font-weight:700;letter-spacing:.04em">DEMO</span>'
    : '';
  const pill = document.createElement('div');
  pill.setAttribute('role', 'status');
  pill.style.cssText = `${font};position:absolute;top:12px;left:12px;display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:999px;background:${t.bg};color:${t.fg};box-shadow:0 6px 18px rgba(11,16,38,.18);font-weight:600`;
  pill.innerHTML = `<span aria-hidden="true">${t.icon}</span><span></span>${demo}`;
  pill.querySelector('span:nth-child(2)')!.textContent = msg.title;
  const card = document.createElement('button');
  card.type = 'button';
  card.style.cssText = `${font};all:unset;${font};box-sizing:border-box;cursor:pointer;display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:14px;background:rgba(255,255,255,.96);color:#0b1026;border:1px solid #d5e6fb;box-shadow:0 10px 28px -10px rgba(26,102,204,.4);backdrop-filter:blur(8px)`;
  card.innerHTML =
    '<svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2.5 28 9.2v13.6L16 29.5 4 22.8V9.2Z" fill="#0D33B3"/><path d="m10.6 16.4 3.7 3.6 7.2-7.4" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
    '<span style="display:flex;flex-direction:column;min-width:0"><b style="font-weight:650">VerifyFeed</b><span style="color:#52637a;font-size:12px"></span></span><span aria-hidden="true" style="margin-left:auto;color:#1A66CC;font-size:18px">›</span>';
  (card.querySelector('span span') as HTMLElement).textContent = msg.detail;
  card.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    void browser.runtime.sendMessage({ type: 'vf:open-report', scanId: msg.scanId });
  });

  if (target) {
    const place = () => {
      const r = target.getBoundingClientRect();
      host.style.cssText = `position:absolute;z-index:2147483646;pointer-events:none;top:${r.top + scrollY}px;left:${r.left + scrollX}px;width:${r.width}px;height:${r.height}px`;
    };
    card.style.cssText += ';position:absolute;left:10px;right:10px;bottom:10px;pointer-events:auto';
    place();
    addEventListener('resize', place);
    root.append(pill, card);
  } else {
    host.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;width:340px';
    pill.style.cssText += ';position:static;margin-bottom:8px';
    root.append(pill, card);
  }
  document.documentElement.append(host);
  target?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

export default defineContentScript({
  registration: 'runtime',
  main() {
    const w = window as typeof window & { __verifyfeedLoaded?: boolean };
    if (w.__verifyfeedLoaded) return; // injected again on a later gesture
    w.__verifyfeedLoaded = true;
    browser.runtime.onMessage.addListener((msg: ContentRequest, _sender, sendResponse) => {
      if (msg?.type === 'vf:collect') {
        sendResponse(collect());
        return;
      }
      if (msg?.type === 'vf:toast') {
        toast(msg.text, msg.tone);
        sendResponse({ ok: true });
      }
      if (msg?.type === 'vf:mark') {
        mark(msg);
        sendResponse({ ok: true });
      }
    });
  },
});
