import { z } from 'zod';
import type { GameEvent, EventType } from '@stackopolis/game-core';

export const MAX_BATCH = 200;
export const MAX_FUTURE_MS = 48 * 3_600_000;
export const MAX_AGE_MS = 30 * 86_400_000;

/**
 * Event types the server issues itself. FreezeEarned is granted by streak milestones inside
 * the game-core reducer (docs/01: freezes are earned or bought with Bytes), so a client
 * must not be able to mint one.
 */
export const SERVER_ONLY_TYPES: readonly EventType[] = ['FreezeEarned'];

const tz = z.union([z.string().min(1).max(64), z.number().int().min(-840).max(840)]);
const goal = z.union([z.literal(5), z.literal(10), z.literal(15), z.literal(20)]);
const str = z.string().min(1).max(128);
const ids = z.array(str).max(100);
const base = { id: z.string().uuid(), at: z.number().int().nonnegative() };

export const gameEventSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('OnboardingCompleted'), dailyGoalMinutes: goal, tz: tz.optional() }),
  z.object({ ...base, type: z.literal('DailyGoalChanged'), dailyGoalMinutes: goal }),
  z.object({ ...base, type: z.literal('TimezoneChanged'), tz }),
  z.object({ ...base, type: z.literal('WeekendShieldToggled'), enabled: z.boolean() }),
  z.object({ ...base, type: z.literal('PlacementCompleted'), worldId: str, chapterId: str }),
  z.object({ ...base, type: z.literal('ChapterTestedOut'), chapterId: str, conceptIds: ids }),
  z.object({
    ...base,
    type: z.literal('LevelCompleted'),
    levelId: str,
    stars: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    xp: z.number().int().min(0).max(10_000),
    conceptIds: ids.optional(),
    capstone: z.boolean().optional(),
    hard: z.boolean().optional(),
  }),
  z.object({ ...base, type: z.literal('BeatAnswered'), conceptId: str, correct: z.boolean() }),
  z.object({
    ...base,
    type: z.literal('ReviewGraded'),
    cardId: str,
    conceptId: str,
    grade: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  }),
  z.object({
    ...base,
    type: z.literal('ConceptApplied'),
    conceptId: str,
    context: z.enum(['build', 'incident']),
    correct: z.boolean(),
  }),
  z.object({ ...base, type: z.literal('InterviewScored'), conceptIds: ids, score: z.number().min(0).max(1) }),
  z.object({ ...base, type: z.literal('SessionStarted') }),
  z.object({ ...base, type: z.literal('SessionFinished'), minutes: z.number().min(0).max(600) }),
  z.object({ ...base, type: z.literal('FreezeUsed'), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.object({ ...base, type: z.literal('FreezePurchased') }),
  z.object({ ...base, type: z.literal('ShopPurchased'), itemId: str }),
  z.object({ ...base, type: z.literal('FreezeEarned'), reason: str }),
]);

// Compile-time check that the schema output is assignable to game-core's GameEvent.
type Parsed = z.infer<typeof gameEventSchema>;
export const _typeCheck = (e: Parsed): GameEvent => e;

export const syncRequestSchema = z.object({ events: z.array(z.unknown()) });
