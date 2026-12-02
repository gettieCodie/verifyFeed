/** Motion and layout tokens shared by JS (Motion for React) and CSS. */
export const motionTokens = {
  spring: { type: 'spring', stiffness: 380, damping: 32, mass: 0.8 },
  gentle: { type: 'spring', stiffness: 200, damping: 26 },
  fade: { duration: 0.18, ease: [0.2, 0, 0, 1] },
} as const;

export const layout = {
  popupWidth: 380,
  popupMinHeight: 520,
  sidePanelMinWidth: 320,
} as const;

/** Tone names map to CSS colour tokens (text-signal, bg-signal-soft, …). */
export type Tone = 'signal' | 'caution' | 'clear' | 'unknown' | 'simulated';

/** Brand palette (also in tokens.css). */
export const brand = {
  white: '#FFFFFF',
  offWhite: '#F8FBFF',
  navy: '#0B1026',
  body: '#52637A',
  border: '#E5EDF7',
  grid: '#EAF1FA',
  electric: '#33CCFF',
  sky: '#2699E6',
  royal: '#1A66CC',
  deep: '#0D33B3',
  midnight: '#000099',
  paleBlue: '#EAF3FE',
} as const;
