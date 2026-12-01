import { readinessBand, type ReadinessBand } from "./sevenDoors";

export type MasteryLabel = "new" | "learning" | "practiced" | "mastered" | "interview-ready";
/** Our own mapping of the mastery states (docs/02 section 7) to credit. */
export const MASTERY_CREDIT: Record<MasteryLabel, number> = { new: 0, learning: 0.25, practiced: 0.5, mastered: 0.8, "interview-ready": 1 };
/** Our own weights: what you know, how you did in interviews, how you drill. Missing parts hand their weight to the rest. */
export const READINESS_WEIGHTS = { mastery: 0.5, interviews: 0.35, drills: 0.15 } as const;

export interface ReadinessInput {
  /** Mastery of the concepts that count, by concept id. */
  mastery: Readonly<Record<string, MasteryLabel>>;
  /** Boss scorecards and mock interviews, scores 0 to 1, optionally per system. */
  interviews: readonly { systemId?: string; score: number }[];
  /** Drill results (Seven Doors, estimation, speed), scores 0 to 1, optionally per system. */
  drills: readonly { systemId?: string; score: number }[];
  /** Concepts each system needs, to compute per-system readiness. */
  systems?: Readonly<Record<string, readonly string[]>>;
}
export interface Readiness {
  readiness: number;
  band: ReadinessBand;
  parts: { mastery: number | undefined; interviews: number | undefined; drills: number | undefined };
}
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

function combine(mastery: number | undefined, interviews: number | undefined, drills: number | undefined): Readiness {
  const parts = { mastery, interviews, drills };
  let w = 0;
  let sum = 0;
  for (const k of ["mastery", "interviews", "drills"] as const) {
    const v = parts[k];
    if (v === undefined) continue;
    w += READINESS_WEIGHTS[k];
    sum += READINESS_WEIGHTS[k] * clamp01(v);
  }
  const readiness = w > 0 ? sum / w : 0;
  return { readiness, band: readinessBand(readiness), parts };
}

/** Best interview score counts: a good run shows what you can do. */
const best = (xs: number[]) => (xs.length ? Math.max(...xs) : undefined);

export function overallReadiness(input: ReadinessInput): Readiness {
  const m = mean(Object.values(input.mastery).map((s) => MASTERY_CREDIT[s]));
  return combine(m, best(input.interviews.map((i) => i.score)), mean(input.drills.map((d) => d.score)));
}

export function systemReadiness(input: ReadinessInput, systemId: string): Readiness {
  const ids = input.systems?.[systemId] ?? [];
  const m = mean(ids.map((id) => MASTERY_CREDIT[input.mastery[id] ?? "new"]));
  return combine(
    m,
    best(input.interviews.filter((i) => i.systemId === systemId).map((i) => i.score)),
    mean(input.drills.filter((d) => d.systemId === systemId).map((d) => d.score)),
  );
}
