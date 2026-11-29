import { z } from "zod";

const slug = z.string().regex(/^[a-z0-9]+(?:[-.][a-z0-9]+)*$/, "use lowercase letters, digits, - or .");
const text = z.string().trim().min(1, "must not be empty");

/** Three depth layers from docs/02 section 3. */
export const DepthTextSchema = z
  .object({ plain: text, builder: text, interview: text })
  .strict();
export type DepthText = z.infer<typeof DepthTextSchema>;

export const ConceptSchema = z
  .object({
    kind: z.literal("concept"),
    id: slug,
    title: text,
    plainTitle: text,
    summary: text,
    prerequisites: z.array(slug).default([]),
    interviewNotes: text,
    depth: DepthTextSchema.optional(),
  })
  .strict();
export type Concept = z.infer<typeof ConceptSchema>;

export const TermSchema = z
  .object({
    kind: z.literal("term"),
    id: slug,
    plain: text,
    real: text,
    oneLiner: text,
  })
  .strict();
export type Term = z.infer<typeof TermSchema>;

export const WorldIdSchema = z.string().regex(/^w(?:[0-9]|1[0-2])$/, "world id must be w0..w12");
export const WorldSchema = z
  .object({
    kind: z.literal("world"),
    id: WorldIdSchema,
    title: text,
    order: z.number().int().min(0),
    chapters: z.array(z.object({ id: slug, title: text }).strict()).min(1),
  })
  .strict();
export type World = z.infer<typeof WorldSchema>;

// ---- Build beat ----
export const NodeKindSchema = z.enum(["client", "loadBalancer", "server", "cache", "database"]);
export type NodeKind = z.infer<typeof NodeKindSchema>;

export const GraphNodeSchema = z
  .object({ id: slug, kind: NodeKindSchema, plainName: text, realName: text })
  .strict();
export const GraphEdgeSchema = z.object({ from: slug, to: slug }).strict();
export const StarterGraphSchema = z
  .object({ nodes: z.array(GraphNodeSchema).min(1), edges: z.array(GraphEdgeSchema) })
  .strict()
  .superRefine((g, ctx) => {
    const ids = new Set<string>();
    g.nodes.forEach((n, i) => {
      if (ids.has(n.id)) ctx.addIssue({ code: "custom", path: ["nodes", i, "id"], message: `duplicate node id "${n.id}"` });
      ids.add(n.id);
    });
    g.edges.forEach((e, i) => {
      for (const end of ["from", "to"] as const) {
        if (!ids.has(e[end])) ctx.addIssue({ code: "custom", path: ["edges", i, end], message: `unknown node "${e[end]}"` });
      }
    });
  });

export const GoalSchema = z.union([
  z.object({ p99LatencyMs: z.object({ max: z.number().positive() }).strict() }).strict(),
  z.object({ errorRate: z.object({ max: z.number().min(0).max(1) }).strict() }).strict(),
  z.object({ readPathIncludes: z.object({ kind: NodeKindSchema }).strict() }).strict(),
  z.object({ noSinglePointOfFailure: z.literal(true) }).strict(),
  z.object({ survives: z.object({ eventType: text }).strict() }).strict(),
]);
export type Goal = z.infer<typeof GoalSchema>;

export const ScenarioEventSchema = z
  .object({
    atSec: z.number().nonnegative(),
    type: z.enum(["crash", "recover", "latency"]),
    target: slug,
    extraLatencyMs: z.number().positive().optional(),
  })
  .strict();
export type ScenarioEventSpec = z.infer<typeof ScenarioEventSchema>;

/** Traffic for a build mission ("rush hour"). Engine defaults apply when a level omits it. */
export const ScenarioSchema = z
  .object({
    readRps: z.number().nonnegative(),
    writeRps: z.number().nonnegative(),
    curve: z.enum(["steady", "spike", "ramp"]).default("steady"),
    durationSec: z.number().positive().max(300).optional(),
    spike: z
      .object({ atSec: z.number().nonnegative(), durationSec: z.number().positive(), multiplier: z.number().positive() })
      .strict()
      .optional(),
    events: z.array(ScenarioEventSchema).optional(),
  })
  .strict()
  .superRefine((s, ctx) => {
    const dur = s.durationSec ?? 24;
    s.events?.forEach((e, i) => {
      if (e.atSec >= dur)
        ctx.addIssue({ code: "custom", path: ["events", i, "atSec"], message: `atSec must be less than durationSec (${dur})` });
    });
    if (s.curve === "spike" && !s.spike)
      ctx.addIssue({ code: "custom", path: ["spike"], message: 'curve "spike" needs a spike block' });
  });
export type ScenarioSpec = z.infer<typeof ScenarioSchema>;

/** Reference solution: nodes and edges to add to the starter. Edges may use starter nodes. */
export const SolutionSchema = z
  .object({ nodes: z.array(GraphNodeSchema).default([]), edges: z.array(GraphEdgeSchema).min(1) })
  .strict();
export type Solution = z.infer<typeof SolutionSchema>;

// ---- Beat payloads ----
export const BEAT_NAMES = ["hook", "picture", "nameIt", "play", "breakIt", "choose", "pocketIt"] as const;
export type BeatName = (typeof BEAT_NAMES)[number];

const beatBase = { beat: z.enum(BEAT_NAMES), title: text.optional() };

export const StoryBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("story"),
    lines: z.array(z.object({ speaker: text, text }).strict()).min(1),
  })
  .strict();

export const PictureCardsBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("pictureCards"),
    cards: z
      .array(
        z
          .object({
            plain: text,
            reveal: z.object({ term: slug, definition: text }).strict().optional(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

export const BuildBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("build"),
    prompt: text,
    starter: StarterGraphSchema,
    palette: z.array(NodeKindSchema).min(1),
    goals: z.array(GoalSchema).min(1),
    scenario: ScenarioSchema.optional(),
    solution: SolutionSchema,
    hints: z.array(text).default([]),
  })
  .strict();

export const GremlinAttackBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("gremlinAttack"),
    event: text,
    question: text,
    options: z.array(z.object({ text, correct: z.boolean() }).strict()).min(2),
    explanation: text,
  })
  .strict();

export const TradeoffDuelBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("tradeoffDuel"),
    prompt: text,
    options: z
      .array(z.object({ label: text, pros: z.array(text).min(1), cons: z.array(text).min(1) }).strict())
      .length(2),
    bestOption: z.number().int().min(0).max(1),
    explanation: text,
  })
  .strict();

export const SequenceItBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("sequenceIt"),
    prompt: text,
    steps: z.array(text).min(2),
  })
  .strict();

export const SortItBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("sortIt"),
    prompt: text,
    buckets: z.array(text).min(2),
    items: z.array(z.object({ text, bucket: text }).strict()).min(2),
  })
  .strict();

export const PocketItBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("pocketIt"),
    recap: z.array(text).length(3, "recap needs exactly 3 bullets"),
    interviewCard: z.object({ question: text, answer: text }).strict(),
    sayItLikeAPro: text,
    cliffhanger: text.optional(),
  })
  .strict();

export const QuizBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("quiz"),
    question: text,
    choices: z.array(text).min(2),
    answerIndex: z.number().int().min(0),
    explanation: text,
  })
  .strict();

export const BeatSchema = z.discriminatedUnion("type", [
  StoryBeatSchema,
  PictureCardsBeatSchema,
  BuildBeatSchema,
  GremlinAttackBeatSchema,
  TradeoffDuelBeatSchema,
  SequenceItBeatSchema,
  SortItBeatSchema,
  PocketItBeatSchema,
  QuizBeatSchema,
]);
export type Beat = z.infer<typeof BeatSchema>;
export type BuildBeat = z.infer<typeof BuildBeatSchema>;

export const LevelSchema = z
  .object({
    kind: z.literal("level"),
    id: slug,
    world: WorldIdSchema,
    chapter: slug,
    title: text,
    plainTitle: text,
    /** Teaching position inside the chapter (lower first). Unique per chapter; levels without one sort by id after. */
    order: z.number().int().min(0).optional(),
    concepts: z.array(slug).min(1),
    minutes: z.number().int().min(1).max(20),
    beats: z.array(BeatSchema).length(7, "a level needs exactly 7 beats"),
  })
  .strict()
  .superRefine((lvl, ctx) => {
    lvl.beats.forEach((b, i) => {
      const at = (...p: (string | number)[]) => ["beats", i, ...p];
      if (b.type === "gremlinAttack" && !b.options.some((o) => o.correct))
        ctx.addIssue({ code: "custom", path: at("options"), message: "at least one option must be correct" });
      if (b.type === "build") {
        const ids = new Set(b.starter.nodes.map((n) => n.id));
        b.solution.nodes.forEach((n, j) => {
          if (ids.has(n.id)) ctx.addIssue({ code: "custom", path: at("solution", "nodes", j, "id"), message: `duplicate node id "${n.id}"` });
          ids.add(n.id);
          if (!b.palette.includes(n.kind))
            ctx.addIssue({ code: "custom", path: at("solution", "nodes", j, "kind"), message: `kind "${n.kind}" is not in the palette` });
        });
        b.solution.edges.forEach((e, j) => {
          for (const end of ["from", "to"] as const)
            if (!ids.has(e[end]))
              ctx.addIssue({ code: "custom", path: at("solution", "edges", j, end), message: `unknown node "${e[end]}"` });
        });
        b.scenario?.events?.forEach((e, j) => {
          if (!ids.has(e.target))
            ctx.addIssue({ code: "custom", path: at("scenario", "events", j, "target"), message: `unknown node "${e.target}"` });
        });
      }
      if (b.type === "quiz" && b.answerIndex >= b.choices.length)
        ctx.addIssue({ code: "custom", path: at("answerIndex"), message: "answerIndex is outside choices" });
      if (b.type === "sortIt")
        b.items.forEach((it, j) => {
          if (!b.buckets.includes(it.bucket))
            ctx.addIssue({ code: "custom", path: at("items", j, "bucket"), message: `unknown bucket "${it.bucket}"` });
        });
      const expected = BEAT_NAMES[i];
      if (b.beat !== expected)
        ctx.addIssue({
          code: "custom",
          path: ["beats", i, "beat"],
          message: `beat ${i + 1} must be "${expected}" (got "${b.beat}")`,
        });
    });
  });
export type Level = z.infer<typeof LevelSchema>;

export type ContentFile = Concept | World | Level | Term;
export type ContentKind = ContentFile["kind"];

const SCHEMAS = {
  concept: ConceptSchema,
  world: WorldSchema,
  level: LevelSchema,
  term: TermSchema,
} as const;

/**
 * Union on `kind`. Written as a dispatcher because Zod 3 discriminated unions
 * cannot hold refined schemas (Level); issue paths stay precise this way.
 */
export const ContentFileSchema: z.ZodType<ContentFile, z.ZodTypeDef, unknown> = z
  .unknown()
  .transform((value, ctx): ContentFile => {
    const kind = (value as { kind?: unknown } | null)?.kind;
    if (typeof kind !== "string" || !(kind in SCHEMAS)) {
      ctx.addIssue({
        code: "custom",
        path: ["kind"],
        message: `kind must be one of ${Object.keys(SCHEMAS).join(" | ")}`,
      });
      return z.NEVER;
    }
    const r = SCHEMAS[kind as ContentKind].safeParse(value);
    if (!r.success) {
      for (const issue of r.error.issues) ctx.addIssue(issue as z.IssueData);
      return z.NEVER;
    }
    return r.data;
  });
