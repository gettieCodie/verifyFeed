import type { AnalyticsInterval, AnalyticsSegment, ScanStatus, SourceType } from '@verifyfeed/contracts';
import type { AnalyticsParams } from '@verifyfeed/sdk';
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type RangeKey = '7d' | '30d' | '90d' | 'custom';
export const RANGES: { value: RangeKey; label: string; days?: number }[] = [
  { value: '7d', label: 'Last 7 Days', days: 7 },
  { value: '30d', label: 'Last 30 Days', days: 30 },
  { value: '90d', label: 'Last 90 Days', days: 90 },
  { value: 'custom', label: 'Custom Range' },
];

/** Administrator display preferences (this browser only). */
interface AdminPrefs {
  range: Exclude<RangeKey, 'custom'>;
  compare: 'previous' | 'none';
  interval: AnalyticsInterval;
  set: (p: Partial<Omit<AdminPrefs, 'set'>>) => void;
}
export const useAdminPrefs = create<AdminPrefs>()(
  persist((set) => ({ range: '30d', compare: 'previous', interval: 'day', set: (p) => set(p) }), { name: 'verifyfeed.admin.prefs' }),
);

const DAY = 86_400_000;
export const utcToday = () => new Date().toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const isIso = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

const TYPES: SourceType[] = ['image', 'video', 'text', 'audio'];
const STATUSES: ScanStatus[] = ['queued', 'processing', 'completed', 'failed'];
const SEGMENTS: AnalyticsSegment[] = ['all', 'free', 'paid', 'staff'];
const INTERVALS: AnalyticsInterval[] = ['day', 'week', 'month'];

/** Keys that describe the analytics view; carried across admin pages. */
export const VIEW_KEYS = ['range', 'start', 'end', 'compare', 'interval', 'type', 'status', 'segment'] as const;

/** Analytics filters live in the URL so drill-downs and shared links keep them. */
export function useAnalyticsParams() {
  const [sp, setSp] = useSearchParams();
  const prefs = useAdminPrefs();

  const view = useMemo(() => {
    const rawRange = sp.get('range') as RangeKey | null;
    const range: RangeKey = rawRange && RANGES.some((r) => r.value === rawRange) ? rawRange : prefs.range;
    const today = utcToday();
    let start: string;
    let end: string;
    if (range === 'custom' && isIso(sp.get('start')) && isIso(sp.get('end'))) {
      start = sp.get('start')!;
      end = sp.get('end')!;
    } else {
      const days = RANGES.find((r) => r.value === (range === 'custom' ? '30d' : range))!.days!;
      end = today;
      start = addDays(today, -(days - 1));
    }
    const compare = sp.get('compare') === 'none' ? 'none' : sp.get('compare') === 'previous' ? 'previous' : prefs.compare;
    const interval = (INTERVALS.find((i) => i === sp.get('interval')) ?? prefs.interval) as AnalyticsInterval;
    const sourceType = TYPES.find((t) => t === sp.get('type'));
    const status = STATUSES.find((s) => s === sp.get('status'));
    const segment = SEGMENTS.find((s) => s === sp.get('segment')) ?? 'all';
    const params: AnalyticsParams = { start, end, compare, interval, sourceType, status, segment };
    const activeFilters = [sourceType, status, segment !== 'all' ? segment : undefined].filter(Boolean).length;
    return { range, params, activeFilters };
  }, [sp, prefs.range, prefs.compare, prefs.interval]);

  const update = useCallback(
    (patch: Record<string, string | null | undefined>) =>
      setSp(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (v === null || v === undefined || v === '') next.delete(k);
            else next.set(k, v);
          }
          return next;
        },
        { replace: true },
      ),
    [setSp],
  );

  /** A link to another admin page that keeps the current date range and comparison. */
  const linkTo = useCallback(
    (path: string, extra: Record<string, string> = {}, keep: readonly string[] = ['range', 'start', 'end', 'compare']) => {
      const next = new URLSearchParams();
      for (const k of keep) {
        const v = sp.get(k);
        if (v) next.set(k, v);
      }
      for (const [k, v] of Object.entries(extra)) next.set(k, v);
      const q = next.toString();
      return q ? `${path}?${q}` : path;
    },
    [sp],
  );

  return { ...view, update, linkTo };
}
