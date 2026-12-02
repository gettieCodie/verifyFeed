import type { AnalyticsInterval } from '@verifyfeed/contracts';

export const fmtInt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : Math.round(n).toLocaleString('en-US'));
export const fmtPct = (x: number | null | undefined, digits = 1) => (x === null || x === undefined ? '—' : `${(x * 100).toFixed(digits)}%`);
export const share = (part: number, whole: number) => (whole ? part / whole : 0);

export function fmtHours(h: number | null | undefined): string {
  if (h === null || h === undefined) return '—';
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${h.toFixed(h < 10 ? 1 : 0)} h`;
  return `${(h / 24).toFixed(1)} days`;
}

export function fmtDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '—';
  if (seconds < 60) return `${Math.round(seconds)} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 86_400) return `${(seconds / 3600).toFixed(1)} h`;
  return `${(seconds / 86_400).toFixed(1)} days`;
}

const d = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);
export const fmtDay = (iso: string) => d(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const fmtDayLong = (iso: string) => d(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
export const fmtMonth = (iso: string) => d(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export function fmtBucket(iso: string, interval: AnalyticsInterval, long = false): string {
  if (interval === 'month') return fmtMonth(iso);
  if (interval === 'week') return `${long ? 'Week of ' : ''}${fmtDay(iso)}`;
  return long ? fmtDayLong(iso) : fmtDay(iso);
}

export const fmtPeriod = (p: { start: string; end: string }) => (p.start === p.end ? fmtDayLong(p.start) : `${fmtDay(p.start)} – ${fmtDayLong(p.end)}`);
