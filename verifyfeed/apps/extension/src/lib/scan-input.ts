import type { ScanCreate } from '@verifyfeed/contracts';
import type { PageContext, PageMedia } from './messages';

/** Pure mapping from a context-menu click to a scan request (unit-tested). */
export interface MenuClick {
  menuItemId: string | number;
  mediaType?: string;
  srcUrl?: string;
  selectionText?: string;
  linkUrl?: string;
  pageUrl?: string;
}

export function scanFromMenuClick(info: MenuClick, pageTitle?: string): ScanCreate | null {
  const base = { page_url: info.pageUrl ?? null, page_title: pageTitle ?? null, client_ref: crypto.randomUUID() };
  switch (info.menuItemId) {
    case 'vf-media': {
      const kind = info.mediaType;
      if (!info.srcUrl || (kind !== 'image' && kind !== 'video' && kind !== 'audio')) return null;
      return { ...base, source_type: kind, source_url: info.srcUrl };
    }
    case 'vf-selection':
      return info.selectionText?.trim() ? { ...base, source_type: 'text', text: info.selectionText.trim() } : null;
    case 'vf-link':
      return info.linkUrl ? { ...base, source_type: 'page', page_url: info.linkUrl, page_title: null } : null;
    default:
      return null;
  }
}

export function scanFromMedia(media: PageMedia, page: PageContext): ScanCreate {
  return { source_type: media.kind, source_url: media.src, page_url: page.url, page_title: page.title, client_ref: crypto.randomUUID() };
}

export function scanFromPage(page: PageContext): ScanCreate {
  const text = page.selection || page.description || null;
  return { source_type: 'page', page_url: page.url, page_title: page.title, text, client_ref: crypto.randomUUID() };
}
