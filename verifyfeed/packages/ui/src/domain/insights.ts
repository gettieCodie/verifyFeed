import type { Assessment, EvidenceOut, ScanDetail } from '@verifyfeed/contracts';

/**
 * Groups a scan's evidence into the four rows of the report's Content Analysis
 * panel. Rows only show a percentage when an evaluated (contributing) detector
 * produced a score. Everything else is labelled "not assessed", "needs review"
 * or "informational". Nothing here invents a number.
 */
export type DimensionKey = 'ai_generation' | 'recycled' | 'manipulation' | 'source';
export type DimensionState = 'flagged' | 'review' | 'clear' | 'info' | 'not_assessed';

export interface Dimension {
  key: DimensionKey;
  label: string;
  /** 0..1 from contributing evidence only, else null. */
  score: number | null;
  state: DimensionState;
  display: string;
  note: string;
  evidence: EvidenceOut[];
  simulated: boolean;
}

const LABELS: Record<DimensionKey, string> = {
  ai_generation: 'AI Generation',
  recycled: 'Recycled Content',
  manipulation: 'Manipulation Signs',
  source: 'Source Verification',
};

function stateForScore(score: number): DimensionState {
  if (score >= 0.6) return 'flagged';
  if (score >= 0.35) return 'review';
  return 'clear';
}

function scoreLabel(score: number, state: DimensionState): string {
  const pct = `${Math.round(score * 100)}%`;
  return state === 'flagged' ? `${pct} · signals` : state === 'review' ? `${pct} · uncertain` : `${pct} · low`;
}

function scored(key: DimensionKey, evidence: EvidenceOut[], emptyNote: string): Dimension {
  const contributing = evidence.filter((e) => e.contributes && typeof e.score === 'number');
  const simulated = evidence.some((e) => e.simulated);
  if (contributing.length) {
    const score = Math.max(...contributing.map((e) => e.score as number));
    const state = stateForScore(score);
    return { key, label: LABELS[key], score, state, display: scoreLabel(score, state), note: contributing.map((e) => e.label).join(' · '), evidence, simulated };
  }
  const declared = evidence.find((e) => e.contributes && e.kind === 'provenance');
  if (declared) {
    return { key, label: LABELS[key], score: null, state: 'flagged', display: 'Declared in file', note: declared.label, evidence, simulated };
  }
  if (evidence.length) {
    return {
      key,
      label: LABELS[key],
      score: null,
      state: 'info',
      display: 'Informational',
      note: `${evidence.length} measurement${evidence.length === 1 ? '' : 's'} with no evaluated threshold; not used for the result.`,
      evidence,
      simulated,
    };
  }
  return { key, label: LABELS[key], score: null, state: 'not_assessed', display: 'Not assessed', note: emptyNote, evidence, simulated };
}

export function dimensionsFor(scan: Pick<ScanDetail, 'evidence' | 'source_type' | 'simulated'>): Dimension[] {
  const ev = scan.evidence;
  const ai = ev.filter((e) => e.kind === 'classifier' || (e.kind === 'provenance' && e.contributes));
  const manipulation = ev.filter((e) => e.kind === 'artifact' || e.kind === 'measurement');
  const context = ev.filter((e) => e.kind === 'context');
  const provenance = ev.filter((e) => e.kind === 'provenance' && !e.contributes);
  const simulatedNote = scan.simulated ? 'Simulated: no lookup was performed.' : 'Reverse-image and source lookups are not part of this analysis.';

  const recycled: Dimension = context.length
    ? {
        key: 'recycled',
        label: LABELS.recycled,
        score: null,
        state: 'review',
        display: 'Needs review',
        note: `${context.map((e) => e.label).join(' · ')}. Context such as dates and places needs a human check.`,
        evidence: context,
        simulated: context.some((e) => e.simulated),
      }
    : { key: 'recycled', label: LABELS.recycled, score: null, state: 'not_assessed', display: 'Not assessed', note: simulatedNote, evidence: [], simulated: scan.simulated };

  const source: Dimension = provenance.length
    ? {
        key: 'source',
        label: LABELS.source,
        score: null,
        state: 'info',
        display: `${provenance.length} metadata check${provenance.length === 1 ? '' : 's'}`,
        note: `${provenance.map((e) => e.label).join(' · ')}. ${simulatedNote}`,
        evidence: provenance,
        simulated: provenance.some((e) => e.simulated),
      }
    : { key: 'source', label: LABELS.source, score: null, state: 'not_assessed', display: 'Not checked', note: simulatedNote, evidence: [], simulated: scan.simulated };

  return [
    scored('ai_generation', ai, scan.source_type === 'text' || scan.source_type === 'page' ? 'No evaluated text classifier is available.' : 'No evaluated generation classifier ran on this content.'),
    recycled,
    scored('manipulation', manipulation, 'No manipulation measurement applies to this content type.'),
    source,
  ];
}

/** Short, hedged headline for the result card. Never stronger than the assessment. */
export function headlineFor(scan: Pick<ScanDetail, 'assessment' | 'evidence' | 'source_type' | 'simulated'>): string {
  const a: Assessment | null | undefined = scan.assessment;
  if (a === 'signals_detected') {
    const dims = dimensionsFor(scan).filter((d) => d.state === 'flagged');
    const top = dims.sort((x, y) => (y.score ?? 0.5) - (x.score ?? 0.5))[0];
    if (top?.key === 'ai_generation') return 'Signs of AI generation';
    if (top?.key === 'manipulation') return 'Signs of manipulation';
    return 'Signals detected';
  }
  if (a === 'inconclusive') return 'Needs human review';
  if (a === 'no_signals_found') return 'No signals found';
  if (a === 'insufficient_evidence') return 'Can’t be assessed automatically';
  return 'Analyzing…';
}

/** Evidence that explains the result, most relevant first ("Why?"). */
export function indicatorsFor(scan: Pick<ScanDetail, 'evidence'>, max = 3): EvidenceOut[] {
  return [...scan.evidence]
    .sort((a, b) => Number(b.contributes) - Number(a.contributes) || (b.score ?? -1) - (a.score ?? -1))
    .slice(0, max);
}

export const sourceAnalysisLabel: Record<string, string> = {
  image: 'Image Analysis',
  video: 'Video Analysis',
  audio: 'Audio Analysis',
  text: 'Text Analysis',
  page: 'Page Analysis',
};
