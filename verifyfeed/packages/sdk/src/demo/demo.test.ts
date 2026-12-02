import { demoScenarios } from '@verifyfeed/contracts';
import { describe, expect, it } from 'vitest';
import { VerifyFeedError } from '../errors';
import { DEMO_USERS, DemoClient } from './client';
import { fnv1a32, normalize, selectScenario } from './scenarios';
import { MemoryStore } from './store';

describe('scenario selection', () => {
  it('matches the shared test vectors used by the Python engine', () => {
    for (const vec of demoScenarios.testVectors) {
      expect(selectScenario(vec.input).id).toBe(vec.expected);
      if (vec.fnv1a32) expect(fnv1a32(normalize(vec.input)).toString(16).padStart(8, '0')).toBe(vec.fnv1a32);
    }
  });
});

function makeClient(userIdx = 0) {
  let now = 1_700_000_000_000;
  let n = 0;
  let userId = DEMO_USERS[userIdx]!.id;
  const client = new DemoClient({
    store: new MemoryStore(),
    now: () => now,
    uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    getUserId: () => userId,
  });
  return {
    client,
    advance: (ms: number) => (now += ms),
    as: (idx: number) => (userId = DEMO_USERS[idx]!.id),
  };
}

describe('DemoClient', () => {
  it('rewrites saved links to the old SVG demo art to the real photos', async () => {
    const store = new MemoryStore();
    const seeded = new DemoClient({ store, now: () => 1_700_000_000_000 });
    await seeded.listScans({ scope: 'all' }).catch(() => undefined);
    const state = (await store.get<{ scans: { media_url: string | null; media_mime: string | null }[] }>('verifyfeed.demo.v1'))!;
    for (const s of state.scans) if (s.media_url) Object.assign(s, { media_url: s.media_url.replace(/\.jpg$/, '.svg'), media_mime: 'image/svg+xml' });
    await store.set('verifyfeed.demo.v1', state);
    const reloaded = new DemoClient({ store, now: () => 1_700_000_000_000, getUserId: () => DEMO_USERS.find((u) => u.role === 'reviewer')!.id });
    const page = await reloaded.listScans({ scope: 'all' });
    const images = await Promise.all(page.items.filter((s) => s.source_type === 'image').map((s) => reloaded.getScan(s.id)));
    expect(images.length).toBeGreaterThan(0);
    for (const d of images) {
      expect(d.media_url).toMatch(/vf-demo-\w+\.jpg$/);
      expect(d.media_mime).toBe('image/jpeg');
    }
  });

  it('progresses queued → processing → completed with simulated evidence', async () => {
    const { client, advance } = makeClient();
    const created = await client.createScan({ source_type: 'image', source_url: 'https://x.test/vf-demo-portrait.svg' });
    expect(created.status).toBe('queued');
    expect(created.mode).toBe('demo');
    advance(1000);
    expect((await client.getScan(created.id)).status).toBe('processing');
    advance(2000);
    const done = await client.getScan(created.id);
    expect(done.status).toBe('completed');
    expect(done.assessment).toBe('signals_detected');
    expect(done.simulated).toBe(true);
    expect(done.evidence.length).toBeGreaterThan(0);
    expect(done.evidence.every((e) => e.simulated)).toBe(true);
  });

  it('seeds history and a review queue', async () => {
    const { client } = makeClient();
    const cases = await client.listCases();
    expect(cases.total).toBe(4);
    expect(cases.items[0]!.priority).toBe('high');
    expect(cases.counts).toEqual({ open: 2, in_review: 1, resolved: 1 });
  });

  it('runs the full fact-check workflow with audit events', async () => {
    const { client, advance } = makeClient();
    const scan = await client.createScan({ source_type: 'text', text: 'demo-quote: someone said something' });
    await expect(client.requestFactCheck(scan.id, {})).rejects.toMatchObject({ code: 'scan_not_completed' });
    advance(5000);
    const kase = await client.requestFactCheck(scan.id, { note: 'check it', priority: 'high' });
    expect(kase.priority).toBe('high');
    expect((await client.requestFactCheck(scan.id, {})).id).toBe(kase.id);
    await client.assignCase(kase.id, DEMO_USERS[0]!.id);
    await expect(client.resolveCase(kase.id, { resolution: 'false', note: 'short' })).rejects.toBeInstanceOf(VerifyFeedError);
    const resolved = await client.resolveCase(kase.id, { resolution: 'unverifiable', note: 'No primary source exists for this quote.' });
    expect(resolved.case.status).toBe('resolved');
    expect((await client.getScan(scan.id)).case?.resolution).toBe('unverifiable');
    const reopened = await client.reopenCase(kase.id, 'new info');
    expect(reopened.case.resolution).toBeNull();
    expect(reopened.events.map((e) => e.action)).toEqual(['scan.created', 'case.opened', 'case.assigned', 'case.resolved', 'case.reopened']);
  });

  it('mirrors server permission rules for submitters', async () => {
    const { client } = makeClient(1);
    await expect(client.listCases()).rejects.toMatchObject({ status: 403 });
    await expect(client.listScans({ scope: 'all' })).rejects.toMatchObject({ status: 403 });
    const mine = await client.listScans();
    expect(mine.items.every((s) => s.owner.id === DEMO_USERS[1]!.id)).toBe(true);
    await expect(client.getScan('5eed0000-0000-4000-8000-000000000005')).rejects.toMatchObject({ status: 404 });
  });

  it('is idempotent on client_ref and validates uploads', async () => {
    const { client } = makeClient();
    const a = await client.createScan({ source_type: 'text', text: 'x', client_ref: 'r1' });
    const b = await client.createScan({ source_type: 'text', text: 'x', client_ref: 'r1' });
    expect(a.id).toBe(b.id);
    await expect(client.uploadScan({ file: new Blob(['x'], { type: 'application/pdf' }), filename: 'a.pdf' })).rejects.toMatchObject({ status: 415 });
    const img = await client.uploadScan({ file: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }), filename: 'C:\\fakepath\\vf-demo-harbor.png' });
    expect(img.original_filename).toBe('vf-demo-harbor.png');
    expect(img.media_url).toMatch(/^data:image\/png;base64,/);
  });
});

describe('demo billing mirrors the API plan rules', () => {
  it('holds submitters to the free allowance, upgrades instantly, and gates reports and export', async () => {
    const { client, as } = makeClient(1); // submitter
    const sub = await client.subscription();
    expect(sub.plan.id).toBe('free');
    expect(sub.billing_mode).toBe('demo');
    const allowance = sub.usage.remaining;
    for (let i = 0; i < allowance; i++) await client.createScan({ source_type: 'text', text: `claim ${i}` });
    const err = await client.createScan({ source_type: 'text', text: 'one too many' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(VerifyFeedError);
    expect((err as VerifyFeedError).code).toBe('quota_exceeded');
    expect((await client.me()).quota.remaining).toBe(0);

    const scan = (await client.listScans()).items[0]!;
    expect((await client.getScan(scan.id)).report_level).toBe('summary');
    await expect(client.exportScan(scan.id)).rejects.toMatchObject({ code: 'plan_required' });

    await expect(client.checkout('team', 'month')).rejects.toMatchObject({ code: 'contact_sales' });
    const pro = await client.checkout('pro', 'year');
    expect(pro).toMatchObject({ status: 'active', interval: 'year', plan: { id: 'pro' } });
    expect((await client.getScan(scan.id)).report_level).toBe('full');
    expect((await client.exportScan(scan.id)).id).toBe(scan.id);
    await client.createScan({ source_type: 'text', text: 'allowed again' });

    expect((await client.cancelSubscription()).status).toBe('canceling');
    expect((await client.resumeSubscription()).status).toBe('active');

    as(0); // reviewers are staff: exempt from allowances, always full reports
    expect((await client.subscription()).usage.enforced).toBe(false);
  });

  it('ends a canceled plan at the period end and filters history by type and text', async () => {
    const { client, advance } = makeClient(1);
    await client.checkout('pro', 'month');
    await client.cancelSubscription();
    advance(32 * 86_400_000);
    expect((await client.subscription()).plan.id).toBe('free');

    await client.createScan({ source_type: 'text', text: 'The bridge collapsed' });
    expect((await client.listScans({ q: 'BRIDGE' })).total).toBe(1);
    expect((await client.listScans({ sourceType: 'audio' })).items.every((s) => s.source_type === 'audio')).toBe(true);
  });
});
