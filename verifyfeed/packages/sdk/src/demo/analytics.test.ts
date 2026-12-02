import { describe, expect, it } from 'vitest';
import { VerifyFeedError } from '../errors';
import { demoActivity, demoAnalytics, demoJobs, demoSystemHealth } from './analytics';
import { DEMO_USERS, DemoClient } from './client';
import { MemoryStore } from './store';

const NOW = Date.parse('2026-12-02T10:38:00Z');
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('demo analytics dataset', () => {
  it('is deterministic for the same moment', () => {
    expect(demoAnalytics({}, NOW)).toEqual(demoAnalytics({}, NOW));
  });

  it('reconciles across KPI cards, charts and tables', () => {
    const a = demoAnalytics({}, NOW);
    const total = a.kpis.total_scans.value;
    expect(total).toBeGreaterThan(5000);
    expect(sum(a.kpis.total_scans.series)).toBe(total);
    expect(sum(a.activity.map((p) => p.scans))).toBe(total);
    expect(sum(a.by_type.map((t) => t.count))).toBe(total);
    expect(sum(a.by_status.map((s) => s.count))).toBe(total);
    expect(a.by_status.find((s) => s.status === 'completed')!.count).toBe(a.detection.completed);
    expect(sum(a.by_assessment.map((s) => s.count))).toBe(a.detection.completed);
    expect(a.kpis.failure_rate.value).toBeCloseTo(a.kpis.failure_rate.failed / a.kpis.failure_rate.finished, 4);
    expect(a.kpis.pending_reviews.value).toBe(a.review_queue.pending);
    expect(a.users.active).toBe(a.kpis.active_users.value);
    expect(sum(a.subscriptions.by_plan.map((p) => p.count))).toBe(a.subscriptions.active_paid);
    expect(a.users.by_segment.paid).toBe(a.subscriptions.active_paid);
    // Categories overlap: they are shares of completed scans, not a partition.
    expect(sum(a.detection.categories.map((c) => c.count))).toBeGreaterThan(0);
    expect(a.data_source).toBe('demo');
    expect(a.definitions.demo).toMatch(/synthetic/i);
  });

  it('applies filters to every relevant panel', () => {
    const all = demoAnalytics({}, NOW);
    const images = demoAnalytics({ sourceType: 'image' }, NOW);
    expect(images.kpis.total_scans.value).toBe(all.by_type.find((t) => t.source_type === 'image')!.count);
    expect(images.by_type.filter((t) => t.count > 0).map((t) => t.source_type)).toEqual(['image']);
    expect(images.detection.categories.find((c) => c.key === 'claims_review')!.count).toBe(0);
    const failed = demoAnalytics({ status: 'failed' }, NOW);
    expect(failed.kpis.total_scans.value).toBe(all.kpis.failure_rate.failed);
    const segs = (['free', 'paid', 'staff'] as const).map((segment) => demoAnalytics({ segment }, NOW).kpis.total_scans.value);
    expect(sum(segs)).toBe(all.kpis.total_scans.value);
  });

  it('compares with the previous equivalent period and buckets by week', () => {
    const a = demoAnalytics({ start: '2026-11-03', end: '2026-12-02', interval: 'week' }, NOW);
    expect(a.comparison).toEqual({ start: '2026-10-04', end: '2026-11-02', days: 30 });
    expect(sum(a.activity.map((p) => p.previous ?? 0))).toBe(a.kpis.total_scans.previous);
    expect(a.activity.slice(1).every((p) => new Date(`${p.start}T00:00:00Z`).getUTCDay() === 1)).toBe(true);
    const none = demoAnalytics({ compare: 'none' }, NOW);
    expect(none.comparison).toBeNull();
    expect(none.kpis.total_scans.change_pct).toBeNull();
  });

  it('validates ranges like the server', () => {
    expect(() => demoAnalytics({ start: '2026-12-02', end: '2026-12-01' }, NOW)).toThrow(VerifyFeedError);
    expect(() => demoAnalytics({ end: '2026-12-03' }, NOW)).toThrow(/future/);
    expect(() => demoAnalytics({ start: '2025-01-01', end: '2026-12-02' }, NOW)).toThrow(/366/);
  });

  it('activity, jobs and health are consistent with the overview', () => {
    const page = demoActivity({ limit: 10 }, NOW);
    expect(page.items[0]!.at >= page.items[1]!.at).toBe(true);
    expect(demoActivity({ kind: 'subscriptions' }, NOW).items.every((i) => i.kind === 'subscriptions')).toBe(true);
    const health = demoSystemHealth(NOW);
    const a = demoAnalytics({}, NOW);
    const backlog = a.alerts.find((x) => x.key === 'processing_backlog');
    expect(backlog?.count ?? 0).toBe(health.jobs.queued + health.jobs.processing);
    expect(demoJobs({ status: 'queued' }, NOW).total).toBe(health.jobs.queued);
    expect(health.uptime.note).toMatch(/demonstration/i);
  });

  it('is admin-only in the demo client too', async () => {
    let user = DEMO_USERS.find((u) => u.role === 'reviewer')!.id;
    const client = new DemoClient({ store: new MemoryStore(), now: () => NOW, getUserId: () => user });
    await expect(client.adminAnalytics()).rejects.toMatchObject({ status: 403 });
    user = DEMO_USERS.find((u) => u.role === 'admin')!.id;
    await expect(client.adminAnalytics()).resolves.toMatchObject({ data_source: 'demo' });
  });
});
