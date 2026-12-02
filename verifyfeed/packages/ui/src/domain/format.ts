const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];

export function relativeTime(iso: string, now = Date.now()): string {
  const diff = (new Date(iso).getTime() - now) / 1000;
  for (const [unit, secs] of UNITS) {
    if (Math.abs(diff) >= secs) return rtf.format(Math.round(diff / secs), unit);
  }
  return 'just now';
}

export function absoluteTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function percent(score: number | null | undefined): string {
  return score === null || score === undefined ? '—' : `${Math.round(score * 100)}%`;
}

export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).host || null;
  } catch {
    return null;
  }
}

export function scanTitle(scan: { page_title?: string | null; original_filename?: string | null; text_excerpt?: string | null; source_url?: string | null; source_type: string }): string {
  if (scan.original_filename) return scan.original_filename;
  if (scan.text_excerpt) return scan.text_excerpt.length > 90 ? `${scan.text_excerpt.slice(0, 89)}…` : scan.text_excerpt;
  const host = hostOf(scan.source_url);
  if (host) return `${scan.source_type[0]!.toUpperCase()}${scan.source_type.slice(1)} from ${host}`;
  return scan.page_title || 'Untitled scan';
}
