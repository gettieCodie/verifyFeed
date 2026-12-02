import type { BillingInterval, paths, ScanDetail } from '@verifyfeed/contracts';
import createClient, { type Middleware } from 'openapi-fetch';
import type { ActivityParams, AnalyticsParams, JobsParams, ListCasesParams, ListScansParams, UploadParams, VerifyFeedClient } from './client';
import { toVerifyFeedError, VerifyFeedError } from './errors';

export interface HttpClientOptions {
  baseUrl: string;
  getToken: () => string | null | Promise<string | null>;
  setToken?: (token: string | null) => void | Promise<void>;
  /** Called on 401 so the app can clear session state and show sign-in. */
  onUnauthorized?: () => void;
  clientName?: 'extension' | 'dashboard' | 'other';
  fetch?: typeof fetch;
}

type Result<T> = { data?: T; error?: unknown; response: Response };

/** Connected mode: talks to the FastAPI backend with typed requests. */
export class HttpClient implements VerifyFeedClient {
  readonly kind = 'connected' as const;
  private readonly api;
  private readonly base: string;

  constructor(private readonly opts: HttpClientOptions) {
    this.base = opts.baseUrl.replace(/\/+$/, '');
    this.api = createClient<paths>({ baseUrl: this.base, fetch: opts.fetch });
    const auth: Middleware = {
      onRequest: async ({ request }) => {
        const token = await opts.getToken();
        if (token) request.headers.set('Authorization', `Bearer ${token}`);
        return request;
      },
    };
    this.api.use(auth);
  }

  private async unwrap<T>(promise: Promise<Result<T>>): Promise<T> {
    let res: Result<T>;
    try {
      res = await promise;
    } catch {
      throw new VerifyFeedError(0, 'network_error', `Cannot reach the VerifyFeed server at ${this.base}.`);
    }
    if (res.error !== undefined || !res.response.ok) {
      if (res.response.status === 401) this.opts.onUnauthorized?.();
      throw toVerifyFeedError(res.response.status, res.error, `Request failed (HTTP ${res.response.status}).`);
    }
    return res.data as T;
  }

  meta() {
    return this.unwrap(this.api.GET('/api/v1/meta'));
  }
  me() {
    return this.unwrap(this.api.GET('/api/v1/auth/me'));
  }
  async login(email: string, password: string) {
    const res = await this.unwrap(
      this.api.POST('/api/v1/auth/login', { body: { email, password, client: this.opts.clientName ?? 'other' } }),
    );
    await this.opts.setToken?.(res.token);
    return res;
  }
  async logout() {
    try {
      await this.unwrap(this.api.POST('/api/v1/auth/logout'));
    } finally {
      await this.opts.setToken?.(null);
    }
  }

  createScan(input: Parameters<VerifyFeedClient['createScan']>[0]) {
    return this.unwrap(this.api.POST('/api/v1/scans', { body: input }));
  }
  async uploadScan({ file, filename, pageUrl, pageTitle, clientRef }: UploadParams): Promise<ScanDetail> {
    const form = new FormData();
    form.append('file', file, filename);
    if (pageUrl) form.append('page_url', pageUrl);
    if (pageTitle) form.append('page_title', pageTitle);
    if (clientRef) form.append('client_ref', clientRef);
    const token = await this.opts.getToken();
    let response: Response;
    try {
      response = await (this.opts.fetch ?? fetch)(`${this.base}/api/v1/scans/upload`, {
        method: 'POST',
        body: form,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch {
      throw new VerifyFeedError(0, 'network_error', `Cannot reach the VerifyFeed server at ${this.base}.`);
    }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 401) this.opts.onUnauthorized?.();
      throw toVerifyFeedError(response.status, body, `Upload failed (HTTP ${response.status}).`);
    }
    return body as ScanDetail;
  }
  listScans({ sourceType, q, ...rest }: ListScansParams = {}) {
    return this.unwrap(this.api.GET('/api/v1/scans', { params: { query: { ...rest, source_type: sourceType, q: q?.trim() || undefined } } }));
  }
  getScan(id: string) {
    return this.unwrap(this.api.GET('/api/v1/scans/{scan_id}', { params: { path: { scan_id: id } } }));
  }
  async deleteScan(id: string) {
    await this.unwrap(this.api.DELETE('/api/v1/scans/{scan_id}', { params: { path: { scan_id: id } } }));
  }
  retryScan(id: string) {
    return this.unwrap(this.api.POST('/api/v1/scans/{scan_id}/retry', { params: { path: { scan_id: id } } }));
  }
  requestFactCheck(scanId: string, body: Parameters<VerifyFeedClient['requestFactCheck']>[1]) {
    return this.unwrap(
      this.api.POST('/api/v1/scans/{scan_id}/fact-check', { params: { path: { scan_id: scanId } }, body }),
    );
  }
  listCases(params: ListCasesParams = {}) {
    return this.unwrap(
      this.api.GET('/api/v1/cases', {
        params: { query: { status: params.status, assigned_to_me: params.assignedToMe, limit: params.limit } },
      }),
    );
  }
  getCase(id: string) {
    return this.unwrap(this.api.GET('/api/v1/cases/{case_id}', { params: { path: { case_id: id } } }));
  }
  assignCase(id: string, assigneeId: string | null) {
    return this.unwrap(
      this.api.POST('/api/v1/cases/{case_id}/assign', { params: { path: { case_id: id } }, body: { assignee_id: assigneeId } }),
    );
  }
  resolveCase(id: string, body: Parameters<VerifyFeedClient['resolveCase']>[1]) {
    return this.unwrap(this.api.POST('/api/v1/cases/{case_id}/resolve', { params: { path: { case_id: id } }, body }));
  }
  reopenCase(id: string, reason: string) {
    return this.unwrap(
      this.api.POST('/api/v1/cases/{case_id}/reopen', { params: { path: { case_id: id } }, body: { reason } }),
    );
  }
  listReviewers() {
    return this.unwrap(this.api.GET('/api/v1/reviewers'));
  }
  auditLog(params: { limit?: number; offset?: number } = {}) {
    return this.unwrap(this.api.GET('/api/v1/audit', { params: { query: params } }));
  }
  exportScan(id: string) {
    return this.unwrap(this.api.GET('/api/v1/scans/{scan_id}/export', { params: { path: { scan_id: id } } }));
  }
  plans() {
    return this.unwrap(this.api.GET('/api/v1/billing/plans'));
  }
  subscription() {
    return this.unwrap(this.api.GET('/api/v1/billing/subscription'));
  }
  checkout(planId: string, interval: BillingInterval) {
    return this.unwrap(this.api.POST('/api/v1/billing/checkout', { body: { plan_id: planId, interval } }));
  }
  cancelSubscription() {
    return this.unwrap(this.api.POST('/api/v1/billing/cancel'));
  }
  resumeSubscription() {
    return this.unwrap(this.api.POST('/api/v1/billing/resume'));
  }
  adminAnalytics(p: AnalyticsParams = {}) {
    const query = { start: p.start, end: p.end, compare: p.compare, interval: p.interval, source_type: p.sourceType, status: p.status, segment: p.segment };
    return this.unwrap(this.api.GET('/api/v1/admin/analytics', { params: { query } }));
  }
  adminActivity(params: ActivityParams = {}) {
    return this.unwrap(this.api.GET('/api/v1/admin/activity', { params: { query: params } }));
  }
  adminSystemHealth() {
    return this.unwrap(this.api.GET('/api/v1/admin/system-health'));
  }
  adminJobs(params: JobsParams = {}) {
    return this.unwrap(this.api.GET('/api/v1/admin/jobs', { params: { query: params } }));
  }
}
