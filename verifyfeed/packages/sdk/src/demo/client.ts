import type {
  AuditEventOut,
  BillingInterval,
  CaseDetail,
  CaseOut,
  CasePriority,
  CaseStatus,
  MeOut,
  MetaOut,
  Resolution,
  Role,
  ScanCreate,
  ScanDetail,
  ScanSummary,
  SourceType,
  SubscriptionOut,
  TokenResponse,
  UserOut,
  UserRef,
} from '@verifyfeed/contracts';
import { demoScenarios, planCatalog, planFile } from '@verifyfeed/contracts';
import type { ActivityParams, AnalyticsParams, JobsParams, ListCasesParams, ListScansParams, UploadParams, VerifyFeedClient } from '../client';
import { VerifyFeedError } from '../errors';
import { demoActivity, demoAnalytics, demoJobs, demoSystemHealth } from './analytics';
import { selectionKey, selectScenario } from './scenarios';
import type { KeyValueStore } from './store';

/**
 * Offline demo engine. All results are SIMULATED (simulated=true, mode='demo')
 * and every UI must label them. Roles here are a demo convenience with no
 * security meaning; the real API enforces authorization server-side.
 */

export const DEMO_USERS: readonly UserOut[] = [
  { id: 'd0000000-0000-4000-8000-000000000001', email: 'reviewer@demo.verifyfeed.test', display_name: 'Riley Reviewer', role: 'reviewer' },
  { id: 'd0000000-0000-4000-8000-000000000002', email: 'submitter@demo.verifyfeed.test', display_name: 'Sam Submitter', role: 'submitter' },
  { id: 'd0000000-0000-4000-8000-000000000003', email: 'admin@demo.verifyfeed.test', display_name: 'Avery Admin', role: 'admin' },
];

const QUEUED_MS = 600;
const PROCESSING_MS = 2400;
const RETENTION_DAYS = 30;
const MAX_INLINE_MEDIA = 1_500_000;
const STATE_KEY = 'verifyfeed.demo.v1';

interface StoredScan {
  id: string;
  owner_id: string;
  source_type: SourceType;
  source_url: string | null;
  page_url: string | null;
  page_title: string | null;
  text: string | null;
  original_filename: string | null;
  media_url: string | null;
  media_mime: string | null;
  client_ref: string | null;
  scenario_id: string;
  created_ms: number;
}

interface StoredCase {
  id: string;
  scan_id: string;
  status: CaseStatus;
  priority: CasePriority;
  requester_id: string;
  requester_note: string | null;
  assignee_id: string | null;
  resolution: Resolution | null;
  resolution_note: string | null;
  resolved_by_id: string | null;
  created_ms: number;
  updated_ms: number;
  resolved_ms: number | null;
}

interface StoredEvent {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  data: Record<string, unknown>;
  created_ms: number;
}

interface StoredSubscription {
  plan_id: string;
  interval: BillingInterval;
  period_start_ms: number;
  period_end_ms: number;
  cancel_at_period_end: boolean;
}

interface DemoState {
  version: 1;
  seeded_ms: number;
  scans: StoredScan[];
  cases: StoredCase[];
  events: StoredEvent[];
  /** Demonstration billing, keyed by user id. Absent = default (free) plan. */
  subscriptions?: Record<string, StoredSubscription>;
}

interface Effective {
  plan: (typeof planFile.plans)[number];
  sub: StoredSubscription | null;
  start: number;
  end: number;
}

function addMonths(ms: number, months: number): number {
  const d = new Date(ms);
  const total = d.getUTCMonth() + months;
  const year = d.getUTCFullYear() + Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const day = Math.min(d.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
  return Date.UTC(year, month, day, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds());
}

const monthStart = (ms: number) => {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
};
const planById = (id: string) => planFile.plans.find((p) => p.id === id);
const isStaff = (u: UserOut) => u.role === 'reviewer' || u.role === 'admin';

export interface DemoClientOptions {
  store: KeyValueStore;
  /** Where the demo photos (vf-demo-*.jpg) are served from. */
  mediaBaseUrl?: string;
  /** Which demo identity is acting. Not a security boundary. */
  getUserId?: () => string | Promise<string>;
  now?: () => number;
  uuid?: () => string;
  /** Skip the seeded history (tests). */
  seed?: boolean;
}

const iso = (ms: number) => new Date(ms).toISOString();
const ref = (u: UserOut): UserRef => ({ id: u.id, display_name: u.display_name });

function userById(id: string): UserOut {
  const user = DEMO_USERS.find((u) => u.id === id);
  if (!user) throw new VerifyFeedError(401, 'unauthenticated', 'Unknown demo user.');
  return user;
}

function scenarioById(id: string) {
  const s = demoScenarios.scenarios.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown demo scenario ${id}`);
  return s;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function sourceTypeForMime(mime: string): SourceType | null {
  if (/^image\/(jpeg|png|webp|gif|svg\+xml)$/.test(mime)) return 'image';
  if (/^video\/(mp4|quicktime|webm)$/.test(mime)) return 'video';
  if (/^audio\/(wav|x-wav|mpeg|ogg|flac|mp4|x-m4a)$/.test(mime)) return 'audio';
  return null;
}

export class DemoClient implements VerifyFeedClient {
  readonly kind = 'demo' as const;
  private readonly now: () => number;
  private readonly uuid: () => string;
  private readonly mediaBase: string;
  private lock: Promise<unknown> = Promise.resolve();

  constructor(private readonly opts: DemoClientOptions) {
    this.now = opts.now ?? Date.now;
    this.uuid = opts.uuid ?? (() => crypto.randomUUID());
    this.mediaBase = (opts.mediaBaseUrl ?? '/demo-media/').replace(/\/?$/, '/');
  }

  // ── state ──────────────────────────────────────────────────────────────
  private async load(): Promise<DemoState> {
    const existing = await this.opts.store.get<DemoState>(STATE_KEY);
    if (existing?.version === 1) return upgradeDemoMedia(existing);
    const state = this.opts.seed === false ? this.empty() : this.seedState();
    await this.opts.store.set(STATE_KEY, state);
    return state;
  }

  /** Serialize read-modify-write cycles within this JS context. */
  private mutate<T>(fn: (state: DemoState) => T | Promise<T>): Promise<T> {
    const run = this.lock.then(async () => {
      const state = await this.load();
      const result = await fn(state);
      await this.opts.store.set(STATE_KEY, state);
      return result;
    });
    this.lock = run.catch(() => undefined);
    return run;
  }

  private async currentUser(): Promise<UserOut> {
    const id = (await this.opts.getUserId?.()) ?? DEMO_USERS[0]!.id;
    return userById(id);
  }

  private empty(): DemoState {
    return { version: 1, seeded_ms: this.now(), scans: [], cases: [], events: [] };
  }

  async reset(): Promise<void> {
    await this.mutate((state) => {
      Object.assign(state, this.opts.seed === false ? this.empty() : this.seedState());
    });
  }

  private seedState(): DemoState {
    const t = this.now();
    const [reviewer, submitter] = [DEMO_USERS[0]!, DEMO_USERS[1]!];
    const h = 3_600_000;
    const scan = (n: number, scenario: string, type: SourceType, ageH: number, extra: Partial<StoredScan> = {}): StoredScan => ({
      id: `5eed0000-0000-4000-8000-00000000000${n}`,
      owner_id: submitter.id,
      source_type: type,
      source_url: type === 'text' ? null : `https://demo.verifyfeed.test/media/vf-${scenario}.jpg`,
      page_url: `https://social.demo.verifyfeed.test/post/${1200 + n}`,
      page_title: 'Demo social feed',
      text: null,
      original_filename: null,
      media_url: null,
      media_mime: null,
      client_ref: null,
      scenario_id: scenario,
      created_ms: t - ageH * h,
      ...extra,
    });
    const scans: StoredScan[] = [
      scan(1, 'synthetic-portrait', 'image', 2, { media_url: `${this.mediaBase}vf-demo-portrait.jpg`, media_mime: 'image/jpeg' }),
      scan(2, 'edited-crowd-photo', 'image', 5, { media_url: `${this.mediaBase}vf-demo-crowd.jpg`, media_mime: 'image/jpeg' }),
      scan(3, 'misattributed-quote', 'text', 9, { text: '“Facts are optional when the headline is good enough.” — attributed to a famous senator (demo-quote)' }),
      scan(4, 'recycled-disaster-image', 'image', 26, { media_url: `${this.mediaBase}vf-demo-flood.jpg`, media_mime: 'image/jpeg', text: 'Happening right now downtown!' }),
      scan(5, 'authentic-news-photo', 'image', 50, { media_url: `${this.mediaBase}vf-demo-harbor.jpg`, media_mime: 'image/jpeg', owner_id: reviewer.id }),
      scan(6, 'cloned-voice-clip', 'audio', 72, { original_filename: 'vf-demo-voice.wav', source_url: null, media_mime: 'audio/wav' }),
    ];
    const kase = (n: number, scanN: number, ageH: number, extra: Partial<StoredCase> = {}): StoredCase => ({
      id: `ca5e0000-0000-4000-8000-00000000000${n}`,
      scan_id: scans[scanN - 1]!.id,
      status: 'open',
      priority: 'normal',
      requester_id: submitter.id,
      requester_note: null,
      assignee_id: null,
      resolution: null,
      resolution_note: null,
      resolved_by_id: null,
      created_ms: t - ageH * h,
      updated_ms: t - ageH * h,
      resolved_ms: null,
      ...extra,
    });
    const cases: StoredCase[] = [
      kase(1, 1, 1.5, { priority: 'high', requester_note: 'This account claims it is an unedited photo of a journalist.' }),
      kase(2, 3, 8, { requester_note: 'Seen widely shared; is the quote real?' }),
      kase(3, 2, 4, { status: 'in_review', assignee_id: reviewer.id, updated_ms: t - 3 * h }),
      kase(4, 4, 24, {
        status: 'resolved',
        assignee_id: reviewer.id,
        resolution: 'missing_context',
        resolution_note: 'Demo resolution: this image circulated during a 2019 flood; it is not from today’s event.',
        resolved_by_id: reviewer.id,
        updated_ms: t - 20 * h,
        resolved_ms: t - 20 * h,
      }),
    ];
    const events: StoredEvent[] = [];
    for (const s of scans) events.push(this.event(s.owner_id, 'scan.created', 'scan', s.id, { source_type: s.source_type, mode: 'demo' }, s.created_ms));
    for (const c of cases) {
      events.push(this.event(c.requester_id, 'case.opened', 'case', c.id, { scan_id: c.scan_id, priority: c.priority }, c.created_ms));
      if (c.assignee_id) events.push(this.event(reviewer.id, 'case.assigned', 'case', c.id, { assignee: c.assignee_id }, c.created_ms + h / 2));
      if (c.resolved_ms) events.push(this.event(reviewer.id, 'case.resolved', 'case', c.id, { resolution: c.resolution, note: c.resolution_note }, c.resolved_ms));
    }
    return { version: 1, seeded_ms: t, scans, cases, events };
  }

  private event(actor: string | null, action: string, entityType: string, entityId: string, data: Record<string, unknown>, at?: number): StoredEvent {
    return { id: this.uuid(), actor_id: actor, action, entity_type: entityType, entity_id: entityId, data, created_ms: at ?? this.now() };
  }

  // ── materialize ────────────────────────────────────────────────────────
  private summary(state: DemoState, s: StoredScan): ScanSummary {
    const elapsed = this.now() - s.created_ms;
    const status = elapsed < QUEUED_MS ? 'queued' : elapsed < PROCESSING_MS ? 'processing' : 'completed';
    const done = status === 'completed';
    const scenario = scenarioById(s.scenario_id);
    const kase = state.cases.find((c) => c.scan_id === s.id);
    const text = s.text ? s.text.replace(/\s+/g, ' ').trim() : null;
    return {
      id: s.id,
      status,
      mode: 'demo',
      source_type: s.source_type,
      source_url: s.source_url,
      page_url: s.page_url,
      page_title: s.page_title,
      text_excerpt: text && text.length > 280 ? `${text.slice(0, 279)}…` : text,
      original_filename: s.original_filename,
      assessment: done ? scenario.assessment : null,
      score: done ? scenario.score : null,
      summary: done ? scenario.summary : null,
      simulated: true,
      suggest_fact_check: done && scenario.suggestFactCheck,
      error_code: null,
      error_message: null,
      case_id: kase?.id ?? null,
      case_status: kase?.status ?? null,
      owner: ref(userById(s.owner_id)),
      created_at: iso(s.created_ms),
      updated_at: iso(done ? s.created_ms + PROCESSING_MS : s.created_ms),
      completed_at: done ? iso(s.created_ms + PROCESSING_MS) : null,
      thumbnail_url: s.source_type === 'image' && s.media_url ? s.media_url : null,
    };
  }

  private detail(state: DemoState, s: StoredScan, full = true): ScanDetail {
    const base = this.summary(state, s);
    const done = base.status === 'completed';
    const scenario = scenarioById(s.scenario_id);
    const kase = state.cases.find((c) => c.scan_id === s.id);
    return {
      ...base,
      text: s.text,
      uncertainty: done ? scenario.uncertainty : null,
      media_url: s.media_url,
      media_mime: s.media_mime,
      media_sha256: null,
      attempts: base.status === 'queued' ? 0 : 1,
      expires_at: iso(s.created_ms + RETENTION_DAYS * 86_400_000),
      evidence: done
        ? scenario.evidence.map((ev, i) => ({
            id: `${s.id.slice(0, 24)}${String(i).padStart(12, '0')}`,
            detector_id: 'demo.scenario',
            kind: ev.kind,
            label: ev.label,
            detail: ev.detail,
            score: ev.score,
            simulated: true,
            contributes: ev.score !== null,
            data: { scenario_id: scenario.id },
            artifact_url: null,
          }))
        : [],
      report_level: full ? 'full' : 'summary',
      detectors: done && full
        ? [
            {
              detector_id: 'demo.scenario',
              status: 'completed',
              name: 'Demo scenario engine',
              version: `scenarios-v${demoScenarios.version}`,
              model_id: null,
              model_revision: null,
              method: 'Deterministic lookup into seeded scenarios. No analysis is performed.',
              limitations: 'Simulated output for demonstrations only. Not evidence of anything.',
              evaluation: null,
              message: null,
              duration_ms: 0,
              simulated: true,
            },
          ]
        : [],
      case: kase
        ? { id: kase.id, status: kase.status, priority: kase.priority, resolution: kase.resolution, resolution_note: kase.resolution_note, resolved_at: kase.resolved_ms ? iso(kase.resolved_ms) : null }
        : null,
    };
  }

  private caseOut(state: DemoState, c: StoredCase): CaseOut {
    const scan = state.scans.find((s) => s.id === c.scan_id);
    if (!scan) throw new VerifyFeedError(404, 'not_found', 'Case not found.');
    return {
      id: c.id,
      scan_id: c.scan_id,
      status: c.status,
      priority: c.priority,
      requester: ref(userById(c.requester_id)),
      requester_note: c.requester_note,
      assignee: c.assignee_id ? ref(userById(c.assignee_id)) : null,
      resolution: c.resolution,
      resolution_note: c.resolution_note,
      resolved_by: c.resolved_by_id ? ref(userById(c.resolved_by_id)) : null,
      created_at: iso(c.created_ms),
      updated_at: iso(c.updated_ms),
      resolved_at: c.resolved_ms ? iso(c.resolved_ms) : null,
      scan: this.summary(state, scan),
    };
  }

  private caseDetail(state: DemoState, c: StoredCase): CaseDetail {
    const scan = state.scans.find((s) => s.id === c.scan_id)!;
    const events = state.events
      .filter((e) => (e.entity_type === 'case' && e.entity_id === c.id) || (e.entity_type === 'scan' && e.entity_id === c.scan_id))
      .sort((a, b) => a.created_ms - b.created_ms)
      .map((e) => this.eventOut(e));
    return { case: this.caseOut(state, c), scan: this.detail(state, scan), events };
  }

  private eventOut(e: StoredEvent): AuditEventOut {
    const actor = e.actor_id ? DEMO_USERS.find((u) => u.id === e.actor_id) : undefined;
    return { id: e.id, actor: actor ? ref(actor) : null, action: e.action, entity_type: e.entity_type, entity_id: e.entity_id, data: e.data, created_at: iso(e.created_ms) };
  }

  private effective(state: DemoState, user: UserOut): Effective {
    const now = this.now();
    let sub = state.subscriptions?.[user.id] ?? null;
    if (sub && now >= sub.period_end_ms) {
      if (sub.cancel_at_period_end || !planById(sub.plan_id)) {
        delete state.subscriptions![user.id];
        sub = null;
      } else {
        const months = sub.interval === 'year' ? 12 : 1;
        while (sub.period_end_ms <= now) {
          sub.period_start_ms = sub.period_end_ms;
          sub.period_end_ms = addMonths(sub.period_start_ms, months);
        }
      }
    }
    if (sub) return { plan: planById(sub.plan_id)!, sub, start: sub.period_start_ms, end: sub.period_end_ms };
    const start = monthStart(now);
    return { plan: planById(planFile.defaultPlan)!, sub: null, start, end: addMonths(start, 1) };
  }

  private used(state: DemoState, user: UserOut, since: number): number {
    return state.scans.filter((s) => s.owner_id === user.id && s.created_ms >= since).length;
  }

  private fullReport(state: DemoState, user: UserOut): boolean {
    return isStaff(user) || this.effective(state, user).plan.entitlements.detailedReport;
  }

  /** Mirrors the API: submitters are held to their plan's monthly allowance. */
  private enforceQuota(state: DemoState, user: UserOut) {
    if (isStaff(user)) return;
    const eff = this.effective(state, user);
    const limit = eff.plan.entitlements.scansPerMonth;
    if (this.used(state, user, eff.start) >= limit) {
      throw new VerifyFeedError(429, 'quota_exceeded', `You have used all ${limit} scans in your plan for this period. Upgrade your plan or wait until it renews.`);
    }
  }

  private subscriptionOut(state: DemoState, user: UserOut): SubscriptionOut {
    const eff = this.effective(state, user);
    const plan = planCatalog().plans.find((p) => p.id === eff.plan.id)!;
    const limit = eff.plan.entitlements.scansPerMonth;
    const used = this.used(state, user, eff.start);
    return {
      plan,
      status: !eff.sub ? 'free' : eff.sub.cancel_at_period_end ? 'canceling' : 'active',
      interval: eff.sub?.interval ?? null,
      current_period_start: iso(eff.start),
      current_period_end: iso(eff.end),
      cancel_at_period_end: Boolean(eff.sub?.cancel_at_period_end),
      usage: { used, limit, remaining: Math.max(0, limit - used), enforced: !isStaff(user), period_start: iso(eff.start), period_end: iso(eff.end) },
      billing_mode: 'demo',
    };
  }

  private async requireAdmin() {
    const user = await this.currentUser();
    if (user.role !== 'admin') throw new VerifyFeedError(403, 'forbidden', 'Your account does not have permission for this action.');
  }

  // Admin analytics: a synthetic, deterministic platform dataset (see ./analytics.ts).
  async adminAnalytics(params: AnalyticsParams = {}) {
    await this.requireAdmin();
    return demoAnalytics(params, this.now());
  }
  async adminActivity(params: ActivityParams = {}) {
    await this.requireAdmin();
    return demoActivity(params, this.now());
  }
  async adminSystemHealth() {
    await this.requireAdmin();
    return demoSystemHealth(this.now());
  }
  async adminJobs(params: JobsParams = {}) {
    await this.requireAdmin();
    return demoJobs(params, this.now());
  }

  private requireReviewer(user: UserOut) {
    if (user.role !== 'reviewer' && user.role !== 'admin') {
      throw new VerifyFeedError(403, 'forbidden', 'Your account does not have permission for this action.');
    }
  }

  private findScan(state: DemoState, user: UserOut, id: string): StoredScan {
    const scan = state.scans.find((s) => s.id === id);
    if (!scan || (scan.owner_id !== user.id && user.role === 'submitter')) throw new VerifyFeedError(404, 'not_found', 'Scan not found.');
    return scan;
  }

  private findCase(state: DemoState, id: string): StoredCase {
    const c = state.cases.find((x) => x.id === id);
    if (!c) throw new VerifyFeedError(404, 'not_found', 'Case not found.');
    return c;
  }

  // ── VerifyFeedClient ───────────────────────────────────────────────────
  async meta(): Promise<MetaOut> {
    return {
      service: 'verifyfeed-api',
      version: 'demo',
      analysis_mode: 'demo',
      queue_backend: 'in-browser',
      storage_backend: 'browser-storage',
      retention_days: RETENTION_DAYS,
      allow_registration: false,
      limits: { max_upload_bytes: 25 * 1024 * 1024, max_text_chars: 20_000, accepted_mime_types: ['audio/*', 'image/*', 'video/*'] },
      detectors: [
        { id: 'demo.scenario', name: 'Demo scenario engine', version: `scenarios-v${demoScenarios.version}`, simulated: true, supported: ['audio', 'image', 'page', 'text', 'video'], available: true, reason: null, evaluated: false },
      ],
    };
  }

  async me(): Promise<MeOut> {
    const user = await this.currentUser();
    const state = await this.load();
    const eff = this.effective(state, user);
    const limit = eff.plan.entitlements.scansPerMonth;
    const used = this.used(state, user, eff.start);
    return { user, quota: { enforced: !isStaff(user), limit, used, remaining: Math.max(0, limit - used), plan_id: eff.plan.id, period_end: iso(eff.end) } };
  }

  async login(): Promise<TokenResponse> {
    throw new VerifyFeedError(400, 'demo_mode', 'Demo mode does not use accounts. Switch to connected mode to sign in.');
  }

  async logout(): Promise<void> {}

  async createScan(input: ScanCreate): Promise<ScanDetail> {
    const user = await this.currentUser();
    if (['image', 'video', 'audio'].includes(input.source_type) && !input.source_url) {
      throw new VerifyFeedError(422, 'validation_error', 'source_url is required for media scans (or use the upload endpoint)');
    }
    if (input.source_type === 'text' && !input.text?.trim()) throw new VerifyFeedError(422, 'validation_error', 'text is required for text scans');
    if (input.source_type === 'page' && !input.page_url) throw new VerifyFeedError(422, 'validation_error', 'page_url is required for page scans');
    if (input.source_url && !/^(https?:|data:image\/)/.test(input.source_url)) {
      throw new VerifyFeedError(422, 'invalid_url', 'Only http and https URLs can be scanned.');
    }
    return this.mutate((state) => {
      if (input.client_ref) {
        const existing = state.scans.find((s) => s.owner_id === user.id && s.client_ref === input.client_ref);
        if (existing) return this.detail(state, existing, this.fullReport(state, user));
      }
      this.enforceQuota(state, user);
      const isMedia = input.source_type === 'image' || input.source_type === 'video';
      const stored: StoredScan = {
        id: this.uuid(),
        owner_id: user.id,
        source_type: input.source_type,
        source_url: input.source_url ?? null,
        page_url: input.page_url ?? null,
        page_title: input.page_title ?? null,
        text: input.text?.trim().slice(0, 20_000) || null,
        original_filename: null,
        media_url: isMedia ? (input.source_url ?? null) : null,
        media_mime: null,
        client_ref: input.client_ref ?? null,
        scenario_id: selectScenario(selectionKey({ source_url: input.source_url, text: input.text, page_url: input.page_url })).id,
        created_ms: this.now(),
      };
      state.scans.unshift(stored);
      state.events.push(this.event(user.id, 'scan.created', 'scan', stored.id, { source_type: stored.source_type, mode: 'demo' }));
      return this.detail(state, stored, this.fullReport(state, user));
    });
  }

  async uploadScan({ file, filename, pageUrl, pageTitle, clientRef }: UploadParams): Promise<ScanDetail> {
    const user = await this.currentUser();
    const sourceType = sourceTypeForMime(file.type);
    if (!sourceType) throw new VerifyFeedError(415, 'unsupported_media', 'Unsupported file type. Upload an image, video or audio file.');
    if (file.size > 25 * 1024 * 1024) throw new VerifyFeedError(413, 'too_large', 'Files must be under 25 MB.');
    if (file.size === 0) throw new VerifyFeedError(422, 'empty_file', 'The uploaded file is empty.');
    const inline = sourceType === 'image' && file.size <= MAX_INLINE_MEDIA ? `data:${file.type};base64,${bytesToBase64(new Uint8Array(await file.arrayBuffer()))}` : null;
    return this.mutate((state) => {
      if (clientRef) {
        const existing = state.scans.find((s) => s.owner_id === user.id && s.client_ref === clientRef);
        if (existing) return this.detail(state, existing, this.fullReport(state, user));
      }
      this.enforceQuota(state, user);
      const stored: StoredScan = {
        id: this.uuid(),
        owner_id: user.id,
        source_type: sourceType,
        source_url: null,
        page_url: pageUrl ?? null,
        page_title: pageTitle ?? null,
        text: null,
        original_filename: filename.split(/[\\/]/).pop()!.slice(0, 255),
        media_url: inline,
        media_mime: file.type,
        client_ref: clientRef ?? null,
        scenario_id: selectScenario(selectionKey({ page_url: pageUrl, filename })).id,
        created_ms: this.now(),
      };
      state.scans.unshift(stored);
      state.events.push(this.event(user.id, 'scan.created', 'scan', stored.id, { source_type: sourceType, mode: 'demo', upload: true }));
      return this.detail(state, stored, this.fullReport(state, user));
    });
  }

  async listScans({ scope = 'mine', status, sourceType, q, limit = 25, offset = 0 }: ListScansParams = {}) {
    const user = await this.currentUser();
    if (scope === 'all') this.requireReviewer(user);
    const state = await this.load();
    const needle = q?.trim().toLowerCase();
    let items = state.scans
      .filter((s) => scope === 'all' || s.owner_id === user.id)
      .filter((s) => !sourceType || s.source_type === sourceType)
      .filter((s) => !needle || [s.text, s.page_title, s.page_url, s.source_url, s.original_filename].some((f) => f?.toLowerCase().includes(needle)))
      .map((s) => this.summary(state, s));
    if (status) items = items.filter((s) => s.status === status);
    items.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { items: items.slice(offset, offset + limit), total: items.length, limit, offset };
  }

  async getScan(id: string) {
    const user = await this.currentUser();
    const state = await this.load();
    return this.detail(state, this.findScan(state, user, id), this.fullReport(state, user));
  }

  async exportScan(id: string) {
    const user = await this.currentUser();
    const state = await this.load();
    const scan = this.findScan(state, user, id);
    if (!isStaff(user) && !this.effective(state, user).plan.entitlements.export) {
      throw new VerifyFeedError(402, 'plan_required', 'Exporting reports is part of the Pro plan.');
    }
    return this.detail(state, scan, true);
  }

  // ── billing (demonstration: no payment is collected) ───────────────────
  async plans() {
    return planCatalog();
  }

  async subscription() {
    const user = await this.currentUser();
    return this.mutate((state) => this.subscriptionOut(state, user));
  }

  async checkout(planId: string, interval: BillingInterval) {
    const user = await this.currentUser();
    const plan = planById(planId);
    if (!plan) throw new VerifyFeedError(404, 'unknown_plan', 'That plan does not exist.');
    if (plan.contactSales) throw new VerifyFeedError(409, 'contact_sales', `The ${plan.name} plan is arranged with our team. Contact sales to set it up.`);
    return this.mutate((state) => {
      const eff = this.effective(state, user);
      state.subscriptions ??= {};
      if (plan.id === planFile.defaultPlan) {
        if (!eff.sub) throw new VerifyFeedError(409, 'already_on_plan', 'You are already on this plan.');
        eff.sub.cancel_at_period_end = true;
        state.events.push(this.event(user.id, 'billing.canceled', 'user', user.id, { plan: eff.sub.plan_id }));
      } else {
        if (eff.sub && eff.sub.plan_id === plan.id && eff.sub.interval === interval && !eff.sub.cancel_at_period_end) {
          throw new VerifyFeedError(409, 'already_on_plan', 'You are already on this plan.');
        }
        const now = this.now();
        state.subscriptions[user.id] = { plan_id: plan.id, interval, period_start_ms: now, period_end_ms: addMonths(now, interval === 'year' ? 12 : 1), cancel_at_period_end: false };
        state.events.push(this.event(user.id, 'billing.subscribed', 'user', user.id, { plan: plan.id, interval, previous: eff.plan.id, payment: 'demo' }));
      }
      return this.subscriptionOut(state, user);
    });
  }

  async cancelSubscription() {
    const user = await this.currentUser();
    return this.mutate((state) => {
      const sub = this.effective(state, user).sub;
      if (!sub) throw new VerifyFeedError(409, 'no_subscription', 'You are on the free plan; there is nothing to cancel.');
      if (!sub.cancel_at_period_end) {
        sub.cancel_at_period_end = true;
        state.events.push(this.event(user.id, 'billing.canceled', 'user', user.id, { plan: sub.plan_id }));
      }
      return this.subscriptionOut(state, user);
    });
  }

  async resumeSubscription() {
    const user = await this.currentUser();
    return this.mutate((state) => {
      const sub = this.effective(state, user).sub;
      if (!sub) throw new VerifyFeedError(409, 'no_subscription', 'There is no subscription to resume.');
      if (sub.cancel_at_period_end) {
        sub.cancel_at_period_end = false;
        state.events.push(this.event(user.id, 'billing.resumed', 'user', user.id, { plan: sub.plan_id }));
      }
      return this.subscriptionOut(state, user);
    });
  }

  async deleteScan(id: string) {
    const user = await this.currentUser();
    await this.mutate((state) => {
      const scan = this.findScan(state, user, id);
      if (scan.owner_id !== user.id && user.role !== 'admin') throw new VerifyFeedError(403, 'forbidden', 'Only the submitter or an admin can delete a scan.');
      state.scans = state.scans.filter((s) => s.id !== id);
      state.cases = state.cases.filter((c) => c.scan_id !== id);
      state.events.push(this.event(user.id, 'scan.deleted', 'scan', id, {}));
    });
  }

  async retryScan(): Promise<ScanDetail> {
    throw new VerifyFeedError(409, 'not_failed', 'Only failed scans can be retried.');
  }

  async requestFactCheck(scanId: string, body: { note?: string | null; priority?: CasePriority }) {
    const user = await this.currentUser();
    return this.mutate((state) => {
      const scan = this.findScan(state, user, scanId);
      if (this.summary(state, scan).status !== 'completed') throw new VerifyFeedError(409, 'scan_not_completed', 'Fact-checks can be requested once the scan has completed.');
      const existing = state.cases.find((c) => c.scan_id === scanId);
      if (existing) return this.caseOut(state, existing);
      const priority: CasePriority = user.role === 'submitter' ? 'normal' : (body.priority ?? 'normal');
      const now = this.now();
      const c: StoredCase = { id: this.uuid(), scan_id: scanId, status: 'open', priority, requester_id: user.id, requester_note: body.note?.trim() || null, assignee_id: null, resolution: null, resolution_note: null, resolved_by_id: null, created_ms: now, updated_ms: now, resolved_ms: null };
      state.cases.push(c);
      state.events.push(this.event(user.id, 'case.opened', 'case', c.id, { scan_id: scanId, note: c.requester_note, priority }));
      return this.caseOut(state, c);
    });
  }

  async listCases({ status, assignedToMe, limit = 50 }: ListCasesParams = {}) {
    const user = await this.currentUser();
    this.requireReviewer(user);
    const state = await this.load();
    const rank: Record<CasePriority, number> = { high: 0, normal: 1, low: 2 };
    let cases = [...state.cases];
    if (status) cases = cases.filter((c) => c.status === status);
    if (assignedToMe) cases = cases.filter((c) => c.assignee_id === user.id);
    cases.sort((a, b) => rank[a.priority] - rank[b.priority] || a.created_ms - b.created_ms);
    const counts: Record<string, number> = { open: 0, in_review: 0, resolved: 0 };
    for (const c of state.cases) counts[c.status] = (counts[c.status] ?? 0) + 1;
    return { items: cases.slice(0, limit).map((c) => this.caseOut(state, c)), total: cases.length, counts };
  }

  async getCase(id: string) {
    this.requireReviewer(await this.currentUser());
    const state = await this.load();
    return this.caseDetail(state, this.findCase(state, id));
  }

  async assignCase(id: string, assigneeId: string | null) {
    const user = await this.currentUser();
    this.requireReviewer(user);
    return this.mutate((state) => {
      const c = this.findCase(state, id);
      if (c.status === 'resolved') throw new VerifyFeedError(409, 'case_resolved', 'Reopen the case before reassigning it.');
      if (assigneeId) {
        const assignee = DEMO_USERS.find((u) => u.id === assigneeId);
        if (!assignee || assignee.role === 'submitter') throw new VerifyFeedError(422, 'invalid_assignee', 'Cases can only be assigned to reviewers.');
        if (assignee.id !== user.id && user.role !== 'admin') throw new VerifyFeedError(403, 'forbidden', 'Reviewers can only assign cases to themselves.');
      }
      const previous = c.assignee_id;
      c.assignee_id = assigneeId;
      c.status = assigneeId ? 'in_review' : 'open';
      c.updated_ms = this.now();
      state.events.push(this.event(user.id, 'case.assigned', 'case', c.id, { previous_assignee: previous, assignee: assigneeId }));
      return this.caseDetail(state, c);
    });
  }

  async resolveCase(id: string, body: { resolution: Resolution; note: string }) {
    const user = await this.currentUser();
    this.requireReviewer(user);
    if (body.note.trim().length < 10) throw new VerifyFeedError(422, 'validation_error', 'The resolution note must be at least 10 characters.');
    return this.mutate((state) => {
      const c = this.findCase(state, id);
      if (c.status === 'resolved') throw new VerifyFeedError(409, 'case_resolved', 'This case is already resolved. Reopen it to change the resolution.');
      const before = { status: c.status, resolution: c.resolution };
      const now = this.now();
      Object.assign(c, { status: 'resolved', resolution: body.resolution, resolution_note: body.note.trim(), resolved_by_id: user.id, resolved_ms: now, updated_ms: now });
      c.assignee_id ??= user.id;
      state.events.push(this.event(user.id, 'case.resolved', 'case', c.id, { before, resolution: body.resolution, note: c.resolution_note }));
      return this.caseDetail(state, c);
    });
  }

  async reopenCase(id: string, reason: string) {
    const user = await this.currentUser();
    this.requireReviewer(user);
    if (reason.trim().length < 5) throw new VerifyFeedError(422, 'validation_error', 'Give a reason of at least 5 characters.');
    return this.mutate((state) => {
      const c = this.findCase(state, id);
      if (c.status !== 'resolved') throw new VerifyFeedError(409, 'case_not_resolved', 'Only resolved cases can be reopened.');
      const before = { resolution: c.resolution, note: c.resolution_note };
      Object.assign(c, { status: c.assignee_id ? 'in_review' : 'open', resolution: null, resolution_note: null, resolved_by_id: null, resolved_ms: null, updated_ms: this.now() });
      state.events.push(this.event(user.id, 'case.reopened', 'case', c.id, { before, reason: reason.trim() }));
      return this.caseDetail(state, c);
    });
  }

  async listReviewers() {
    this.requireReviewer(await this.currentUser());
    return DEMO_USERS.filter((u) => u.role !== 'submitter');
  }

  async auditLog({ limit = 100, offset = 0 }: { limit?: number; offset?: number } = {}) {
    const user = await this.currentUser();
    if (user.role !== 'admin') throw new VerifyFeedError(403, 'forbidden', 'Your account does not have permission for this action.');
    const state = await this.load();
    const items = [...state.events].sort((a, b) => b.created_ms - a.created_ms);
    return { items: items.slice(offset, offset + limit).map((e) => this.eventOut(e)), total: items.length };
  }
}

export type { Role };

/** Demo images were SVG illustrations before they became real photos (.jpg); fix links in saved demo state. */
const LEGACY_MEDIA = /vf-demo-(portrait|crowd|flood|harbor|quote)\.svg$/;
function upgradeDemoMedia(state: DemoState): DemoState {
  for (const scan of state.scans) {
    if (scan.media_url && LEGACY_MEDIA.test(scan.media_url)) {
      scan.media_url = scan.media_url.replace(LEGACY_MEDIA, 'vf-demo-$1.jpg');
      scan.media_mime = 'image/jpeg';
    }
  }
  return state;
}
