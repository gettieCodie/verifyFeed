import type { Assessment, CaseStatus, Resolution, ScanStatus, SourceType } from '@verifyfeed/contracts';
import type { Tone } from '@verifyfeed/design-tokens';
import {
  AlertTriangleIcon,
  AudioLinesIcon,
  CheckCircle2Icon,
  CircleDashedIcon,
  CircleHelpIcon,
  FileTextIcon,
  GlobeIcon,
  ImageIcon,
  type LucideIcon,
  ScanSearchIcon,
  VideoIcon,
} from 'lucide-react';

export interface Meta {
  label: string;
  tone: Tone | 'neutral' | 'primary';
  icon?: LucideIcon;
  description?: string;
}

export const assessmentMeta: Record<Assessment, Meta & { icon: LucideIcon }> = {
  signals_detected: {
    label: 'Signals detected',
    tone: 'signal',
    icon: AlertTriangleIcon,
    description: 'Detectors found patterns associated with manipulation or synthetic generation. Treat with care and verify.',
  },
  inconclusive: {
    label: 'Inconclusive',
    tone: 'caution',
    icon: CircleHelpIcon,
    description: 'The evidence points in different directions or depends on context a human must check.',
  },
  no_signals_found: {
    label: 'No signals found',
    tone: 'clear',
    icon: CheckCircle2Icon,
    description: 'Evaluated detectors found nothing above their thresholds. This does not prove authenticity.',
  },
  insufficient_evidence: {
    label: 'Insufficient evidence',
    tone: 'unknown',
    icon: CircleDashedIcon,
    description: 'No evaluated detector could judge this content. A human review is the right next step.',
  },
};

export const scanStatusMeta: Record<ScanStatus, Meta> = {
  queued: { label: 'Queued', tone: 'neutral' },
  processing: { label: 'Analyzing', tone: 'primary' },
  completed: { label: 'Complete', tone: 'clear' },
  failed: { label: 'Failed', tone: 'signal' },
};

export const caseStatusMeta: Record<CaseStatus, Meta> = {
  open: { label: 'Awaiting review', tone: 'caution' },
  in_review: { label: 'In review', tone: 'primary' },
  resolved: { label: 'Resolved', tone: 'clear' },
};

export const resolutionMeta: Record<Resolution, Meta> = {
  accurate: { label: 'Accurate', tone: 'clear', description: 'The content and its claims hold up.' },
  missing_context: { label: 'Missing context', tone: 'caution', description: 'Real content presented without context that changes its meaning.' },
  misleading: { label: 'Misleading', tone: 'caution', description: 'Framed to give a false impression.' },
  false: { label: 'False', tone: 'signal', description: 'The central claim is not true.' },
  manipulated_media: { label: 'Manipulated media', tone: 'signal', description: 'Edited or generated in a way that misleads.' },
  unverifiable: { label: 'Unverifiable', tone: 'unknown', description: 'Not enough reliable information to decide.' },
};

export const sourceTypeMeta: Record<SourceType, { label: string; icon: LucideIcon }> = {
  image: { label: 'Image', icon: ImageIcon },
  video: { label: 'Video', icon: VideoIcon },
  audio: { label: 'Audio', icon: AudioLinesIcon },
  text: { label: 'Text', icon: FileTextIcon },
  page: { label: 'Page', icon: GlobeIcon },
};

export const evidenceKindLabel: Record<string, string> = {
  classifier: 'Classifier',
  artifact: 'Artifact',
  provenance: 'Provenance',
  context: 'Context',
  measurement: 'Measurement',
};

export const ScanIcon = ScanSearchIcon;
