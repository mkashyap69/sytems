import { z } from 'zod';
import { DOOR_IDS } from './doors';

// Each feature has a Zod schema (validates what the model returned) and a hand-written JSON Schema (sent to the
// API as output_config.format). Structured outputs need `additionalProperties: false` and every key in `required`,
// and do not support numeric bounds, so bounds are enforced in Zod after the call (see schemas.test.ts for parity).

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const unit = z.number().finite().transform(clamp01);
const note = z.string().trim().max(600);

// ---- Teach Pip grading ----
export const TEACH_PIP_CRITERIA = ['core_idea', 'must_mention_points', 'no_misconceptions', 'precise_terms', 'own_words'] as const;

export const TeachPipResultSchema = z.object({
  score: unit,
  rubric: z.array(z.object({ criterion: z.string().trim().min(1).max(80), met: z.boolean(), note })).min(1).max(10),
  misconception: z.string().trim().max(600).nullable(),
  feedback: z.string().trim().min(1).max(1200),
  followUp: z.string().trim().min(1).max(400),
});
export type TeachPipResult = z.infer<typeof TeachPipResultSchema>;

export const TEACH_PIP_JSON_SCHEMA = {
  type: 'object',
  properties: {
    score: { type: 'number', description: 'Overall score from 0 to 1.' },
    rubric: {
      type: 'array',
      items: {
        type: 'object',
        properties: { criterion: { type: 'string', enum: [...TEACH_PIP_CRITERIA] }, met: { type: 'boolean' }, note: { type: 'string' } },
        required: ['criterion', 'met', 'note'],
        additionalProperties: false,
      },
    },
    misconception: { anyOf: [{ type: 'string' }, { type: 'null' }], description: 'The main wrong idea, or null if none.' },
    feedback: { type: 'string', description: 'Plain-words feedback to the player.' },
    followUp: { type: 'string', description: 'One short question that would deepen the explanation.' },
  },
  required: ['score', 'rubric', 'misconception', 'feedback', 'followUp'],
  additionalProperties: false,
} as const;

// ---- Mock interviewer ----
export const DoorIdSchema = z.enum(DOOR_IDS);
export const INTERVIEW_FLAGS = ['off_topic', 'injection_attempt', 'too_vague', 'rambling', 'skipped_ahead'] as const;
export const InterviewFlagSchema = z.enum(INTERVIEW_FLAGS);

export const InterviewTurnSchema = z.object({
  reply: z.string().trim().min(1).max(2500),
  door: DoorIdSchema,
  doorComplete: z.boolean(),
  flags: z.array(InterviewFlagSchema).max(5),
});
export type InterviewTurn = z.infer<typeof InterviewTurnSchema>;

export const INTERVIEW_TURN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string', description: "Wren's next message to the candidate." },
    door: { type: 'string', enum: [...DOOR_IDS], description: 'The door this reply is about.' },
    doorComplete: { type: 'boolean', description: 'True when the candidate has covered this door well enough to move on.' },
    flags: { type: 'array', items: { type: 'string', enum: [...INTERVIEW_FLAGS] } },
  },
  required: ['reply', 'door', 'doorComplete', 'flags'],
  additionalProperties: false,
} as const;

const DoorScoreSchema = z.object({ score: z.number().int().min(0).max(3), note });
export const ScorecardSchema = z.object({
  scores: z.object(Object.fromEntries(DOOR_IDS.map((d) => [d, DoorScoreSchema])) as Record<(typeof DOOR_IDS)[number], typeof DoorScoreSchema>),
  strengths: z.array(z.string().trim().min(1).max(400)).max(5),
  gaps: z.array(z.string().trim().min(1).max(400)).max(5),
  readiness: unit,
});
export type Scorecard = z.infer<typeof ScorecardSchema>;

const doorScoreJson = {
  type: 'object',
  properties: { score: { type: 'integer', description: '0 to 3 using the door rubric.' }, note: { type: 'string' } },
  required: ['score', 'note'],
  additionalProperties: false,
} as const;
export const SCORECARD_JSON_SCHEMA = {
  type: 'object',
  properties: {
    scores: {
      type: 'object',
      properties: Object.fromEntries(DOOR_IDS.map((d) => [d, doorScoreJson])),
      required: [...DOOR_IDS],
      additionalProperties: false,
    },
    strengths: { type: 'array', items: { type: 'string' } },
    gaps: { type: 'array', items: { type: 'string' } },
    readiness: { type: 'number', description: 'Overall interview readiness from 0 to 1.' },
  },
  required: ['scores', 'strengths', 'gaps', 'readiness'],
  additionalProperties: false,
} as const;

// ---- Hints ----
export const HintResultSchema = z.object({ hint: z.string().trim().min(1).max(500) });
export type HintResult = z.infer<typeof HintResultSchema>;
export const HINT_JSON_SCHEMA = {
  type: 'object',
  properties: { hint: { type: 'string', description: 'One short hint, at most two sentences.' } },
  required: ['hint'],
  additionalProperties: false,
} as const;
