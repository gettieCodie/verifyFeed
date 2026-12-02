/**
 * Synthetic platform analytics for the offline demo.
 *
 * The admin dashboard needs platform-scale numbers that the small demo
 * workspace (a handful of seeded scans) cannot provide. This module generates
 * a deterministic, clearly labelled synthetic dataset: every UTC day is drawn
 * from a PRNG seeded by the day number, so figures never change on refresh,
 * and every panel is aggregated from the same per-scan records with the same
 * definitions as the API (apps/api/verifyfeed_api/analytics.py), so totals
 * reconcile across KPI cards, charts and tables.
 *
 * Nothing here is real activity, and detection flags are not detector results.
 */
import type {
  ActivityItem,
  ActivityKind,
  ActivityPage,
  AnalyticsAlert,
  AnalyticsOut,
  Assessment,
  JobOut,
  JobPage,
  Resolution,
  ScanStatus,
  SourceType,
  SystemHealthOut,
} from '@verifyfeed/contracts';
import type { ActivityParams, AnalyticsParams, JobsParams } from '../client';
import { VerifyFeedError } from '../errors';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const MAX_DAYS = 366;
const OVERDUE_HOURS = 48;
/** Day number around which volumes are calibrated (2026-11-28). */
const ANCHOR = 20_785;

const TYPES = ['image', 'video', 'text', 'audio'] as const satisfies readonly SourceType[];
const TYPE_WEIGHTS = [0.45, 0.26, 0.2, 0.09];
const POPULATION = 6_400;
const STAFF = 36; // ids 0..35: reviewers (30) and admins (6)
/** Accounts that scan at all; the rest of the population is dormant. */
const SCANNING = 3_000;

// detection flag bits
const AI = 1;
const MANIP = 2;
const RECYCLED = 4;
const CLAIMS = 8;
const INCONCLUSIVE = 16;
const FLAG_PROB: Record<(typeof TYPES)[number], [number, number, number, number]> = {
  // ai, manipulation, recycled, claims
  image: [0.24, 0.17, 0.14, 0],
  video: [0.18, 0.21, 0.12, 0],
  audio: [0.31, 0.08, 0.05, 0],
  text: [0, 0, 0, 0.38],
};
const RESOLUTIONS: [Resolution, number][] = [
  ['accurate', 0.18],
  ['missing_context', 0.26],
  ['misleading', 0.17],
  ['false', 0.12],
  ['manipulated_media', 0.1],
  ['unverifiable', 0.17],
];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rngFor = (day: number, salt: number) => mulberry32(Math.imul(day, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b));

function pick<T>(r: number, items: readonly T[], weights: readonly number[]): T {
  let acc = 0;
  for (let i = 0; i < items.length; i++) {
    acc += weights[i]!;
    if (r < acc) return items[i]!;
  }
  return items[items.length - 1]!;
}

function poisson(rand: () => number, lambda: number): number {
  const l = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rand();
  } while (p > l);
  return k - 1;
}

const isoDay = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
const dayOf = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY);

// ── per-day generation ────────────────────────────────────────────────────
interface DemoCase {
  created: number;
  assigned: number;
  resolved: number;
  resolution: Resolution;
  type: number;
}

interface DayData {
  n: number;
  /** ms since epoch the scan was submitted */
  at: Float64Array;
  /** queue wait + processing time, ms */
  wait: Float64Array;
  proc: Float64Array;
  type: Uint8Array;
  owner: Uint16Array;
  fail: Uint8Array;
  flags: Uint8Array;
  assess: Uint8Array;
  cases: DemoCase[];
  signups: number;
  subscribed: { at: number; plan: 'pro' | 'team'; interval: 'month' | 'year' }[];
  canceled: number[];
}

const ASSESSMENTS: Assessment[] = ['signals_detected', 'no_signals_found', 'inconclusive', 'insufficient_evidence'];

const cache = new Map<number, DayData>();

function volume(day: number, rand: () => number): number {
  const growth = Math.min(2, Math.max(0.4, 1 + 0.0045 * (day - ANCHOR)));
  const dow = new Date(day * DAY).getUTCDay();
  const weekly = dow === 0 ? 0.8 : dow === 6 ? 0.86 : 1.08;
  return Math.round(440 * growth * weekly * (0.92 + rand() * 0.16));
}

function failProb(day: number): number {
  return Math.min(0.03, Math.max(0.006, 0.011 - 0.00016 * (day - ANCHOR)));
}

function generateDay(day: number): DayData {
  const hit = cache.get(day);
  if (hit) return hit;
  const rand = rngFor(day, 1);
  const n = volume(day, rand);
  const d: DayData = {
    n,
    at: new Float64Array(n),
    wait: new Float64Array(n),
    proc: new Float64Array(n),
    type: new Uint8Array(n),
    owner: new Uint16Array(n),
    fail: new Uint8Array(n),
    flags: new Uint8Array(n),
    assess: new Uint8Array(n),
    cases: [],
    signups: 0,
    subscribed: [],
    canceled: [],
  };
  const times = Array.from({ length: n }, () => rand()).sort((a, b) => a - b);
  const pFail = failProb(day);
  for (let i = 0; i < n; i++) {
    const t = day * DAY + times[i]! * DAY;
    d.at[i] = t;
    // Most jobs start within minutes; a few wait in retry back-off.
    d.wait[i] = -Math.log(1 - rand()) * (rand() < 0.9 ? 3 : 80) * 60_000;
    d.proc[i] = (40 + rand() * 200) * 1000;
    const ti = TYPES.indexOf(pick(rand(), TYPES, TYPE_WEIGHTS));
    d.type[i] = ti;
    d.owner[i] = rand() < 0.012 ? Math.floor(rand() * STAFF) : STAFF + Math.floor((SCANNING - STAFF) * rand() ** 1.6);
    d.fail[i] = rand() < pFail ? 1 : 0;
    const [pa, pm, pr, pc] = FLAG_PROB[TYPES[ti]!];
    let f = 0;
    if (rand() < pa) f |= AI;
    if (rand() < pm) f |= MANIP;
    if (rand() < pr) f |= RECYCLED;
    if (rand() < pc) f |= CLAIMS;
    if (rand() < 0.19) f |= INCONCLUSIVE;
    d.flags[i] = f;
    d.assess[i] = f & INCONCLUSIVE ? 2 : f & (AI | MANIP) ? 0 : rand() < 0.85 ? 1 : 3;
    if (!d.fail[i] && rand() < (f & (AI | MANIP | RECYCLED | CLAIMS) ? 0.08 : 0.006)) {
      const created = t + d.wait[i]! + d.proc[i]! + (0.2 + rand() * 6) * HOUR;
      const assignDelay = rand() < 0.86 ? -Math.log(1 - rand()) * 30 * HOUR : (30 + rand() * 120) * HOUR;
      const resolveTime = Math.min(240 * HOUR, Math.exp(Math.log(14) + 0.8 * gauss(rand)) * HOUR);
      d.cases.push({
        created,
        assigned: created + assignDelay,
        resolved: created + assignDelay + resolveTime,
        resolution: pick(
          rand(),
          RESOLUTIONS.map((r) => r[0]),
          RESOLUTIONS.map((r) => r[1]),
        ),
        type: ti,
      });
    }
  }
  const extra = rngFor(day, 2);
  const dow = new Date(day * DAY).getUTCDay();
  d.signups = Math.round((dow === 0 || dow === 6 ? 15 : 23) * (0.75 + extra() * 0.5));
  const subs = poisson(extra, 3.1);
  for (let i = 0; i < subs; i++) d.subscribed.push({ at: day * DAY + extra() * DAY, plan: extra() < 0.08 ? 'team' : 'pro', interval: extra() < 0.22 ? 'year' : 'month' });
  const cancels = poisson(extra, 1.1);
  for (let i = 0; i < cancels; i++) d.canceled.push(day * DAY + extra() * DAY);
  cache.set(day, d);
  if (cache.size > 900) cache.delete(cache.keys().next().value!);
  return d;
}

function gauss(rand: () => number): number {
  const u = 1 - rand();
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ── derived state ─────────────────────────────────────────────────────────
type Status = 'completed' | 'failed' | 'queued' | 'processing';
function statusAt(d: DayData, i: number, now: number): Status | null {
  const t = d.at[i]!;
  if (t > now) return null; // not submitted yet
  if (now < t + d.wait[i]!) return 'queued';
  if (now < t + d.wait[i]! + d.proc[i]!) return 'processing';
  return d.fail[i] ? 'failed' : 'completed';
}

/** Paid accounts: a fixed id range sized by net subscriptions so far. */
function paidCount(now: number): number {
  const today = Math.floor(now / DAY);
  let net = 0;
  for (let day = ANCHOR - 200; day <= today; day++) {
    const g = generateDay(day);
    net += g.subscribed.filter((s) => s.at <= now).length - g.canceled.filter((c) => c <= now).length;
  }
  return Math.max(120, 120 + net);
}

function segmentOf(owner: number, paid: number): 'staff' | 'paid' | 'free' {
  if (owner < STAFF) return 'staff';
  return owner < STAFF + paid ? 'paid' : 'free';
}

interface Filters {
  type: number | null;
  status: Status | null;
  segment: 'all' | 'free' | 'paid' | 'staff';
}

function* scans(from: number, to: number, now: number, f: Filters, paid: number, useStatus = true) {
  for (let day = from; day <= to; day++) {
    const d = generateDay(day);
    for (let i = 0; i < d.n; i++) {
      if (f.type !== null && d.type[i] !== f.type) continue;
      const st = statusAt(d, i, now);
      if (!st) continue;
      if (useStatus && f.status && st !== f.status) continue;
      if (f.segment !== 'all' && segmentOf(d.owner[i]!, paid) !== f.segment) continue;
      yield { day, d, i, st };
    }
  }
}

function casesUntil(now: number, type: number | null, lookbackDays: number) {
  const today = Math.floor(now / DAY);
  const out: DemoCase[] = [];
  for (let day = today - lookbackDays; day <= today; day++) for (const c of generateDay(day).cases) if (c.created <= now && (type === null || c.type === type)) out.push(c);
  return out;
}

const caseStatus = (c: DemoCase, now: number) => (now < c.assigned ? 'open' : now < c.resolved ? 'in_review' : 'resolved');

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return Math.round((s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) * 10) / 10;
}
const pctChange = (v: number, p: number | null) => (p === null || p === 0 ? null : Math.round(((v - p) / p) * 1000) / 10);

function bucketStart(day: number, interval: string): number {
  const date = new Date(day * DAY);
  if (interval === 'week') return day - ((date.getUTCDay() + 6) % 7);
  if (interval === 'month') return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / DAY);
  return day;
}

// ── public API (shapes match the server) ──────────────────────────────────
export function resolveRange(params: AnalyticsParams, now: number): { start: number; end: number } {
  const today = Math.floor(now / DAY);
  const end = params.end ? dayOf(params.end) : today;
  const start = params.start ? dayOf(params.start) : end - 29;
  if (Number.isNaN(start) || Number.isNaN(end)) throw new VerifyFeedError(422, 'invalid_range', 'Use dates in the form YYYY-MM-DD.');
  if (start > end) throw new VerifyFeedError(422, 'invalid_range', 'The start date must be on or before the end date.');
  if (end > today) throw new VerifyFeedError(422, 'invalid_range', 'The end date cannot be in the future.');
  if (end - start + 1 > MAX_DAYS) throw new VerifyFeedError(422, 'invalid_range', `Choose a range of at most ${MAX_DAYS} days.`);
  return { start, end };
}

const DETECTION: { key: AnalyticsOut['detection']['categories'][number]['key']; label: string; bit: number }[] = [
  { key: 'ai_generation', label: 'AI Generation', bit: AI },
  { key: 'manipulation', label: 'Manipulation', bit: MANIP },
  { key: 'recycled_content', label: 'Recycled Content', bit: RECYCLED },
  { key: 'claims_review', label: 'Claims to Check', bit: CLAIMS },
  { key: 'inconclusive', label: 'Inconclusive', bit: INCONCLUSIVE },
];

export const DEMO_DEFINITIONS: Record<string, string> = {
  total_scans: 'Scans submitted in the period that match the filters.',
  active_users: 'Distinct accounts that submitted at least one scan in the period (matching the filters).',
  pending_reviews: 'Fact-check requests waiting for a reviewer right now. Overdue: waiting longer than the review threshold.',
  failure_rate: 'Failed ÷ finished (completed + failed) scans submitted in the period. Lower is better. Ignores the status filter.',
  detection:
    'Share of completed scans in the period with each indicator. One scan can have several, so shares can add up to more than 100%. ' +
    'AI generation and manipulation count only evaluated detector scores of at least 60% (or a declared AI provenance tag); ' +
    'recycled content and claims to check count scans where context such as dates, places or quotes needs a human check. ' +
    'These are detector signals, not verified findings.',
  review_queue: 'Pending and In Review are current counts. Resolved counts cases resolved during the period.',
  median_resolution: 'Median time from fact-check request to resolution, for cases resolved in the period.',
  segments: 'Free: submitters without a paid plan. Paid: submitters with an active paid plan. Staff: reviewers and admins. Segments use each account’s current plan.',
  dates: 'Days are UTC calendar days. The comparison period is the same number of days immediately before.',
  overdue_after_hours: String(OVERDUE_HOURS),
  demo: 'Synthetic demonstration dataset generated in the browser. It does not describe real users, scans or detector results.',
};

export function demoAnalytics(params: AnalyticsParams, now: number): AnalyticsOut {
  const { start, end } = resolveRange(params, now);
  const n = end - start + 1;
  const compare = params.compare !== 'none';
  const pStart = start - n;
  const pEnd = start - 1;
  const interval = params.interval ?? 'day';
  const f: Filters = {
    type: params.sourceType && (TYPES as readonly string[]).includes(params.sourceType) ? TYPES.indexOf(params.sourceType as (typeof TYPES)[number]) : params.sourceType ? -1 : null,
    status: (params.status as Status | undefined) ?? null,
    segment: params.segment ?? 'all',
  };
  const paid = paidCount(now);
  const idx = (day: number) => day - start;

  const series = new Array<number>(n).fill(0);
  const usersByDay = Array.from({ length: n }, () => new Set<number>());
  const active = new Set<number>();
  const byType = new Map<string, number>();
  for (const { day, d, i } of scans(start, end, now, f, paid)) {
    series[idx(day)]!++;
    usersByDay[idx(day)]!.add(d.owner[i]!);
    active.add(d.owner[i]!);
    const t = TYPES[d.type[i]!]!;
    byType.set(t, (byType.get(t) ?? 0) + 1);
  }
  let prevSeries: number[] | null = null;
  let prevActive: number | null = null;
  if (compare) {
    prevSeries = new Array<number>(n).fill(0);
    const set = new Set<number>();
    for (const { day, d, i } of scans(pStart, pEnd, now, f, paid)) {
      prevSeries[day - pStart]!++;
      set.add(d.owner[i]!);
    }
    prevActive = set.size;
  }

  // failure rate, status breakdown, detection (status filter ignored)
  const failed = new Array<number>(n).fill(0);
  const finished = new Array<number>(n).fill(0);
  const byStatus = new Map<ScanStatus, number>();
  const byAssessment = new Map<Assessment, number>();
  const det = new Map<string, number>();
  let completed = 0;
  for (const { day, d, i, st } of scans(start, end, now, f, paid, false)) {
    byStatus.set(st, (byStatus.get(st) ?? 0) + 1);
    if (st === 'failed' || st === 'completed') finished[idx(day)]!++;
    if (st === 'failed') failed[idx(day)]!++;
    if (st === 'completed') {
      completed++;
      const a = ASSESSMENTS[d.assess[i]!]!;
      byAssessment.set(a, (byAssessment.get(a) ?? 0) + 1);
      for (const c of DETECTION) if (d.flags[i]! & c.bit) det.set(c.key, (det.get(c.key) ?? 0) + 1);
    }
  }
  const failedTotal = failed.reduce((a, b) => a + b, 0);
  const finishedTotal = finished.reduce((a, b) => a + b, 0);
  const rate = finishedTotal ? failedTotal / finishedTotal : null;
  let prevRate: number | null = null;
  if (compare) {
    let pf = 0;
    let pn = 0;
    for (const { st } of scans(pStart, pEnd, now, f, paid, false)) {
      if (st === 'failed' || st === 'completed') pn++;
      if (st === 'failed') pf++;
    }
    prevRate = pn ? pf / pn : null;
  }

  // review queue
  const caseType = f.type === null ? null : f.type;
  const all = casesUntil(now, caseType, 30 + n * 2);
  const lo = start * DAY;
  const hi = (end + 1) * DAY;
  const pending = all.filter((c) => caseStatus(c, now) === 'open');
  const inReview = all.filter((c) => caseStatus(c, now) === 'in_review').length;
  const overdue = pending.filter((c) => now - c.created > OVERDUE_HOURS * HOUR).length;
  const resolvedIn = (a: number, b: number) => all.filter((c) => c.resolved <= now && c.resolved >= a && c.resolved < b);
  const resolved = resolvedIn(lo, hi);
  const requestedSeries = new Array<number>(n).fill(0);
  for (const c of all) if (c.created >= lo && c.created < hi) requestedSeries[Math.floor(c.created / DAY) - start]!++;
  const prevResolved = compare ? resolvedIn(pStart * DAY, start * DAY) : null;
  const resolutionCounts = new Map<Resolution, number>();
  for (const c of resolved) resolutionCounts.set(c.resolution, (resolutionCounts.get(c.resolution) ?? 0) + 1);

  // users & subscriptions
  const today = Math.floor(now / DAY);
  let signupsBefore = 0;
  for (let day = ANCHOR - 200; day < start; day++) signupsBefore += generateDay(day).signups;
  const newSeries = Array.from({ length: n }, (_, k) => (start + k === today ? Math.round(generateDay(start + k).signups * ((now % DAY) / DAY)) : generateDay(start + k).signups));
  let prevNew: number | null = null;
  if (compare) {
    prevNew = 0;
    for (let day = pStart; day <= pEnd; day++) prevNew += generateDay(day).signups;
  }
  const newUsers = newSeries.reduce((a, b) => a + b, 0);
  const totalUsers = POPULATION - 1_500 + signupsBefore + newUsers;
  const subsIn = (a: number, b: number) => {
    let s = 0;
    let c = 0;
    const daily: number[] = [];
    for (let day = Math.floor(a / DAY); day < Math.floor(b / DAY); day++) {
      const g = generateDay(day);
      const ns = g.subscribed.filter((x) => x.at <= now).length;
      daily.push(ns);
      s += ns;
      c += g.canceled.filter((x) => x <= now).length;
    }
    return { s, c, daily };
  };
  const cur = subsIn(lo, hi);
  const prevSubs = compare ? subsIn(pStart * DAY, start * DAY) : null;
  const team = Math.round(paid * 0.08);

  const backlog = jobStats(now);
  const alerts: AnalyticsAlert[] = [];
  if (overdue) alerts.push({ key: 'overdue_reviews', severity: 'critical', title: 'Overdue reviews', detail: `${overdue} case${overdue === 1 ? '' : 's'} waiting longer than ${OVERDUE_HOURS} hours.`, count: overdue });
  if (backlog.failed_24h)
    alerts.push({ key: 'failed_jobs', severity: 'warning', title: 'Failed processing jobs', detail: `${backlog.failed_24h} scan-analysis job${backlog.failed_24h === 1 ? '' : 's'} failed in the last 24 hours.`, count: backlog.failed_24h });
  const waiting = backlog.queued + backlog.processing;
  if (waiting) alerts.push({ key: 'processing_backlog', severity: 'info', title: 'Processing backlog', detail: `${waiting} job${waiting === 1 ? '' : 's'} currently waiting or running.`, count: waiting });

  // buckets aligned like the server
  const order: number[] = [];
  const curB = new Map<number, number>();
  const prevB = new Map<number, number>();
  for (let k = 0; k < n; k++) {
    const key = bucketStart(start + k, interval);
    if (!curB.has(key)) {
      order.push(key);
      curB.set(key, 0);
      prevB.set(key, 0);
    }
    curB.set(key, curB.get(key)! + series[k]!);
    if (prevSeries) prevB.set(key, prevB.get(key)! + prevSeries[k]!);
  }

  const total = series.reduce((a, b) => a + b, 0);
  const prevTotal = prevSeries ? prevSeries.reduce((a, b) => a + b, 0) : null;
  const hours = (cs: DemoCase[]) => median(cs.map((c) => (c.resolved - c.created) / HOUR));

  return {
    data_source: 'demo',
    simulated_share: 1,
    generated_at: new Date(now).toISOString(),
    period: { start: isoDay(start), end: isoDay(end), days: n },
    comparison: compare ? { start: isoDay(pStart), end: isoDay(pEnd), days: n } : null,
    interval,
    filters: { source_type: params.sourceType ?? null, status: params.status ?? null, segment: f.segment },
    definitions: DEMO_DEFINITIONS,
    kpis: {
      total_scans: { value: total, previous: prevTotal, change_pct: pctChange(total, prevTotal), series },
      active_users: { value: active.size, previous: prevActive, change_pct: pctChange(active.size, prevActive), series: usersByDay.map((s) => s.size) },
      pending_reviews: { value: pending.length, in_review: inReview, overdue, overdue_after_hours: OVERDUE_HOURS, series: requestedSeries },
      failure_rate: {
        value: rate === null ? null : Math.round(rate * 10_000) / 10_000,
        previous: prevRate === null ? null : Math.round(prevRate * 10_000) / 10_000,
        change_pp: rate !== null && prevRate !== null ? Math.round((rate - prevRate) * 10_000) / 100 : null,
        failed: failedTotal,
        finished: finishedTotal,
        series: failed.map((x, k) => (finished[k] ? Math.round((x / finished[k]!) * 10_000) / 10_000 : null)),
      },
    },
    activity: order.map((k) => ({ start: isoDay(k), scans: curB.get(k)!, previous: prevSeries ? prevB.get(k)! : null })),
    by_type: TYPES.map((t) => ({ source_type: t, count: byType.get(t) ?? 0 })),
    by_status: (['queued', 'processing', 'completed', 'failed'] as const).map((s) => ({ status: s, count: byStatus.get(s) ?? 0 })),
    by_assessment: ASSESSMENTS.map((a) => ({ assessment: a, count: byAssessment.get(a) ?? 0 })),
    detection: { completed, categories: DETECTION.map((c) => ({ key: c.key, label: c.label, count: det.get(c.key) ?? 0 })) },
    review_queue: {
      pending: pending.length,
      in_review: inReview,
      resolved: resolved.length,
      requested: requestedSeries.reduce((a, b) => a + b, 0),
      previous_resolved: prevResolved ? prevResolved.length : null,
      median_resolution_hours: hours(resolved),
      previous_median_resolution_hours: prevResolved ? hours(prevResolved) : null,
      resolutions: RESOLUTIONS.map(([r]) => ({ resolution: r, count: resolutionCounts.get(r) ?? 0 })).filter((r) => r.count > 0),
    },
    users: {
      total: totalUsers,
      new: newUsers,
      previous_new: prevNew,
      active: active.size,
      by_role: { submitter: totalUsers - STAFF, reviewer: 30, admin: STAFF - 30 },
      by_segment: { free: totalUsers - STAFF - paid, paid, staff: STAFF },
      new_series: newSeries,
    },
    subscriptions: {
      active_paid: paid,
      canceling: Math.round(paid * 0.04),
      by_plan: [
        { plan_id: 'pro', name: 'Pro', count: paid - team },
        { plan_id: 'team', name: 'Team', count: team },
      ],
      new: cur.s,
      previous_new: prevSubs ? prevSubs.s : null,
      canceled: cur.c,
      previous_canceled: prevSubs ? prevSubs.c : null,
      new_series: cur.daily,
      billing_mode: 'demo',
    },
    alerts,
  };
}

// ── jobs, health, activity ────────────────────────────────────────────────
function jobStats(now: number) {
  const today = Math.floor(now / DAY);
  let queued = 0;
  let processing = 0;
  let failed24 = 0;
  let completed24 = 0;
  let oldest: number | null = null;
  let durSum = 0;
  let durN = 0;
  for (let day = today - 2; day <= today; day++) {
    const d = generateDay(day);
    for (let i = 0; i < d.n; i++) {
      const st = statusAt(d, i, now);
      if (!st) continue;
      const doneAt = d.at[i]! + d.wait[i]! + d.proc[i]!;
      if (st === 'queued') {
        queued++;
        oldest = oldest === null ? d.at[i]! : Math.min(oldest, d.at[i]!);
      } else if (st === 'processing') processing++;
      else if (doneAt >= now - 24 * HOUR) {
        if (st === 'failed') failed24++;
        else {
          completed24++;
          durSum += d.proc[i]!;
          durN++;
        }
      }
    }
  }
  return {
    queued,
    processing,
    stale: 0,
    failed_24h: failed24,
    completed_24h: completed24,
    oldest_queued_seconds: oldest === null ? null : Math.round((now - oldest) / 100) / 10,
    avg_duration_ms_24h: durN ? Math.round((durSum / durN) * 10) / 10 : null,
  };
}

export function demoSystemHealth(now: number): SystemHealthOut {
  return {
    data_source: 'demo',
    status: 'operational',
    checked_at: new Date(now).toISOString(),
    components: [
      { key: 'database', name: 'Database', status: 'ok', detail: 'Demonstration value.', latency_ms: 3.2 },
      { key: 'queue', name: 'Job queue (Redis)', status: 'ok', detail: 'Demonstration value.', latency_ms: 1.1 },
      { key: 'storage', name: 'Media storage', status: 'ok', detail: 'Demonstration value.', latency_ms: null },
      { key: 'analysis', name: 'Analysis engine', status: 'ok', detail: 'Demo engine: results are simulated.', latency_ms: null },
    ],
    uptime: { percent: 99.9, window_days: 30, note: 'Demonstration figure. No monitoring is connected in demo mode.' },
    jobs: jobStats(now),
  };
}

const hex = (n: number, len: number) => (n >>> 0).toString(16).padStart(8, '0').slice(-len);
const jobId = (day: number, i: number) => {
  const r = rngFor(day * 10_000 + i, 3);
  const a = () => Math.floor(r() * 2 ** 32);
  return `${hex(a(), 8)}-${hex(a(), 4)}-4${hex(a(), 3)}-8${hex(a(), 3)}-${hex(a(), 4)}${hex(a(), 8)}`;
};

export function demoJobs(params: JobsParams, now: number): JobPage {
  const today = Math.floor(now / DAY);
  const items: JobOut[] = [];
  for (let day = today; day >= today - 2; day--) {
    const d = generateDay(day);
    for (let i = d.n - 1; i >= 0; i--) {
      const st = statusAt(d, i, now);
      if (!st || st === 'completed') continue;
      if (st === 'failed' && d.at[i]! + d.wait[i]! + d.proc[i]! < now - 24 * HOUR) continue;
      if (params.status && params.status !== st) continue;
      items.push({
        id: jobId(day, i),
        source_type: TYPES[d.type[i]!]!,
        status: st,
        attempts: st === 'failed' ? 3 : st === 'processing' ? 1 : 0,
        created_at: new Date(d.at[i]!).toISOString(),
        started_at: st === 'queued' ? null : new Date(d.at[i]! + d.wait[i]!).toISOString(),
        error_code: st === 'failed' ? (i % 3 === 0 ? 'fetch_timeout' : i % 3 === 1 ? 'unsupported_media' : 'detector_error') : null,
        age_seconds: Math.round((now - d.at[i]!) / 100) / 10,
      });
    }
  }
  const offset = params.offset ?? 0;
  const limit = params.limit ?? 50;
  return { items: items.slice(offset, offset + limit), total: items.length };
}

export function demoActivity(params: ActivityParams, now: number): ActivityPage {
  const today = Math.floor(now / DAY);
  const items: ActivityItem[] = [];
  const all = casesUntil(now, null, 110);
  const want = (k: ActivityKind) => !params.kind || params.kind === k;
  for (let day = today; day > today - 90; day--) {
    const d = generateDay(day);
    const iso = isoDay(day);
    const lastAt = Math.min(now, (day + 1) * DAY - 1);
    if (want('scans')) {
      let done = 0;
      let failed = 0;
      for (let i = 0; i < d.n; i++) {
        const st = statusAt(d, i, now);
        if (st === 'completed') done++;
        if (st === 'failed') failed++;
      }
      if (done)
        items.push({ id: `rollup-scans-${iso}`, kind: 'scans', title: `${done.toLocaleString('en-US')} scans completed`, context: failed ? `${failed} failed` : 'No failures', at: new Date(lastAt).toISOString(), entity_type: 'day', entity_id: iso });
    }
    if (want('reviews')) {
      const res = all.filter((c) => c.resolved <= now && Math.floor(c.resolved / DAY) === day).length;
      if (res)
        items.push({ id: `rollup-cases-${iso}`, kind: 'reviews', title: `${res} case${res === 1 ? '' : 's'} moved to Resolved`, context: 'Fact-Check Queue', at: new Date(lastAt - 60_000).toISOString(), entity_type: 'day', entity_id: iso });
    }
    if (want('subscriptions')) {
      d.subscribed.forEach((s, k) => {
        if (s.at <= now)
          items.push({
            id: `sub-${iso}-${k}`,
            kind: 'subscriptions',
            title: `New ${s.plan === 'team' ? 'Team' : 'Pro'} subscription activated`,
            context: `Billed ${s.interval === 'year' ? 'yearly' : 'monthly'} · demo billing`,
            at: new Date(s.at).toISOString(),
            entity_type: null,
            entity_id: null,
          });
      });
    }
    if (want('accounts') && d.signups) {
      const n = day === today ? Math.round(d.signups * ((now % DAY) / DAY)) : d.signups;
      if (n) items.push({ id: `rollup-signups-${iso}`, kind: 'accounts', title: `${n} new account${n === 1 ? '' : 's'} registered`, context: null, at: new Date(lastAt - 120_000).toISOString(), entity_type: 'day', entity_id: iso });
    }
  }
  const desc = params.order !== 'asc';
  items.sort((a, b) => (desc ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)));
  const offset = params.offset ?? 0;
  const limit = params.limit ?? 20;
  return { items: items.slice(offset, offset + limit), total: items.length };
}
