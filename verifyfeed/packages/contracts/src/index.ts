// Friendly aliases over the types generated from FastAPI's OpenAPI schema.
// Regenerate with `npm run contracts:generate` after changing API schemas.
import type { components, paths } from './generated/schema';
import mediaCredits from '../demo-media-credits.json';
import scenarios from '../demo-scenarios.json';
import plans from '../plans.json';

export type { components, paths };

type S = components['schemas'];

export type UserOut = S['UserOut'];
export type UserRef = S['UserRef'];
export type Role = UserOut['role'];
export type TokenResponse = S['TokenResponse'];
export type MeOut = S['MeOut'];
export type QuotaOut = S['QuotaOut'];
export type MetaOut = S['MetaOut'];
export type DetectorCapability = S['DetectorCapability'];

export type ScanCreate = S['ScanCreate'];
export type ScanSummary = S['ScanSummary'];
export type ScanDetail = S['ScanDetail'];
export type ScanPage = S['ScanPage'];
export type EvidenceOut = S['EvidenceOut'];
export type DetectorRunOut = S['DetectorRunOut'];
export type ScanStatus = ScanSummary['status'];
export type SourceType = ScanSummary['source_type'];
export type Assessment = NonNullable<ScanSummary['assessment']>;
export type AnalysisMode = ScanSummary['mode'];

export type CaseCreate = S['CaseCreate'];
export type CaseOut = S['CaseOut'];
export type CaseRef = S['CaseRef'];
export type CasePage = S['CasePage'];
export type CaseDetail = S['CaseDetail'];
export type CaseStatus = CaseOut['status'];
export type CasePriority = CaseOut['priority'];
export type Resolution = NonNullable<CaseOut['resolution']>;
export type CaseResolve = S['CaseResolve'];
export type AuditEventOut = S['AuditEventOut'];
export type AuditPage = S['AuditPage'];
export type ApiErrorBody = S['ErrorResponse'];

export type PlanOut = S['PlanOut'];
export type PlanCatalog = S['PlanCatalog'];
export type SubscriptionOut = S['SubscriptionOut'];
export type UsageOut = S['UsageOut'];
export type CheckoutRequest = S['CheckoutRequest'];
export type BillingInterval = NonNullable<SubscriptionOut['interval']>;
export type ReportLevel = NonNullable<ScanDetail['report_level']>;

export type AnalyticsOut = S['AnalyticsOut'];
export type AnalyticsAlert = S['AnalyticsAlert'];
export type AnalyticsInterval = AnalyticsOut['interval'];
export type AnalyticsSegment = AnalyticsOut['filters']['segment'];
export type DetectionCategory = S['DetectionCategory'];
export type ActivityItem = S['ActivityItem'];
export type ActivityPage = S['ActivityPage'];
export type ActivityKind = ActivityItem['kind'];
export type SystemHealthOut = S['SystemHealthOut'];
export type JobOut = S['JobOut'];
export type JobPage = S['JobPage'];

export const ASSESSMENTS = ['signals_detected', 'inconclusive', 'no_signals_found', 'insufficient_evidence'] as const satisfies readonly Assessment[];
export const RESOLUTIONS = ['accurate', 'missing_context', 'misleading', 'false', 'manipulated_media', 'unverifiable'] as const satisfies readonly Resolution[];
export const CASE_STATUSES = ['open', 'in_review', 'resolved'] as const satisfies readonly CaseStatus[];
export const SCAN_STATUSES = ['queued', 'processing', 'completed', 'failed'] as const satisfies readonly ScanStatus[];

export interface DemoScenarioEvidence {
  kind: string;
  label: string;
  detail: string;
  score: number | null;
}
export interface DemoScenario {
  id: string;
  title: string;
  match: string[];
  assessment: Assessment;
  score: number | null;
  summary: string;
  uncertainty: string;
  suggestFactCheck: boolean;
  evidence: DemoScenarioEvidence[];
}
export interface DemoScenarioFile {
  version: number;
  fallbackOrder: string[];
  scenarios: DemoScenario[];
  testVectors: { input: string; expected: string; fnv1a32?: string }[];
}

export const demoScenarios = scenarios as DemoScenarioFile;

/** Credit for a real, openly licensed demo photo. `actual` is what it really shows. */
export interface DemoMediaCredit {
  actual: string;
  author: string;
  license: string;
  source: string;
}
export const demoMediaCredits: Record<string, DemoMediaCredit> = mediaCredits.media;

// ── Plans (illustrative pricing; demonstration billing) ───────────────────
export interface PlanFileEntry {
  id: string;
  name: string;
  tagline: string;
  price: { month: number | null; year: number | null };
  contactSales: boolean;
  highlight: boolean;
  entitlements: { scansPerMonth: number; historyDays: number; detailedReport: boolean; export: boolean; seats: number };
  features: string[];
}
export interface PlanFile {
  version: number;
  currency: string;
  currencySymbol: string;
  annualDiscountLabel: string;
  defaultPlan: string;
  plans: PlanFileEntry[];
}

export const planFile = plans as PlanFile;

/** The plan catalogue in API shape, for offline/demo use and static pages. */
export function planCatalog(): PlanCatalog {
  return {
    currency: planFile.currency,
    currency_symbol: planFile.currencySymbol,
    annual_discount_label: planFile.annualDiscountLabel,
    default_plan: planFile.defaultPlan,
    plans: planFile.plans.map((p) => ({
      id: p.id,
      name: p.name,
      tagline: p.tagline,
      price: { month: p.price.month, year: p.price.year },
      contact_sales: p.contactSales,
      highlight: p.highlight,
      features: [...p.features],
      entitlements: {
        scans_per_month: p.entitlements.scansPerMonth,
        history_days: p.entitlements.historyDays,
        detailed_report: p.entitlements.detailedReport,
        export: p.entitlements.export,
        seats: p.entitlements.seats,
      },
    })),
  };
}
