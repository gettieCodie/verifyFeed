import type { CaseStatus, ScanDetail, SourceType } from '@verifyfeed/contracts';
import { demoScenarios } from '@verifyfeed/contracts';

/**
 * Product previews on the website render the real VerifyFeed components with
 * data from the shared demo scenarios. Every preview is simulated and labelled.
 */
export function demoScan(scenarioId: string, opts: { type?: SourceType; media?: string; text?: string; hoursAgo?: number; caseStatus?: CaseStatus | null } = {}): ScanDetail {
  const s = demoScenarios.scenarios.find((x) => x.id === scenarioId)!;
  const created = new Date(Date.UTC(2026, 10, 21, 14, 14) - (opts.hoursAgo ?? 0) * 3_600_000).toISOString();
  const id = `0000demo-0000-4000-8000-${scenarioId.replace(/[^a-z]/g, '').slice(0, 12).padEnd(12, '0')}`;
  const media = opts.media ? `/demo-media/${opts.media}` : null;
  return {
    id,
    status: 'completed',
    mode: 'demo',
    source_type: opts.type ?? 'image',
    source_url: media ? `https://social.demo.verifyfeed.test${media}` : null,
    page_url: 'https://social.demo.verifyfeed.test/post/1201',
    page_title: 'Demo social feed',
    text_excerpt: opts.text ?? null,
    original_filename: null,
    assessment: s.assessment,
    score: s.score,
    summary: s.summary,
    simulated: true,
    suggest_fact_check: s.suggestFactCheck,
    error_code: null,
    error_message: null,
    case_id: opts.caseStatus ? `${id}-case` : null,
    case_status: opts.caseStatus ?? null,
    owner: { id: 'demo-user', display_name: 'Demo user' },
    created_at: created,
    updated_at: created,
    completed_at: created,
    thumbnail_url: opts.type === 'image' || !opts.type ? media : null,
    text: opts.text ?? null,
    uncertainty: s.uncertainty,
    media_url: media,
    media_mime: media ? (media.endsWith('.svg') ? 'image/svg+xml' : 'image/jpeg') : null,
    media_sha256: null,
    attempts: 1,
    expires_at: new Date(Date.parse(created) + 30 * 86_400_000).toISOString(),
    evidence: s.evidence.map((ev, i) => ({
      id: `${id}-ev${i}`,
      detector_id: 'demo.scenario',
      kind: ev.kind,
      label: ev.label,
      detail: ev.detail,
      score: ev.score,
      simulated: true,
      contributes: ev.score !== null,
      data: { scenario_id: s.id },
      artifact_url: null,
    })),
    detectors: [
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
    ],
    case: null,
    report_level: 'full',
  };
}

export const DASHBOARD_URL = (process.env.NEXT_PUBLIC_DASHBOARD_URL ?? 'http://localhost:4173').replace(/\/+$/, '');
