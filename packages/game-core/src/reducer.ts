import type { ConceptState, DayActivity, GameEvent, PlayerState, CardState } from './types';
import { DAY_MS, localDate, diffDays } from './time';
import { ACHIEVEMENTS, awardAchievements, buildAchievementCatalog, type Achievement } from './achievements';
import { applyPurchase } from './shop';
import { fsrsReview } from './fsrs';
import { XP_PER_REVIEW, goalMinutes, goalXp, weekendShieldApplies } from './xp';
import {
  FREEZE_COST_BYTES,
  MAX_FREEZES,
  MILESTONES,
  TZ_CHANGE_COOLDOWN_DAYS,
  countedDays,
  streakAt,
} from './streak';

/** Bytes for finishing a level for the first time. */
export const BYTES_PER_FIRST_COMPLETION = 5;

export function initialState(): PlayerState {
  return {
    seen: {},
    settings: { tz: 0, dailyGoalMinutes: 10, weekendShield: false, tzChangedAt: null, onboarded: false },
    xp: 0,
    bytes: 0,
    freezes: 0,
    frozenDays: {},
    milestones: {},
    days: {},
    levels: {},
    testedOutChapters: {},
    placement: null,
    concepts: {},
    cards: {},
    inventory: {},
    achievements: {},
    counters: { builds: 0, incidents: 0 },
  };
}

const emptyDay = (): DayActivity => ({ xp: 0, minutes: 0, sessions: 0, met: false, doubleMet: false });

function conceptOf(state: PlayerState, id: string): ConceptState {
  return (
    state.concepts[id] ?? {
      conceptId: id,
      taught: false,
      testedOut: false,
      answers: 0,
      correct: 0,
      appliedCorrectly: false,
      interviewScore: null,
    }
  );
}

function enroll(cards: Record<string, CardState>, cardId: string, conceptId: string, at: number): void {
  if (cards[cardId]) return;
  cards[cardId] = {
    cardId,
    conceptId,
    fsrs: null,
    due: at + DAY_MS,
    lastReview: null,
    reps: 0,
    lapses: 0,
    spacedSuccesses: 0,
  };
}

function addActivity(state: PlayerState, at: number, xp: number, minutes: number, sessions: number): PlayerState {
  const s = state.settings;
  const date = localDate(at, s.tz);
  const prev = state.days[date] ?? emptyDay();
  const shield = weekendShieldApplies(date, s.weekendShield);
  const dayXp = prev.xp + xp;
  const dayMin = prev.minutes + minutes;
  const gx = goalXp(s.dailyGoalMinutes, shield);
  const gm = goalMinutes(s.dailyGoalMinutes, shield);
  const day: DayActivity = {
    xp: dayXp,
    minutes: dayMin,
    sessions: prev.sessions + sessions,
    met: prev.met || dayXp >= gx || dayMin >= gm,
    doubleMet: prev.doubleMet || dayXp >= 2 * gx || dayMin >= 2 * gm,
  };
  let next: PlayerState = { ...state, xp: state.xp + xp, days: { ...state.days, [date]: day } };
  next = awardMilestones(next, date);
  return next;
}

function awardMilestones(state: PlayerState, date: string): PlayerState {
  const len = streakAt(state, date, countedDays(state));
  let { bytes, freezes } = state;
  const milestones = { ...state.milestones };
  let changed = false;
  for (const m of MILESTONES) {
    if (len >= m.days && !milestones[String(m.days)]) {
      milestones[String(m.days)] = true;
      bytes += m.bytes;
      freezes = Math.min(MAX_FREEZES, freezes + 1);
      changed = true;
    }
  }
  return changed ? { ...state, bytes, freezes, milestones } : state;
}

/**
 * Apply one event. Events whose id was already applied are ignored (idempotent).
 * Achievements are awarded here, from state, so clients cannot mint them.
 */
export function reduce(state: PlayerState, event: GameEvent): PlayerState {
  return reduceWith({})(state, event);
}

/** `reduce` with options (for example real world sizes). Build it once and reuse it. */
export function reduceWith(options: ReduceOptions): (state: PlayerState, event: GameEvent) => PlayerState {
  const catalog = catalogFor(options);
  return (state, event) => {
    const next = reduceEvent(state, event);
    return next === state ? state : awardAchievements(next, event.at, catalog);
  };
}

/** Optional knobs for reduce and replay. Without them the built-in catalog (default world sizes) is used. */
export interface ReduceOptions {
  /** Achievement catalog to award from. Wins over `worldSizes`. */
  catalog?: readonly Achievement[];
  /** Real level counts per world id (for the "world complete" badges), e.g. { w0: 9, w1: 16 }. */
  worldSizes?: Readonly<Record<string, number>>;
}

const catalogCache = new WeakMap<object, readonly Achievement[]>();
function catalogFor(options: ReduceOptions): readonly Achievement[] {
  if (options.catalog) return options.catalog;
  if (!options.worldSizes) return ACHIEVEMENTS;
  let c = catalogCache.get(options.worldSizes);
  if (!c) catalogCache.set(options.worldSizes, (c = buildAchievementCatalog(options.worldSizes)));
  return c;
}

function reduceEvent(state: PlayerState, event: GameEvent): PlayerState {
  if (state.seen[event.id]) return state;
  const base: PlayerState = { ...state, seen: { ...state.seen, [event.id]: true } };
  const s = base.settings;

  switch (event.type) {
    case 'OnboardingCompleted':
      return {
        ...base,
        settings: {
          ...s,
          onboarded: true,
          dailyGoalMinutes: event.dailyGoalMinutes,
          tz: event.tz ?? s.tz,
          tzChangedAt: event.tz !== undefined ? event.at : s.tzChangedAt,
        },
      };
    case 'DailyGoalChanged':
      return { ...base, settings: { ...s, dailyGoalMinutes: event.dailyGoalMinutes } };
    case 'TimezoneChanged': {
      if (s.tzChangedAt !== null && event.at - s.tzChangedAt < TZ_CHANGE_COOLDOWN_DAYS * DAY_MS) return base;
      return { ...base, settings: { ...s, tz: event.tz, tzChangedAt: event.at } };
    }
    case 'WeekendShieldToggled':
      return { ...base, settings: { ...s, weekendShield: event.enabled } };
    case 'PlacementCompleted':
      return { ...base, placement: { worldId: event.worldId, chapterId: event.chapterId } };
    case 'ChapterTestedOut': {
      const concepts = { ...base.concepts };
      const cards = { ...base.cards };
      for (const id of event.conceptIds) {
        concepts[id] = { ...conceptOf(base, id), taught: true, testedOut: true };
        enroll(cards, id, id, event.at);
      }
      return { ...base, testedOutChapters: { ...base.testedOutChapters, [event.chapterId]: true }, concepts, cards };
    }
    case 'LevelCompleted': {
      const prev = base.levels[event.levelId];
      const awarded = prev ? Math.max(0, event.xp - prev.xpAwarded) : event.xp;
      const concepts = { ...base.concepts };
      const cards = { ...base.cards };
      for (const id of event.conceptIds ?? []) {
        concepts[id] = { ...conceptOf(base, id), taught: true };
        enroll(cards, id, id, event.at);
      }
      const next: PlayerState = {
        ...base,
        bytes: base.bytes + (prev ? 0 : BYTES_PER_FIRST_COMPLETION),
        levels: {
          ...base.levels,
          [event.levelId]: {
            stars: Math.max(prev?.stars ?? 0, event.stars),
            xpAwarded: Math.max(prev?.xpAwarded ?? 0, event.xp),
            attempts: (prev?.attempts ?? 0) + 1,
            completedAt: prev?.completedAt ?? event.at,
            ...(prev?.capstone || event.capstone ? { capstone: true } : {}),
            ...(prev?.hard || event.hard ? { hard: true } : {}),
          },
        },
        concepts,
        cards,
      };
      return addActivity(next, event.at, awarded, 0, 0);
    }
    case 'BeatAnswered': {
      const c = conceptOf(base, event.conceptId);
      return {
        ...base,
        concepts: {
          ...base.concepts,
          [event.conceptId]: {
            ...c,
            taught: true,
            answers: c.answers + 1,
            correct: c.correct + (event.correct ? 1 : 0),
          },
        },
      };
    }
    case 'ReviewGraded': {
      const card: CardState = base.cards[event.cardId] ?? {
        cardId: event.cardId,
        conceptId: event.conceptId,
        fsrs: null,
        due: event.at,
        lastReview: null,
        reps: 0,
        lapses: 0,
        spacedSuccesses: 0,
      };
      const elapsedMs = card.lastReview === null ? 0 : Math.max(0, event.at - card.lastReview);
      const res = fsrsReview(card.fsrs, elapsedMs / DAY_MS, event.grade);
      const spaced = event.grade >= 2 && card.lastReview !== null && elapsedMs >= DAY_MS;
      const updated: CardState = {
        ...card,
        fsrs: res.memory,
        lastReview: event.at,
        due: event.at + res.intervalDays * DAY_MS,
        reps: card.reps + 1,
        lapses: card.lapses + (res.lapse ? 1 : 0),
        spacedSuccesses: card.spacedSuccesses + (spaced || (event.grade >= 2 && card.lastReview === null) ? 1 : 0),
      };
      const next: PlayerState = {
        ...base,
        cards: { ...base.cards, [event.cardId]: updated },
        concepts: { ...base.concepts, [event.conceptId]: { ...conceptOf(base, event.conceptId), taught: true } },
      };
      return addActivity(next, event.at, XP_PER_REVIEW, 0, 0);
    }
    case 'ConceptApplied': {
      const c = conceptOf(base, event.conceptId);
      return {
        ...base,
        concepts: {
          ...base.concepts,
          [event.conceptId]: { ...c, appliedCorrectly: c.appliedCorrectly || event.correct },
        },
        counters: {
          builds: base.counters.builds + (event.correct && event.context === 'build' ? 1 : 0),
          incidents: base.counters.incidents + (event.correct && event.context === 'incident' ? 1 : 0),
        },
      };
    }
    case 'InterviewScored': {
      const concepts = { ...base.concepts };
      for (const id of event.conceptIds) {
        const c = conceptOf(base, id);
        concepts[id] = { ...c, interviewScore: Math.max(c.interviewScore ?? 0, event.score) };
      }
      return { ...base, concepts };
    }
    case 'SessionStarted':
      return base;
    case 'SessionFinished':
      return addActivity(base, event.at, 0, Math.max(0, event.minutes), 1);
    case 'FreezeUsed': {
      const today = localDate(event.at, s.tz);
      if (base.freezes <= 0 || event.day >= today) return base;
      if (countedDays(base).has(event.day)) return base;
      return { ...base, freezes: base.freezes - 1, frozenDays: { ...base.frozenDays, [event.day]: true } };
    }
    case 'FreezePurchased': {
      if (base.bytes < FREEZE_COST_BYTES || base.freezes >= MAX_FREEZES) return base;
      return { ...base, bytes: base.bytes - FREEZE_COST_BYTES, freezes: base.freezes + 1 };
    }
    case 'ShopPurchased':
      return applyPurchase(base, event.itemId);
    case 'FreezeEarned':
      return { ...base, freezes: Math.min(MAX_FREEZES, base.freezes + 1) };
  }
}

/** Deterministic order: by time, then id. */
export function sortEvents(events: readonly GameEvent[]): GameEvent[] {
  return [...events].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Drop duplicate ids (first occurrence wins). */
export function dedupeEvents(events: readonly GameEvent[]): GameEvent[] {
  const seen = new Set<string>();
  const out: GameEvent[] = [];
  for (const e of events) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
  }
  return out;
}

/** Derive PlayerState from an event log. Order- and duplicate-insensitive. */
export function replay(events: readonly GameEvent[], from: PlayerState = initialState(), options: ReduceOptions = {}): PlayerState {
  const step = reduceWith(options);
  return sortEvents(dedupeEvents(events)).reduce((s, e) => step(s, e), from);
}

/** Days between two instants in the player's calendar (for UI copy such as "3 days overdue"). */
export function calendarDaysBetween(state: PlayerState, a: number, b: number): number {
  return diffDays(localDate(a, state.settings.tz), localDate(b, state.settings.tz));
}
