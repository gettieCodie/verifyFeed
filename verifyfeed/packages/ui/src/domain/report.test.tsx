import type { ScanDetail } from '@verifyfeed/contracts';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '../primitives/overlay';
import { ScanReport } from './report';

const base: ScanDetail = {
  id: '11111111-1111-4111-8111-111111111111',
  status: 'completed',
  mode: 'real',
  source_type: 'image',
  source_url: 'https://img.example.org/a.jpg',
  page_url: 'https://news.example.org/story',
  page_title: 'Story',
  text_excerpt: null,
  original_filename: null,
  assessment: 'insufficient_evidence',
  score: null,
  summary: 'No evaluated detector produced a judgement.',
  simulated: false,
  suggest_fact_check: true,
  error_code: null,
  error_message: null,
  case_id: null,
  case_status: null,
  owner: { id: 'u1', display_name: 'Sam' },
  created_at: '2026-11-30T10:00:00Z',
  updated_at: '2026-11-30T10:00:05Z',
  completed_at: '2026-11-30T10:00:05Z',
  text: null,
  uncertainty: 'VerifyFeed cannot assess this content automatically.',
  media_url: null,
  media_mime: null,
  media_sha256: 'ab'.repeat(32),
  attempts: 1,
  expires_at: '2026-12-30T10:00:00Z',
  evidence: [
    { id: 'e1', detector_id: 'image.metadata', kind: 'provenance', label: 'No EXIF capture metadata', detail: 'Stripped.', score: null, simulated: false, contributes: false, data: {}, artifact_url: null },
  ],
  detectors: [
    {
      detector_id: 'image.hf_classifier',
      status: 'unavailable',
      name: 'Pretrained synthetic-image classifier',
      version: '1.0.0',
      model_id: null,
      model_revision: null,
      method: 'HF pipeline',
      limitations: 'Bounded by evaluation.',
      evaluation: null,
      message: 'Model has no evaluation record',
      duration_ms: 0,
      simulated: false,
    },
  ],
  case: null,
};

const renderReport = (scan: ScanDetail) =>
  render(
    <TooltipProvider>
      <ScanReport scan={scan} />
    </TooltipProvider>,
  );

describe('ScanReport', () => {
  it('labels real results without any simulated marker', async () => {
    renderReport(base);
    expect(screen.getByText('Insufficient evidence')).toBeInTheDocument();
    expect(screen.queryByTestId('simulated-alert')).not.toBeInTheDocument();
    expect(screen.getByText(/cannot assess this content automatically/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /Details/ }));
    expect(await screen.findByText('informational')).toBeInTheDocument();
  });

  it('never invents numbers in the content analysis rows', () => {
    renderReport(base);
    const rows = within(screen.getByTestId('content-analysis'));
    // Only a non-contributing metadata record: no percentages anywhere.
    expect(rows.queryByText(/%/)).not.toBeInTheDocument();
    expect(rows.getByText('Not assessed', { selector: '[data-dimension=ai_generation] *' })).toBeInTheDocument();
    expect(rows.getByText('1 metadata check')).toBeInTheDocument();
    expect(rows.getAllByText(/source lookups are not part of this analysis/).length).toBeGreaterThan(0);
  });

  it('locks detector details for summary-level reports', async () => {
    render(
      <TooltipProvider>
        <ScanReport scan={{ ...base, report_level: 'summary', detectors: [] }} upgradeAction={<button type="button">Upgrade</button>} />
      </TooltipProvider>,
    );
    await userEvent.click(screen.getByRole('tab', { name: /Details/ }));
    expect(await screen.findByTestId('details-locked')).toHaveTextContent('Pro plan');
    expect(screen.getByRole('button', { name: 'Upgrade' })).toBeInTheDocument();
  });

  it('renders the compact scan-results card with a hedged headline', async () => {
    const onView = vi.fn();
    render(
      <TooltipProvider>
        <ScanReport
          compact
          onViewReport={onView}
          scan={{ ...base, mode: 'demo', simulated: true, assessment: 'signals_detected', score: 0.72, evidence: [{ ...base.evidence[0]!, kind: 'classifier', label: 'Synthetic-image classifier', simulated: true, score: 0.8, contributes: true }] }}
        />
      </TooltipProvider>,
    );
    expect(screen.getByTestId('result-headline')).toHaveTextContent('Signs of AI generation');
    expect(screen.getByText('Signal score (demo)')).toBeInTheDocument();
    expect(screen.getByText('Why was this flagged?')).toBeInTheDocument();
    expect(screen.getByTestId('simulated-alert')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('view-full-report'));
    expect(onView).toHaveBeenCalledOnce();
  });

  it('always shows the simulated banner and badges for demo results', async () => {
    renderReport({
      ...base,
      mode: 'demo',
      simulated: true,
      assessment: 'signals_detected',
      score: 0.86,
      evidence: [{ ...base.evidence[0]!, simulated: true, score: 0.9, contributes: true }],
    });
    expect(screen.getByTestId('simulated-alert')).toHaveTextContent(/not an analysis of this content/);
    await userEvent.click(screen.getByRole('tab', { name: /Details/ }));
    const list = await screen.findByTestId('evidence-list');
    expect(within(list).getByTestId('simulated-badge')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /86 percent/ })).toBeInTheDocument();
  });

  it('shows explicit errors and no assessment for failed scans', () => {
    renderReport({ ...base, status: 'failed', assessment: null, summary: null, evidence: [], error_code: 'fetch_failed', error_message: 'Source server returned HTTP 404.' });
    expect(screen.getByTestId('scan-error')).toHaveTextContent('HTTP 404');
    expect(screen.getByTestId('scan-error')).toHaveTextContent('Nothing has been substituted');
    expect(screen.queryByText('Insufficient evidence')).not.toBeInTheDocument();
  });

  it('reveals detector provenance on demand', async () => {
    renderReport(base);
    await userEvent.click(screen.getByRole('tab', { name: /Details/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Pretrained synthetic-image classifier/ }));
    expect(await screen.findByText('Model has no evaluation record')).toBeInTheDocument();
  });

  it('shows progress while processing', () => {
    renderReport({ ...base, status: 'processing', assessment: null, evidence: [] });
    expect(screen.getByTestId('scan-progress')).toBeInTheDocument();
  });
});
