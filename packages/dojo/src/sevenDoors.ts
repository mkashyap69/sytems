import type { DojoDrill } from "@stackopolis/content-schema";

/** Boss rubric levels per door (docs/02 section 10.3), each scored 0 to 3. */
export type RubricLevel = 0 | 1 | 2 | 3;
export const RUBRIC_LABELS: Record<RubricLevel, string> = { 0: "Skipped", 1: "Partial", 2: "Solid", 3: "Strong" };
/** Interview-Ready needs 80% (docs/02 section 7). The other band edges are our own, to be tuned. */
export const READY_THRESHOLD = 0.8;
export type ReadinessBand = "just-starting" | "warming-up" | "getting-ready" | "interview-ready";
export function readinessBand(readiness: number): ReadinessBand {
  if (readiness >= READY_THRESHOLD) return "interview-ready";
  if (readiness >= 0.6) return "getting-ready";
  if (readiness >= 0.4) return "warming-up";
  return "just-starting";
}
export const BAND_LABELS: Record<ReadinessBand, string> = {
  "just-starting": "Just starting",
  "warming-up": "Warming up",
  "getting-ready": "Getting ready",
  "interview-ready": "Interview-ready",
};

/** Share of checklist weight needed for rubric level 1, 2 and 3. */
export const RUBRIC_CUTS = [0.15, 0.5, 0.85] as const;

export interface DoorScore {
  door: number;
  name: string;
  /** Weighted share of the checklist ticked, 0 to 1. */
  score: number;
  rubric: RubricLevel;
  label: string;
  missing: { id: string; text: string; weight: number; mustHave: boolean }[];
  feedback: string;
}
export interface DrillScore {
  doors: DoorScore[];
  /** Sum of rubric levels over 21. */
  readiness: number;
  band: ReadinessBand;
  /** The three weakest doors with their biggest missed items. */
  improvements: { door: number; name: string; text: string }[];
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function scoreDoor(door: DojoDrill["doors"][number], checked: Iterable<string>): DoorScore {
  const set = new Set(checked);
  let total = 0;
  let got = 0;
  const missing: DoorScore["missing"] = [];
  for (const c of door.checklist) {
    total += c.weight;
    if (set.has(c.id)) got += c.weight;
    else missing.push({ id: c.id, text: c.text, weight: c.weight, mustHave: !!c.mustHave });
  }
  missing.sort((a, b) => Number(b.mustHave) - Number(a.mustHave) || b.weight - a.weight || a.id.localeCompare(b.id));
  const score = total > 0 ? clamp01(got / total) : 0;
  let rubric: RubricLevel = score >= RUBRIC_CUTS[2] ? 3 : score >= RUBRIC_CUTS[1] ? 2 : score >= RUBRIC_CUTS[0] ? 1 : 0;
  // A missed must-have caps the door at Solid: strong answers cover the essentials.
  if (rubric === 3 && missing.some((m) => m.mustHave)) rubric = 2;
  const feedback =
    missing.length === 0
      ? `${door.name}: everything on the list was covered.`
      : `${door.name}: ${RUBRIC_LABELS[rubric].toLowerCase()}. Next time also cover: ${missing.slice(0, 2).map((m) => m.text).join("; ")}.`;
  return { door: door.door, name: door.name, score, rubric, label: RUBRIC_LABELS[rubric], missing, feedback };
}

/** `checked` maps door number to the checklist ids the player ticked. Doors not in the map count as skipped. */
export function scoreDrill(drill: DojoDrill, checked: Readonly<Record<number, readonly string[]>>): DrillScore {
  const doors = drill.doors.map((d) => scoreDoor(d, checked[d.door] ?? []));
  const readiness = doors.reduce((s, d) => s + d.rubric, 0) / (3 * doors.length);
  const improvements = [...doors]
    .sort((a, b) => a.rubric - b.rubric || a.score - b.score || a.door - b.door)
    .filter((d) => d.missing.length > 0)
    .slice(0, 3)
    .map((d) => ({ door: d.door, name: d.name, text: d.missing[0]!.text }));
  return { doors, readiness, band: readinessBand(readiness), improvements };
}
