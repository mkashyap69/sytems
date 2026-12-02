// Pure view-model helpers for Home, Path and Profile. No React.
import { addDays, allMastery, dueCards, goalXp, levelProgress, levelStatuses, streakAt, streakInfo, weekendShieldApplies, countedDays, type Curriculum, type LevelStatus, type MasteryState, type PlayerState } from '@stackopolis/game-core/core';
import type { GateIndex } from '../gates/gates';
import { t } from '../i18n';

export interface HomeSummary {
  streak: number;
  /** Streak is waiting on a repair: `streak` is the old number, not zero. */
  repair: { oldStreak: number; xpNeeded: number } | null;
  /** Alive but today's goal is not done yet. */
  notDoneToday: boolean;
  todayDone: boolean;
  todayXp: number;
  goalXp: number;
  /** 0..1 */
  goalFraction: number;
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpForNext: number;
  dueCount: number;
  nextLevelId: string | null;
}

/** The first unlocked level in curriculum order. `never` lists levels a tested-out chapter does not skip (capstones, bosses). */
export function nextLevelId(curriculum: Curriculum, state: PlayerState, never: ReadonlySet<string> = new Set()): string | null {
  const st = levelStatuses(curriculum, state, never);
  for (const w of curriculum) for (const ch of w.chapters) for (const l of ch.levels) if (st[l.id] === 'unlocked') return l.id;
  return null;
}

export function homeSummary(curriculum: Curriculum, state: PlayerState, now: number, never: ReadonlySet<string> = new Set()): HomeSummary {
  const info = streakInfo(state, now);
  const goal = goalXp(state.settings.dailyGoalMinutes, weekendShieldApplies(info.today, state.settings.weekendShield));
  const todayXp = state.days[info.today]?.xp ?? 0;
  const lp = levelProgress(state.xp);
  const repair = info.repair
    ? { oldStreak: streakAt(state, addDays(info.today, -2), countedDays(state)), xpNeeded: info.repair.xpNeeded }
    : null;
  return {
    streak: repair ? repair.oldStreak : info.current,
    repair,
    notDoneToday: info.atRisk,
    todayDone: info.todayDone,
    todayXp,
    goalXp: goal,
    goalFraction: info.todayDone ? 1 : Math.min(1, goal === 0 ? 1 : todayXp / goal),
    xp: state.xp,
    level: lp.level,
    xpIntoLevel: lp.xpIntoLevel,
    xpForNext: lp.xpForNext,
    dueCount: dueCards(state, now).length,
    nextLevelId: nextLevelId(curriculum, state, never),
  };
}

export interface PathLevel {
  id: string;
  title: string;
  status: LevelStatus;
  stars: number;
}
export interface PathChapter {
  id: string;
  title: string;
  /** The chapter's Fast-Track Gate, if it has one, and whether it is already passed. */
  gateId?: string;
  testedOut: boolean;
  done: number;
  total: number;
  levels: PathLevel[];
}
export interface PathWorld {
  id: string;
  title: string;
  /** The world-wide Fast-Track Gate, if there is one. */
  gateId?: string;
  testedOut: boolean;
  open: boolean;
  chapters: PathChapter[];
}

export function pathView(
  curriculum: Curriculum,
  state: PlayerState,
  titles: { world: (id: string) => string; chapter: (worldId: string, id: string) => string; level: (id: string) => string },
  extras: { never?: ReadonlySet<string>; gates?: GateIndex } = {},
): PathWorld[] {
  const st = levelStatuses(curriculum, state, extras.never ?? new Set());
  return curriculum.map((w) => {
    const worldGate = extras.gates?.world[w.id];
    const chapters = w.chapters.map((ch) => {
      const gateId = extras.gates?.chapter[`${w.id}/${ch.id}`];
      return {
        id: ch.id,
        title: titles.chapter(w.id, ch.id),
        ...(gateId ? { gateId } : {}),
        testedOut: !!state.testedOutChapters[ch.id],
        done: ch.levels.filter((l) => st[l.id] === 'completed' || st[l.id] === 'tested-out').length,
        total: ch.levels.length,
        levels: ch.levels.map((l) => ({
          id: l.id,
          title: titles.level(l.id),
          status: st[l.id] ?? 'locked',
          stars: state.levels[l.id]?.stars ?? 0,
        })),
      };
    });
    const first = chapters[0]?.levels[0];
    return {
      id: w.id,
      title: titles.world(w.id),
      ...(worldGate ? { gateId: worldGate } : {}),
      testedOut: w.chapters.length > 0 && w.chapters.every((c) => !!state.testedOutChapters[c.id]),
      open: !!first && first.status !== 'locked',
      chapters,
    };
  });
}

export const MASTERY_ORDER: readonly MasteryState[] = ['new', 'learning', 'practiced', 'mastered', 'interview-ready'];
// Getters, so the label follows the active language each time it is read (these tables are built once at import).
export const MASTERY_LABEL: Record<MasteryState, string> = {
  get new() { return t('common.mastery.new'); },
  get learning() { return t('common.mastery.learning'); },
  get practiced() { return t('common.mastery.practiced'); },
  get mastered() { return t('common.mastery.mastered'); },
  get 'interview-ready'() { return t('common.mastery.interviewReady'); },
};

export interface MasteryRow {
  conceptId: string;
  title: string;
  state: MasteryState;
}

/** Every known concept (taught or not), most advanced first, then by title. */
export function masteryRows(state: PlayerState, allConcepts: readonly { id: string; title: string }[]): MasteryRow[] {
  const m = allMastery(state);
  return allConcepts
    .map((c) => ({ conceptId: c.id, title: c.title, state: m[c.id] ?? ('new' as MasteryState) }))
    .sort((a, b) => MASTERY_ORDER.indexOf(b.state) - MASTERY_ORDER.indexOf(a.state) || a.title.localeCompare(b.title));
}

export function masteryCounts(rows: readonly MasteryRow[]): Record<MasteryState, number> {
  const out: Record<MasteryState, number> = { new: 0, learning: 0, practiced: 0, mastered: 0, 'interview-ready': 0 };
  for (const r of rows) out[r.state]++;
  return out;
}

export const GOAL_CHOICES = [
  { minutes: 5, get label() { return t('common.goal.casual'); }, get detail() { return t('common.goal.minutes', { n: 5 }); } },
  { minutes: 10, get label() { return t('common.goal.regular'); }, get detail() { return t('common.goal.minutes', { n: 10 }); } },
  { minutes: 15, get label() { return t('common.goal.serious'); }, get detail() { return t('common.goal.minutes', { n: 15 }); } },
  { minutes: 20, get label() { return t('common.goal.intense'); }, get detail() { return t('common.goal.minutes', { n: 20 }); } },
] as const;
