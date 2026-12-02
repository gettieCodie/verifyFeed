import { demoScenarios, type DemoScenario, type DemoScenarioFile } from '@verifyfeed/contracts';

/** Must stay byte-for-byte equivalent to services/analysis/verifyfeed_analysis/demo.py. */
export function fnv1a32(value: string): number {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(value)) {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export const normalize = (value: string): string => value.trim().toLowerCase();

export function selectScenario(key: string, data: DemoScenarioFile = demoScenarios): DemoScenario {
  const norm = normalize(key);
  for (const scenario of data.scenarios) {
    if (scenario.match.some((token) => norm.includes(token))) return scenario;
  }
  const id = data.fallbackOrder[fnv1a32(norm) % data.fallbackOrder.length];
  const found = data.scenarios.find((s) => s.id === id);
  if (!found) throw new Error(`Demo scenario ${id} missing`);
  return found;
}

export function selectionKey(parts: { source_url?: string | null; text?: string | null; page_url?: string | null; filename?: string | null }): string {
  return [parts.source_url, parts.text, parts.page_url, parts.filename].filter(Boolean).join(' ');
}
