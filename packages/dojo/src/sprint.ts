// Pure: the Interview Sprint scheduler (docs/01 section 8, docs/05 phase 3). A focused plan of 7, 14 or 30 days that ends on the
// interview date. Same input, same plan: no clock, no randomness. Dates are "YYYY-MM-DD" local days; the caller supplies today.
//
// Rules (also described in docs/05-roadmap.md):
//  1. The plan covers the last `length` days up to and including the target date. If today is later than that start, it starts
//     today and is shorter (a compressed plan). If the start is still ahead, status is "upcoming" and the days are still listed.
//  2. Phases: build (concepts first), sharpen (drills and mock interviews), taper (the day before: light), interview (last day).
//     Build takes the first 60% of the days before the taper, sharpen the rest.
//  3. Weak concepts: every concept below "mastered", weakest first (ties by id). Build days take 1 to 3 each so the whole list is
//     covered once; sharpen days take 1, cycling through the list again. Taper and interview days take none.
//  4. Every day except the interview day has Morning Rounds (8 cards; 5 on the taper day). The interview day has 4 cards and rest.
//  5. One practice item per non-final day: the weakest system first (untried counts as 0), rotating through the systems.
//     Mock interviews with Wren replace the drill on every third sharpen day and on the taper day, when they are available.
//  6. Gate attempts (where a gate is open): the gate covering the most weak concepts goes on the third day, then every third day,
//     one per day, never on the taper or interview day. Plans shorter than 5 days have none.
//  7. A day never has more than 5 tasks.

export const SPRINT_LENGTHS = [7, 14, 30] as const;
export type SprintLength = (typeof SPRINT_LENGTHS)[number];
export type SprintPhase = 'build' | 'sharpen' | 'taper' | 'interview';
export type SprintMastery = 'new' | 'learning' | 'practiced' | 'mastered' | 'interview-ready';

export const MASTERED_CREDIT = 0.8;
const CREDIT: Record<SprintMastery, number> = { new: 0, learning: 0.25, practiced: 0.5, mastered: 0.8, 'interview-ready': 1 };
export const ROUNDS_COUNT = 8;
export const TASK_MINUTES = { rounds: 5, concept: 8, drill: 15, ai: 20, gate: 10, rest: 0 } as const;
const MAX_TASKS_PER_DAY = 5;

export interface SprintSystem {
  id: string;
  /** Concept ids the system needs. */
  concepts: readonly string[];
  /** Readiness on this system, 0 to 1, or null when never tried. */
  readiness: number | null;
}
export interface SprintGate {
  id: string;
  concepts: readonly string[];
}
export interface SprintInput {
  today: string;
  targetDate: string;
  length: SprintLength;
  mastery: Readonly<Record<string, SprintMastery>>;
  systems: readonly SprintSystem[];
  /** Gates still open (not tested out). */
  gates: readonly SprintGate[];
  /** Mock interviews with Wren can run (the player has the plan and an account). */
  aiAvailable: boolean;
  /** A level to replay for a concept, if any. */
  levelOfConcept?: Readonly<Record<string, string>>;
}

export type SprintTask =
  | { kind: 'rounds'; count: number; minutes: number }
  | { kind: 'concept'; conceptId: string; levelId?: string; minutes: number }
  | { kind: 'drill'; systemId: string; minutes: number }
  | { kind: 'ai'; systemId: string; minutes: number }
  | { kind: 'gate'; gateId: string; minutes: number }
  | { kind: 'rest'; minutes: number };

export interface SprintDay {
  date: string;
  /** 1-based day number inside the plan. */
  number: number;
  /** Days from this day to the interview (0 on the interview day). */
  daysToGo: number;
  phase: SprintPhase;
  tasks: SprintTask[];
  minutes: number;
}
export type SprintStatus = 'upcoming' | 'active' | 'expired' | 'invalid';
export interface SprintPlan {
  status: SprintStatus;
  startDate: string;
  targetDate: string;
  length: SprintLength;
  /** Days from today to the interview (negative once it has passed). */
  countdown: number;
  days: SprintDay[];
  /** Weak concepts, weakest first. */
  weakConcepts: string[];
}

// Calendar arithmetic on "YYYY-MM-DD" (no timezone involved).
const DAY = 86_400_000;
const utc = (d: string): number => {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, day);
};
export const sprintAddDays = (d: string, n: number): string => new Date(utc(d) + n * DAY).toISOString().slice(0, 10);
export const sprintDiffDays = (a: string, b: string): number => Math.round((utc(b) - utc(a)) / DAY);
export const isSprintDate = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(utc(s)) && sprintAddDays(s, 0) === s;

export function weakConcepts(mastery: Readonly<Record<string, SprintMastery>>): string[] {
  return Object.entries(mastery)
    .filter(([, m]) => CREDIT[m] < MASTERED_CREDIT)
    .sort((a, b) => CREDIT[a[1]] - CREDIT[b[1]] || (a[0] < b[0] ? -1 : 1))
    .map(([id]) => id);
}

const task = {
  rounds: (count: number): SprintTask => ({ kind: 'rounds', count, minutes: TASK_MINUTES.rounds }),
  concept: (conceptId: string, levelId: string | undefined): SprintTask => ({ kind: 'concept', conceptId, ...(levelId ? { levelId } : {}), minutes: TASK_MINUTES.concept }),
};

export function planSprint(input: SprintInput): SprintPlan {
  const { today, targetDate, length } = input;
  const base = { startDate: today, targetDate, length, days: [] as SprintDay[], weakConcepts: [] as string[] };
  if (!isSprintDate(today) || !isSprintDate(targetDate) || !SPRINT_LENGTHS.includes(length)) return { ...base, status: 'invalid', countdown: 0 };
  const countdown = sprintDiffDays(today, targetDate);
  if (countdown < 0) return { ...base, status: 'expired', countdown };

  const windowStart = sprintAddDays(targetDate, -(length - 1));
  const startDate = sprintDiffDays(windowStart, today) > 0 ? today : windowStart;
  const n = sprintDiffDays(startDate, targetDate) + 1;
  const weak = weakConcepts(input.mastery);

  const preTaper = Math.max(0, n - (n >= 3 ? 2 : 1)); // days before the taper day
  const buildDays = n >= 3 ? Math.max(1, Math.round(preTaper * 0.6)) : preTaper;
  const phaseOf = (i: number): SprintPhase => (i === n - 1 ? 'interview' : n >= 3 && i === n - 2 ? 'taper' : i < buildDays ? 'build' : 'sharpen');

  const perBuildDay = weak.length === 0 ? 0 : Math.min(3, Math.max(1, Math.ceil(weak.length / Math.max(1, buildDays))));
  let cursor = 0;
  const nextConcept = (): string | null => (weak.length === 0 ? null : weak[cursor++ % weak.length]!);

  // Systems, weakest first; the practice rotation walks this list.
  const systems = [...input.systems].sort((a, b) => (a.readiness ?? 0) - (b.readiness ?? 0) || (a.id < b.id ? -1 : 1));
  let practice = 0;
  let sharpenSeen = 0;

  // Gates: most weak concepts covered first.
  const weakSet = new Set(weak);
  const gates = input.gates
    .map((g) => ({ g, hit: g.concepts.filter((c) => weakSet.has(c)).length }))
    .sort((a, b) => b.hit - a.hit || (a.g.id < b.g.id ? -1 : 1))
    .map((x) => x.g);
  const gateDays = new Map<number, string>();
  if (n >= 5) {
    let k = 0;
    for (let i = 2; i < n - 2 && k < gates.length; i += 3) gateDays.set(i, gates[k++]!.id);
  }

  const days: SprintDay[] = [];
  for (let i = 0; i < n; i++) {
    const phase = phaseOf(i);
    const tasks: SprintTask[] = [];
    if (phase === 'interview') {
      tasks.push(task.rounds(4), { kind: 'rest', minutes: 0 });
    } else {
      tasks.push(task.rounds(phase === 'taper' ? 5 : ROUNDS_COUNT));
      const perDay = phase === 'build' ? perBuildDay : phase === 'sharpen' ? Math.min(1, weak.length) : 0;
      for (let k = 0; k < perDay; k++) {
        const c = nextConcept();
        if (c) tasks.push(task.concept(c, input.levelOfConcept?.[c]));
      }
      const sys = systems.length ? systems[practice++ % systems.length]! : null;
      if (sys) {
        if (phase === 'sharpen') sharpenSeen++;
        const wantAi = input.aiAvailable && (phase === 'taper' || (phase === 'sharpen' && sharpenSeen % 3 === 0));
        tasks.push(wantAi ? { kind: 'ai', systemId: sys.id, minutes: TASK_MINUTES.ai } : { kind: 'drill', systemId: sys.id, minutes: TASK_MINUTES.drill });
      }
      const gate = gateDays.get(i);
      if (gate && phase !== 'taper') tasks.push({ kind: 'gate', gateId: gate, minutes: TASK_MINUTES.gate });
    }
    const kept = tasks.slice(0, MAX_TASKS_PER_DAY);
    days.push({ date: sprintAddDays(startDate, i), number: i + 1, daysToGo: n - 1 - i, phase, tasks: kept, minutes: kept.reduce((s, t) => s + t.minutes, 0) });
  }
  return { status: countdown > 0 && sprintDiffDays(today, startDate) > 0 ? 'upcoming' : 'active', startDate, targetDate, length, countdown, days, weakConcepts: weak };
}

/** The day to show today: the day for `today`, or the first day when the plan has not begun. Null when the plan is over or invalid. */
export function dayFor(plan: SprintPlan, today: string): SprintDay | null {
  if (plan.status === 'expired' || plan.status === 'invalid') return null;
  return plan.days.find((d) => d.date === today) ?? (plan.status === 'upcoming' ? (plan.days[0] ?? null) : null);
}

// What the player actually did, taken from the event log by the app (so progress is recorded by the existing events).
export interface SprintActivity {
  day: string;
  kind: 'rounds' | 'concept' | 'drill' | 'ai' | 'gate';
  /** Concept id, system id or gate id; none for rounds. */
  ref?: string;
}

export function taskDone(t: SprintTask, day: string, activity: readonly SprintActivity[]): boolean {
  if (t.kind === 'rest') return true;
  const ref = t.kind === 'concept' ? t.conceptId : t.kind === 'drill' || t.kind === 'ai' ? t.systemId : t.kind === 'gate' ? t.gateId : undefined;
  return activity.some((a) => a.day === day && a.kind === t.kind && (ref === undefined || a.ref === ref));
}

export interface SprintProgress {
  /** Per day, which tasks are done. */
  done: boolean[][];
  /** Days (up to and including today) with every task done. */
  completeDays: number;
  /** Tasks done out of all tasks in days up to and including today. */
  tasksDone: number;
  tasksDue: number;
}

export function sprintProgress(plan: SprintPlan, today: string, activity: readonly SprintActivity[]): SprintProgress {
  const done = plan.days.map((d) => d.tasks.map((t) => taskDone(t, d.date, activity)));
  let completeDays = 0;
  let tasksDone = 0;
  let tasksDue = 0;
  plan.days.forEach((d, i) => {
    if (d.date > today) return;
    const flags = done[i]!;
    tasksDue += flags.length;
    tasksDone += flags.filter(Boolean).length;
    if (flags.every(Boolean)) completeDays++;
  });
  return { done, completeDays, tasksDone, tasksDue };
}

// Readiness trend: one snapshot per day, kept by the app.
export interface ReadinessPoint {
  date: string;
  readiness: number;
}
export const MAX_SNAPSHOTS = 60;

/** Adds or replaces the snapshot for a day; keeps the list sorted and bounded. */
export function recordSnapshot(history: readonly ReadinessPoint[], date: string, readiness: number): ReadinessPoint[] {
  const r = Math.min(1, Math.max(0, readiness));
  const rest = history.filter((p) => p.date !== date);
  return [...rest, { date, readiness: r }].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-MAX_SNAPSHOTS);
}

export interface ReadinessTrend {
  direction: 'up' | 'down' | 'flat' | 'none';
  /** Change in readiness (0 to 1 scale) from the first snapshot on or after `since` to the latest one. */
  delta: number;
  first: number | null;
  latest: number | null;
}
export function readinessTrend(history: readonly ReadinessPoint[], since?: string): ReadinessTrend {
  const pts = history.filter((p) => since === undefined || p.date >= since);
  if (pts.length === 0) return { direction: 'none', delta: 0, first: null, latest: null };
  const first = pts[0]!.readiness;
  const latest = pts[pts.length - 1]!.readiness;
  const delta = latest - first;
  return { direction: pts.length < 2 ? 'none' : delta > 0.005 ? 'up' : delta < -0.005 ? 'down' : 'flat', delta, first, latest };
}
