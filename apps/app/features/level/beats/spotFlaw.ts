// Pure: Spot the Flaw. The player taps suspects (buildings, roads or settings), then reveals what was wrong.
// Flaws found count right; decoys and plain wrong taps are wrong picks; flaws never tapped are missed.
import type { FlawTarget, SpotTheFlawBeat } from '@stackopolis/content-schema';

/** A stable key per tappable thing: "node:kitchen", "edge:kitchen>storeroom", "setting:retries". */
export function targetKey(t: FlawTarget): string {
  if ('node' in t) return `node:${t.node}`;
  if ('edge' in t) return `edge:${t.edge.from}>${t.edge.to}`;
  return `setting:${t.setting}`;
}

export interface Suspect {
  key: string;
  kind: 'node' | 'edge' | 'setting';
  /** Plain words for the button. */
  label: string;
}

/** Everything the player can tap in a beat: its buildings, its roads and its settings. */
export function suspectsOf(beat: Pick<SpotTheFlawBeat, 'graph' | 'settings'>): Suspect[] {
  const out: Suspect[] = [];
  const name = (id: string) => beat.graph?.nodes.find((n) => n.id === id)?.plainName ?? id;
  for (const n of beat.graph?.nodes ?? []) out.push({ key: `node:${n.id}`, kind: 'node', label: `${n.plainName} (${n.realName.toLowerCase()})` });
  for (const e of beat.graph?.edges ?? []) out.push({ key: `edge:${e.from}>${e.to}`, kind: 'edge', label: `Road: ${name(e.from)} to ${name(e.to)}` });
  for (const s of beat.settings ?? []) out.push({ key: `setting:${s.id}`, kind: 'setting', label: `${s.label}: ${s.value}` });
  return out;
}

export interface FlawGrade {
  found: string[];
  missed: string[];
  /** Taps that were not a flaw, with the reason to show. */
  wrongPicks: { key: string; explanation: string }[];
  /** Found flaws over all flaws, 0 to 1. */
  score: number;
  /** Every flaw found and nothing wrong tapped. */
  perfect: boolean;
}

export function gradePicks(beat: Pick<SpotTheFlawBeat, 'flaws' | 'decoys'>, picked: ReadonlySet<string>): FlawGrade {
  const flawKeys = new Map(beat.flaws.map((f) => [targetKey(f.target), f.id]));
  const decoys = new Map(beat.decoys.map((d) => [targetKey(d.target), d.explanation]));
  const found: string[] = [];
  const missed: string[] = [];
  for (const f of beat.flaws) (picked.has(targetKey(f.target)) ? found : missed).push(f.id);
  const wrongPicks: FlawGrade['wrongPicks'] = [];
  for (const key of [...picked].sort()) {
    if (flawKeys.has(key)) continue;
    wrongPicks.push({ key, explanation: decoys.get(key) ?? 'Nothing is wrong there. Spotting the real flaws means not crying wolf.' });
  }
  return { found, missed, wrongPicks, score: beat.flaws.length ? found.length / beat.flaws.length : 0, perfect: missed.length === 0 && wrongPicks.length === 0 };
}

/** One scored answer per flaw (right when found) plus one wrong answer per wrong tap. */
export function scoredAnswers(grade: FlawGrade): boolean[] {
  return [...grade.found.map(() => true), ...grade.missed.map(() => false), ...grade.wrongPicks.map(() => false)];
}

export const toggle = (picked: ReadonlySet<string>, key: string): Set<string> => {
  const next = new Set(picked);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
};
