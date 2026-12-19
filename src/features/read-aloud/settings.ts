// Read-aloud choices that are remembered between pages: speed and voice.
// Like everything else AdaptLens stores, they are sanitised on read, so a
// damaged or hand-edited value can never reach speechSynthesis.

export interface ReadAloudSettings {
  /** Speaking rate; 1 is the voice's normal speed. */
  rate: number;
  /** Voice pitch; 1 is the voice's normal pitch. Lower sounds deeper. */
  pitch: number;
  /** voiceURI of the chosen on-device voice, or null for "pick one for this page". */
  voiceURI: string | null;
}

/** Offered in the speed menu. Slower than 0.5 or faster than 2 is hard to follow. */
export const READ_ALOUD_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

/**
 * Offered in the pitch menu. The Web Speech API allows 0–2, but beyond about
 * ±50 % most voices sound distorted and get harder to understand.
 */
export const READ_ALOUD_PITCHES = [0.5, 0.75, 1, 1.25, 1.5] as const;

export const DEFAULT_READ_ALOUD: ReadAloudSettings = { rate: 1, pitch: 1, voiceURI: null };

/** Accepts only a known rate and a short string voice id; anything else becomes the default. */
export function sanitiseReadAloud(value: unknown): ReadAloudSettings {
  if (typeof value !== 'object' || value === null) return { ...DEFAULT_READ_ALOUD };
  const raw = value as Record<string, unknown>;
  const rate = READ_ALOUD_RATES.find((allowed) => allowed === raw.rate) ?? DEFAULT_READ_ALOUD.rate;
  const pitch = READ_ALOUD_PITCHES.find((allowed) => allowed === raw.pitch) ?? DEFAULT_READ_ALOUD.pitch;
  const voiceURI =
    typeof raw.voiceURI === 'string' && raw.voiceURI.length > 0 && raw.voiceURI.length <= 500
      ? raw.voiceURI
      : null;
  return { rate, pitch, voiceURI };
}

/** "1.25×" for the speed menu. */
export function rateLabel(rate: number): string {
  return `${rate}×`;
}

/** Plain words for the pitch menu. */
export function pitchLabel(pitch: number): string {
  if (pitch === 1) return 'Normal';
  const percent = Math.round(Math.abs(pitch - 1) * 100);
  return pitch < 1 ? `Lower (−${percent} %)` : `Higher (+${percent} %)`;
}
