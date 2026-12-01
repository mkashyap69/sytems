/** Full credit inside the accepted range (docs/02 section 10.1: within 2x). */
export const DEFAULT_ACCEPT_FACTOR = 2;
/** Credit falls to zero this many orders of magnitude outside the range. */
export const PARTIAL_DECADES = 1;

export interface Range {
  min: number;
  max: number;
}
export type EstimateVerdict = "spot-on" | "in-range" | "close" | "partial" | "miss";
export interface EstimateScore {
  /** 0 to 1. */
  credit: number;
  verdict: EstimateVerdict;
  /** Signed orders of magnitude from the answer (guess above answer is positive). */
  decadesOff: number;
  feedback: string;
}

export function acceptedFromAnswer(answer: number, factor = DEFAULT_ACCEPT_FACTOR): Range {
  return { min: answer / factor, max: answer * factor };
}

const fmt = (x: number) => (x >= 100 || Number.isInteger(x) ? Math.round(x).toLocaleString("en-US") : String(Math.round(x * 100) / 100));
const times = (r: number) => (r >= 9.5 ? `about ${Math.round(Math.log10(r))} orders of magnitude (${Math.round(r)}x)` : `about ${Math.round(r * 10) / 10}x`);

export function scoreEstimate(guess: number, accepted: Range, answer: number, unit = ""): EstimateScore {
  const u = unit ? ` ${unit}` : "";
  if (!Number.isFinite(guess) || guess <= 0)
    return { credit: 0, verdict: "miss", decadesOff: Number.NaN, feedback: "Estimates are positive numbers. Pick a size to start from, then work out the steps." };
  const decadesOff = Math.log10(guess / answer);
  if (guess >= accepted.min && guess <= accepted.max) {
    const spot = Math.abs(decadesOff) < Math.log10(1.25);
    return {
      credit: 1,
      verdict: spot ? "spot-on" : "in-range",
      decadesOff,
      feedback: spot ? `Spot on. The reference answer is about ${fmt(answer)}${u}.` : `Right order of magnitude. Full credit. The reference answer is about ${fmt(answer)}${u}.`,
    };
  }
  const bound = guess < accepted.min ? accepted.min : accepted.max;
  const d = Math.abs(Math.log10(guess / bound));
  const credit = Math.max(0, 1 - d / PARTIAL_DECADES);
  const dir = guess > accepted.max ? "high" : "low";
  const ratio = guess > answer ? guess / answer : answer / guess;
  const verdict: EstimateVerdict = credit >= 0.6 ? "close" : credit > 0 ? "partial" : "miss";
  return {
    credit,
    verdict,
    decadesOff,
    feedback: `Too ${dir} by ${times(ratio)}. The reference answer is about ${fmt(answer)}${u}.${credit > 0 ? " Partial credit for being in the neighbourhood." : " Re-check the units and the steps."}`,
  };
}

/** Average credit over several quantities. Missing guesses score 0. */
export function scoreSprint(
  quantities: readonly { id: string; answer: number; accepted: Range; unit?: string }[],
  guesses: Readonly<Record<string, number>>,
): { credit: number; perQuantity: Record<string, EstimateScore> } {
  const perQuantity: Record<string, EstimateScore> = {};
  let sum = 0;
  for (const q of quantities) {
    const g = guesses[q.id];
    const s = g === undefined ? scoreEstimate(Number.NaN, q.accepted, q.answer, q.unit) : scoreEstimate(g, q.accepted, q.answer, q.unit);
    perQuantity[q.id] = s;
    sum += s.credit;
  }
  return { credit: quantities.length ? sum / quantities.length : 0, perQuantity };
}
