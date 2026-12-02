/** Typed messages between extension contexts. */

export interface PageMedia {
  kind: 'image' | 'video' | 'audio';
  src: string;
  width: number;
  height: number;
  alt: string;
}

export interface PageContext {
  url: string;
  title: string;
  selection: string;
  description: string;
  media: PageMedia[];
}

export interface InlineMark {
  type: 'vf:mark';
  scanId: string;
  /** Media URL to mark; null marks the page as a whole (text scans). */
  src: string | null;
  tone: 'signal' | 'caution' | 'clear' | 'unknown';
  title: string;
  detail: string;
  simulated: boolean;
}

export type ContentRequest = { type: 'vf:collect' } | { type: 'vf:toast'; text: string; tone: 'info' | 'error' } | InlineMark;

/** Inline wording per assessment. Hedged: "suspicious" never means "proven fake". */
export const INLINE_COPY: Record<string, { tone: InlineMark['tone']; title: string; detail: string }> = {
  signals_detected: { tone: 'signal', title: 'Suspicious content detected', detail: 'This post looks suspicious. Tap to view results.' },
  inconclusive: { tone: 'caution', title: 'Needs a closer look', detail: 'VerifyFeed could not settle this. Tap to view results.' },
  no_signals_found: { tone: 'clear', title: 'No signals found', detail: 'This does not prove it is authentic. Tap to view results.' },
  insufficient_evidence: { tone: 'unknown', title: 'Can’t be assessed automatically', detail: 'Tap to view results or ask a fact-checker.' },
};

export type BackgroundRequest =
  | { type: 'vf:collect-active-tab'; tabId: number }
  | { type: 'vf:open-report'; scanId?: string };

export const CONTENT_SCRIPT_FILE = '/content-scripts/content.js';

/** Media URLs the backend can fetch. data:/blob: must be uploaded instead. */
export function isFetchableUrl(src: string): boolean {
  return /^https?:\/\//i.test(src);
}
