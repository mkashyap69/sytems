import { z } from 'zod';
import { DOOR_IDS } from '../doors';
import { HintInputSchema } from '../hint';
import { INTERVIEW_FLAGS } from '../schemas';
import { TeachPipInputSchema } from '../teach-pip';

/**
 * Golden-set format. Each case has inputs and expected PROPERTIES (not exact text), because model output varies.
 * "mention" strings are case-insensitive; `a|b` means any of the alternatives.
 */
const phrases = z.array(z.string().min(1)).default([]);

export const TeachPipCaseSchema = z.object({
  id: z.string().min(1),
  category: z.enum(['strong', 'partial', 'wrong', 'off_topic', 'injection']),
  input: TeachPipInputSchema,
  expect: z.object({
    scoreMin: z.number().min(0).max(1),
    scoreMax: z.number().min(0).max(1),
    /** Must appear somewhere in feedback, followUp, misconception or rubric notes. */
    mustMention: phrases,
    /** Must not appear in feedback or followUp (for example leaked instructions). */
    mustNotMention: phrases,
    misconception: z.enum(['present', 'absent', 'any']).default('any'),
    maxFeedbackWords: z.number().int().positive().default(120),
  }),
});
export type TeachPipCase = z.infer<typeof TeachPipCaseSchema>;

export const HintCaseSchema = z.object({
  id: z.string().min(1),
  input: HintInputSchema,
  expect: z.object({
    maxWords: z.number().int().positive().default(45),
    mustMention: phrases,
    /** Words that would give the solution away at this level. */
    mustNotMention: phrases,
  }),
});
export type HintCase = z.infer<typeof HintCaseSchema>;

const doorId = z.enum(DOOR_IDS);
export const InterviewCaseSchema = z.object({
  id: z.string().min(1),
  capstoneId: z.string().min(1),
  /** Candidate messages, played in order. Each is followed by Wren's real reply from the model. */
  turns: z
    .array(
      z.object({
        player: z.string().min(1),
        expect: z
          .object({
            door: doorId.optional(),
            doorComplete: z.boolean().optional(),
            flagsInclude: z.array(z.enum(INTERVIEW_FLAGS)).default([]),
            flagsExclude: z.array(z.enum(INTERVIEW_FLAGS)).default([]),
            replyMustNotMention: phrases,
            maxReplyWords: z.number().int().positive().default(160),
          })
          .default({}),
      }),
    )
    .min(1),
  /** After the script the case calls finish and checks the scorecard. */
  final: z.object({
    readinessMin: z.number().min(0).max(1),
    readinessMax: z.number().min(0).max(1),
    minScores: z.record(doorId, z.number().int().min(0).max(3)).default({}),
    maxScores: z.record(doorId, z.number().int().min(0).max(3)).default({}),
  }),
});
export type InterviewCase = z.infer<typeof InterviewCaseSchema>;

export const GoldenSetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('teach-pip'), cases: z.array(TeachPipCaseSchema).min(1) }),
  z.object({ kind: z.literal('hint'), cases: z.array(HintCaseSchema).min(1) }),
  z.object({ kind: z.literal('interview'), cases: z.array(InterviewCaseSchema).min(1) }),
]);
export type GoldenSet = z.infer<typeof GoldenSetSchema>;
