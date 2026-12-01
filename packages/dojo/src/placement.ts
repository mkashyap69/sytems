/** Adaptive placement (docs/02 section 6): 8 to 12 items, step up on correct, down on wrong. */
export interface PlacementItem {
  id: string;
  concept: string;
  /** Index of the item's chapter in curriculum order. */
  position: number;
}
export interface PlacementChapter {
  worldId: string;
  chapterId: string;
}
export interface PlacementOptions {
  minItems: number;
  maxItems: number;
}
export const DEFAULT_PLACEMENT: PlacementOptions = { minItems: 6, maxItems: 10 };

export interface PlacementState {
  items: readonly PlacementItem[];
  chapters: readonly PlacementChapter[];
  options: PlacementOptions;
  /** Where we aim the next item, as a chapter position. Starts mid-curriculum. */
  target: number;
  asked: { itemId: string; position: number; correct: boolean }[];
}

const lastIndex = (s: PlacementState) => Math.max(0, s.chapters.length - 1);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function startPlacement(
  items: readonly PlacementItem[],
  chapters: readonly PlacementChapter[],
  options: Partial<PlacementOptions> = {},
): PlacementState {
  return {
    items,
    chapters,
    options: { ...DEFAULT_PLACEMENT, ...options },
    target: Math.floor((chapters.length - 1) / 2),
    asked: [],
  };
}

export type PlacementStop = "max" | "confident" | "exhausted";
/** Lowest missed position and highest correct position bracket the learner's edge. */
function bracket(s: PlacementState) {
  const wrong = s.asked.filter((a) => !a.correct).map((a) => a.position);
  const right = s.asked.filter((a) => a.correct).map((a) => a.position);
  return { lowWrong: wrong.length ? Math.min(...wrong) : undefined, highRight: right.length ? Math.max(...right) : undefined };
}

export function placementStop(s: PlacementState): PlacementStop | undefined {
  if (s.asked.length >= s.options.maxItems) return "max";
  const askedIds = new Set(s.asked.map((a) => a.itemId));
  if (!s.items.some((i) => !askedIds.has(i.id))) return "exhausted";
  if (s.asked.length >= s.options.minItems) {
    const { lowWrong, highRight } = bracket(s);
    const last = lastIndex(s);
    // Confident: the edge is pinned to within one chapter, or they got everything right up to the end, or everything wrong down to the start.
    if (lowWrong !== undefined && highRight !== undefined && lowWrong - highRight <= 1) return "confident";
    if (lowWrong === undefined && highRight !== undefined && highRight >= last) return "confident";
    if (highRight === undefined && lowWrong !== undefined && lowWrong <= 0) return "confident";
  }
  return undefined;
}

/** The unasked item closest to the target; ties go to the lower position, then the smaller id. */
export function nextPlacementItem(s: PlacementState): PlacementItem | undefined {
  if (placementStop(s)) return undefined;
  const askedIds = new Set(s.asked.map((a) => a.itemId));
  let best: PlacementItem | undefined;
  for (const it of s.items) {
    if (askedIds.has(it.id)) continue;
    if (!best) { best = it; continue; }
    const d = Math.abs(it.position - s.target);
    const bd = Math.abs(best.position - s.target);
    if (d < bd || (d === bd && (it.position < best.position || (it.position === best.position && it.id < best.id)))) best = it;
  }
  return best;
}

export function answerPlacement(s: PlacementState, itemId: string, correct: boolean): PlacementState {
  const item = s.items.find((i) => i.id === itemId);
  if (!item || s.asked.some((a) => a.itemId === itemId)) return s;
  const n = s.asked.length;
  // Big steps first, then smaller: a quarter of the path, halving each answer, never below 1.
  const step = Math.max(1, Math.round((s.chapters.length / 4) / 2 ** n));
  const target = clamp(item.position + (correct ? step : -step), 0, lastIndex(s));
  return { ...s, target, asked: [...s.asked, { itemId, position: item.position, correct }] };
}

export interface PlacementResult extends PlacementChapter {
  position: number;
  stop: PlacementStop | "in-progress";
}
/**
 * Conservative: start at the first chapter where they missed something; with no misses, one past the
 * highest chapter they got right. Nobody skips a detail they did not show they know.
 */
export function recommendStart(s: PlacementState): PlacementResult {
  const { lowWrong, highRight } = bracket(s);
  const last = lastIndex(s);
  let position = 0;
  if (lowWrong !== undefined) position = lowWrong;
  else if (highRight !== undefined) position = Math.min(last, highRight + 1);
  position = clamp(position, 0, last);
  const ch = s.chapters[position] ?? { worldId: "", chapterId: "" };
  return { worldId: ch.worldId, chapterId: ch.chapterId, position, stop: placementStop(s) ?? "in-progress" };
}

/** Build the item pool from gates. World gates need `conceptChapter` to place each question. */
export function placementPool(
  gates: readonly { id: string; world: string; chapter?: string | undefined; questions: readonly { id: string; concept: string }[] }[],
  chapters: readonly PlacementChapter[],
  conceptChapter: Readonly<Record<string, string>> = {},
): PlacementItem[] {
  const out: PlacementItem[] = [];
  for (const g of gates)
    for (const q of g.questions) {
      const chapterId = g.chapter ?? conceptChapter[q.concept];
      const position = chapters.findIndex((c) => c.worldId === g.world && c.chapterId === chapterId);
      if (position >= 0) out.push({ id: `${g.id}/${q.id}`, concept: q.concept, position });
    }
  return out;
}
