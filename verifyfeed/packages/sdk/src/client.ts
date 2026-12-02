import type {
  ActivityKind,
  ActivityPage,
  AnalyticsInterval,
  AnalyticsOut,
  AnalyticsSegment,
  AuditPage,
  BillingInterval,
  CaseDetail,
  CaseOut,
  CasePage,
  CasePriority,
  CaseStatus,
  JobPage,
  MeOut,
  MetaOut,
  PlanCatalog,
  Resolution,
  ScanCreate,
  ScanDetail,
  ScanPage,
  ScanStatus,
  SourceType,
  SubscriptionOut,
  SystemHealthOut,
  TokenResponse,
  UserOut,
} from '@verifyfeed/contracts';

export type ClientKind = 'demo' | 'connected';

export interface ListScansParams {
  scope?: 'mine' | 'all';
  status?: ScanStatus;
  sourceType?: SourceType;
  /** Search title, text, URL or file name. */
  q?: string;
  limit?: number;
  offset?: number;
}

export interface ListCasesParams {
  status?: CaseStatus;
  assignedToMe?: boolean;
  limit?: number;
}

export interface UploadParams {
  file: Blob;
  filename: string;
  pageUrl?: string;
  pageTitle?: string;
  clientRef?: string;
}

/**
 * Everything the extension and dashboard need. Implemented by HttpClient
 * (FastAPI backend) and DemoClient (offline, simulated). UI code depends only
 * on this interface.
 */
/** Admin analytics query. Dates are ISO yyyy-mm-dd (UTC days, end inclusive). */
export interface AnalyticsParams {
  start?: string;
  end?: string;
  compare?: 'previous' | 'none';
  interval?: AnalyticsInterval;
  sourceType?: SourceType;
  status?: ScanStatus;
  segment?: AnalyticsSegment;
}
export interface ActivityParams {
  kind?: ActivityKind;
  order?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}
export interface JobsParams {
  status?: 'queued' | 'processing' | 'stale' | 'failed';
  limit?: number;
  offset?: number;
}

export interface VerifyFeedClient {
  readonly kind: ClientKind;

  meta(): Promise<MetaOut>;
  me(): Promise<MeOut>;
  login(email: string, password: string): Promise<TokenResponse>;
  logout(): Promise<void>;

  createScan(input: ScanCreate): Promise<ScanDetail>;
  uploadScan(params: UploadParams): Promise<ScanDetail>;
  listScans(params?: ListScansParams): Promise<ScanPage>;
  getScan(id: string): Promise<ScanDetail>;
  deleteScan(id: string): Promise<void>;
  retryScan(id: string): Promise<ScanDetail>;

  requestFactCheck(scanId: string, body: { note?: string | null; priority?: CasePriority }): Promise<CaseOut>;
  listCases(params?: ListCasesParams): Promise<CasePage>;
  getCase(id: string): Promise<CaseDetail>;
  assignCase(id: string, assigneeId: string | null): Promise<CaseDetail>;
  resolveCase(id: string, body: { resolution: Resolution; note: string }): Promise<CaseDetail>;
  reopenCase(id: string, reason: string): Promise<CaseDetail>;
  listReviewers(): Promise<UserOut[]>;
  auditLog(params?: { limit?: number; offset?: number }): Promise<AuditPage>;

  /** Full report as JSON (plans with exports). */
  exportScan(id: string): Promise<ScanDetail>;
  // Billing is a demonstration: no payment is collected or processed.
  plans(): Promise<PlanCatalog>;
  subscription(): Promise<SubscriptionOut>;
  checkout(planId: string, interval: BillingInterval): Promise<SubscriptionOut>;
  cancelSubscription(): Promise<SubscriptionOut>;
  resumeSubscription(): Promise<SubscriptionOut>;

  // Administrators only (enforced by the server; the demo engine mirrors it).
  adminAnalytics(params?: AnalyticsParams): Promise<AnalyticsOut>;
  adminActivity(params?: ActivityParams): Promise<ActivityPage>;
  adminSystemHealth(): Promise<SystemHealthOut>;
  adminJobs(params?: JobsParams): Promise<JobPage>;
}

export const isTerminal = (status: ScanStatus): boolean => status === 'completed' || status === 'failed';
