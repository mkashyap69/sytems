import type { TimeZoneSpec } from './time';

/** FSRS grades. */
export type Grade = 1 | 2 | 3 | 4;
export const Grade = { Again: 1, Hard: 2, Good: 3, Easy: 4 } as const;

export type DailyGoalMinutes = 5 | 10 | 15 | 20;

interface Base {
  /** Client-generated idempotency key. */
  id: string;
  /** Epoch ms when it happened on the client. */
  at: number;
}

export type GameEvent =
  | (Base & { type: 'OnboardingCompleted'; dailyGoalMinutes: DailyGoalMinutes; tz?: TimeZoneSpec })
  | (Base & { type: 'DailyGoalChanged'; dailyGoalMinutes: DailyGoalMinutes })
  | (Base & { type: 'TimezoneChanged'; tz: TimeZoneSpec })
  | (Base & { type: 'WeekendShieldToggled'; enabled: boolean })
  | (Base & { type: 'PlacementCompleted'; worldId: string; chapterId: string })
  | (Base & { type: 'ChapterTestedOut'; chapterId: string; conceptIds: string[] })
  | (Base & { type: 'LevelCompleted'; levelId: string; stars: 1 | 2 | 3; xp: number; conceptIds?: string[]; capstone?: boolean; hard?: boolean })
  | (Base & { type: 'BeatAnswered'; conceptId: string; correct: boolean })
  | (Base & { type: 'ReviewGraded'; cardId: string; conceptId: string; grade: Grade })
  | (Base & { type: 'ConceptApplied'; conceptId: string; context: 'build' | 'incident'; correct: boolean })
  | (Base & { type: 'InterviewScored'; conceptIds: string[]; score: number })
  | (Base & { type: 'SessionStarted' })
  | (Base & { type: 'SessionFinished'; minutes: number })
  | (Base & { type: 'FreezeUsed'; day: string })
  | (Base & { type: 'FreezePurchased' })
  | (Base & { type: 'ShopPurchased'; itemId: string })
  | (Base & { type: 'FreezeEarned'; reason: string });

export type EventType = GameEvent['type'];

export interface FsrsMemory {
  stability: number;
  difficulty: number;
}

export interface DayActivity {
  xp: number;
  minutes: number;
  sessions: number;
  /** Latched: daily goal (XP or session minutes) was met on this day. */
  met: boolean;
  /** Latched: twice the daily goal was met (used for streak repair). */
  doubleMet: boolean;
}

export interface CardState {
  cardId: string;
  conceptId: string;
  fsrs: FsrsMemory | null;
  /** Epoch ms when due. */
  due: number;
  lastReview: number | null;
  reps: number;
  lapses: number;
  /** Successful (not Again) reviews at least one day after the previous review. */
  spacedSuccesses: number;
}

export interface ConceptState {
  conceptId: string;
  taught: boolean;
  testedOut: boolean;
  answers: number;
  correct: number;
  appliedCorrectly: boolean;
  /** Best Boss / Teach Pip rubric score in 0..1, or null. */
  interviewScore: number | null;
}

export interface LevelProgress {
  stars: number;
  xpAwarded: number;
  attempts: number;
  completedAt: number;
  /** Capstone (boss) level. Sticky once seen. */
  capstone?: boolean;
  /** Cleared on Hard Mode at least once. */
  hard?: boolean;
}

export interface PlayerSettings {
  tz: TimeZoneSpec;
  dailyGoalMinutes: DailyGoalMinutes;
  weekendShield: boolean;
  tzChangedAt: number | null;
  onboarded: boolean;
}

export interface PlayerState {
  /** Applied event ids (idempotency). */
  seen: Record<string, true>;
  settings: PlayerSettings;
  xp: number;
  bytes: number;
  freezes: number;
  frozenDays: Record<string, true>;
  milestones: Record<string, true>;
  days: Record<string, DayActivity>;
  levels: Record<string, LevelProgress>;
  testedOutChapters: Record<string, true>;
  placement: { worldId: string; chapterId: string } | null;
  concepts: Record<string, ConceptState>;
  cards: Record<string, CardState>;
  /** Owned cosmetic shop items (itemId). Freezes are counted in `freezes`, not here. */
  inventory: Record<string, true>;
  /** Unlocked achievements: id to the event time (epoch ms) that unlocked it. Derived on replay, never client-minted. */
  achievements: Record<string, number>;
  /** Correct applications by context (feeds achievements). */
  counters: { builds: number; incidents: number };
}

export type MasteryState = 'new' | 'learning' | 'practiced' | 'mastered' | 'interview-ready';
