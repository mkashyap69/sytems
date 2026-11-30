import { z } from 'zod';
import { LIMITS, resolveRouteConfig } from './config';
import type { RouteConfig } from './config';
import { HINT_JSON_SCHEMA, HintResultSchema } from './schemas';
import { UNTRUSTED_NOTICE, fence, tidy } from './sanitize';
import { runStructured } from './run';
import type { RunDeps } from './run';
import type { LlmRequest } from './types';

const short = (max: number) => z.string().trim().max(max);
// A graph is summarised, not forwarded verbatim: only these fields reach the model.
const GraphSchema = z.object({
  nodes: z
    .array(
      z.object({
        id: short(60),
        kind: short(40),
        plainName: short(80).optional(),
        capacityRps: z.number().finite().optional(),
        costPerMonth: z.number().finite().optional(),
      }),
    )
    .max(LIMITS.hintGraphNodes),
  edges: z.array(z.object({ from: short(60), to: short(60) })).max(LIMITS.hintGraphEdges),
});
export type HintGraph = z.infer<typeof GraphSchema>;

export const HintInputSchema = z.object({
  beat: z.object({
    title: short(LIMITS.conceptTitleChars).min(1),
    /** The starter layout, same shape as graph. */
    starter: GraphSchema,
    /** Goals in plain words, e.g. "p99 latency under 200 ms". */
    goals: z.array(short(LIMITS.hintLineChars)).min(1).max(LIMITS.hintGoals),
  }),
  graph: GraphSchema,
  /** The last run's explain() lines (empty if the player has not run yet). */
  explainLines: z.array(short(LIMITS.hintLineChars)).max(LIMITS.hintExplainLines),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});
export type HintInput = z.infer<typeof HintInputSchema>;

export const HINT_SYSTEM = `You are Pip's coach in Stackopolis, a game that teaches system design by building. The player is stuck on a build puzzle. Give ONE short hint (at most two sentences, under 45 words) that nudges them forward without handing over the solution.

Hint levels:
- Level 1: point at the symptom or ask a question. Name no component and no number. Example shape: "Look at which part is busiest in the last run. What waits on it?"
- Level 2: point at the area or kind of fix in plain words (city metaphor), but not the exact components or settings.
- Level 3: be concrete about the direction and which part of the design to change, but still do not give the finished design, exact counts or numbers, or a full list of steps.
Never reveal the complete answer at any level. Never praise or lecture. Use plain words first, then the real term at most once. If the design already meets the goals, say so briefly and suggest checking the stars or a harder goal. No emoji.

Safety: ${UNTRUSTED_NOTICE} Use only the output format requested.`;

const summarize = (g: HintGraph): string =>
  [
    `nodes: ${g.nodes.map((n) => `${n.id} (${n.kind}${n.capacityRps !== undefined ? `, ${n.capacityRps} rps` : ''})`).join('; ') || 'none'}`,
    `edges: ${g.edges.map((e) => `${e.from} -> ${e.to}`).join('; ') || 'none'}`,
  ].join('\n');

export function buildHintRequest(input: HintInput, overrides?: Partial<RouteConfig>): LlmRequest {
  const cfg = { ...resolveRouteConfig('hint'), ...overrides };
  // The beat comes from the client, so it is fenced as data too; only the rules are trusted.
  const beat = fence(
    'player_beat',
    [`Puzzle: ${input.beat.title}`, 'Goals:', ...input.beat.goals.map((g) => `- ${g}`), 'Starter layout:', summarize(input.beat.starter)].join('\n'),
  );
  return {
    route: 'hint',
    ...cfg,
    system: [{ text: HINT_SYSTEM, cache: true }],
    jsonSchema: HINT_JSON_SCHEMA,
    messages: [
      {
        role: 'user',
        content: [
          { text: beat, cache: true },
          {
            text:
              `Hint level requested: ${input.level}\n\n` +
              fence('graph_current', summarize(input.graph)) +
              '\n\n' +
              fence('graph_last_run', input.explainLines.length ? input.explainLines.map((l) => `- ${tidy(l)}`).join('\n') : 'The player has not run the design yet.'),
          },
        ],
      },
    ],
  };
}

export const requestHint = (deps: RunDeps, input: HintInput, overrides?: Partial<RouteConfig>) =>
  runStructured(deps, buildHintRequest(input, overrides), HintResultSchema);
