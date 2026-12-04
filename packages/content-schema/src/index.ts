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
/** Keep in step with NODE_KINDS in sim-engine (a content-cli test checks it). */
export const NODE_KIND_IDS = [
  "client", "cdn", "rateLimiter", "loadBalancer", "server", "queue", "worker",
  "cache", "database", "shard", "readReplica", "objectStore", "searchIndex",
] as const;
export const NodeKindSchema = z.enum(NODE_KIND_IDS);
export type NodeKind = z.infer<typeof NodeKindSchema>;

/** Kind-specific settings. Which keys a kind accepts is checked in GraphNodeSchema. */
export const NodeConfigSchema = z
  .object({
    hitRatioTarget: z.number().min(0).max(1).optional(),
    warmupTauSec: z.number().positive().optional(),
    cacheableShare: z.number().min(0).max(1).optional(),
    limitRps: z.number().positive().optional(),
    mode: z.enum(["reject", "drop"]).optional(),
    maxDepth: z.number().positive().optional(),
    replicationLagMs: z.number().nonnegative().optional(),
    skew: z.number().min(0).max(1).optional(),
    share: z.number().min(0).max(1).optional(),
  })
  .strict();
export type NodeConfig = z.infer<typeof NodeConfigSchema>;

export const NODE_CONFIG_KEYS: Record<NodeKind, readonly (keyof NodeConfig)[]> = {
  client: [],
  cdn: ["hitRatioTarget", "warmupTauSec", "cacheableShare"],
  rateLimiter: ["limitRps", "mode"],
  loadBalancer: [],
  server: [],
  queue: ["maxDepth"],
  worker: [],
  cache: ["hitRatioTarget", "warmupTauSec"],
  database: [],
  shard: ["skew"],
  readReplica: ["replicationLagMs"],
  objectStore: ["share"],
  searchIndex: ["share"],
};

export const GraphNodeSchema = z
  .object({
    id: slug,
    kind: NodeKindSchema,
    plainName: text,
    realName: text,
    zone: slug.optional(),
    region: slug.optional(),
    capacityRps: z.number().positive().optional(),
    baseLatencyMs: z.number().nonnegative().optional(),
    costPerMonth: z.number().nonnegative().optional(),
    config: NodeConfigSchema.optional(),
  })
  .strict()
  .superRefine((n, ctx) => {
    for (const key of Object.keys(n.config ?? {})) {
      if (!NODE_CONFIG_KEYS[n.kind].includes(key as keyof NodeConfig))
        ctx.addIssue({ code: "custom", path: ["config", key], message: `"${key}" does not apply to kind "${n.kind}"` });
    }
  });

export const CircuitBreakerSchema = z
  .union([
    z.literal(true),
    z.object({ errorThreshold: z.number().gt(0).max(1).optional(), openSec: z.number().positive().optional() }).strict(),
  ]);
export const GraphEdgeSchema = z
  .object({
    from: slug,
    to: slug,
    latencyMs: z.number().nonnegative().optional(),
    timeoutMs: z.number().positive().optional(),
    retries: z.number().int().min(0).max(5).optional(),
    circuitBreaker: CircuitBreakerSchema.optional(),
  })
  .strict();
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
  z.object({ availability: z.object({ min: z.number().min(0).max(1) }).strict() }).strict(),
  z.object({ queueLagSec: z.object({ max: z.number().nonnegative() }).strict() }).strict(),
  z.object({ staleReadRate: z.object({ max: z.number().min(0).max(1) }).strict() }).strict(),
  z.object({ monthlyCost: z.object({ max: z.number().positive() }).strict() }).strict(),
  z.object({ readPathIncludes: z.object({ kind: NodeKindSchema }).strict() }).strict(),
  z.object({ noSinglePointOfFailure: z.literal(true) }).strict(),
  z.object({ survives: z.object({ eventType: text }).strict() }).strict(),
]);
export type Goal = z.infer<typeof GoalSchema>;

export const EVENT_TYPES = [
  "crash", "recover", "latency", "zoneOutage", "regionOutage", "partition", "trafficSpike", "hotKey", "badDeploy",
] as const;
export const ScenarioEventSchema = z
  .object({
    atSec: z.number().nonnegative(),
    type: z.enum(EVENT_TYPES),
    /** Node id (crash, recover, latency, hotKey, badDeploy). */
    target: slug.optional(),
    extraLatencyMs: z.number().positive().optional(),
    durationSec: z.number().positive().optional(),
    zone: slug.optional(),
    zoneB: slug.optional(),
    region: slug.optional(),
    errorRate: z.number().gt(0).max(1).optional(),
    share: z.number().gt(0).max(1).optional(),
    multiplier: z.number().positive().optional(),
  })
  .strict()
  .superRefine((e, ctx) => {
    const need = (field: keyof typeof e, why: string) => {
      if (e[field] === undefined) ctx.addIssue({ code: "custom", path: [field], message: `${e.type} needs ${field}${why}` });
    };
    const allow = (fields: (keyof typeof e)[]) => {
      for (const f of ["target", "extraLatencyMs", "durationSec", "zone", "zoneB", "region", "errorRate", "share", "multiplier"] as const)
        if (e[f] !== undefined && !fields.includes(f))
          ctx.addIssue({ code: "custom", path: [f], message: `${f} does not apply to ${e.type}` });
    };
    switch (e.type) {
      case "crash":
        need("target", ""); allow(["target", "durationSec"]); break;
      case "recover":
        need("target", ""); allow(["target"]); break;
      case "latency":
        need("extraLatencyMs", "");
        if (e.target === undefined && e.zone === undefined)
          ctx.addIssue({ code: "custom", path: ["target"], message: "latency needs target or zone" });
        allow(["target", "zone", "extraLatencyMs", "durationSec"]);
        break;
      case "zoneOutage":
        need("zone", ""); allow(["zone", "durationSec"]); break;
      case "regionOutage":
        allow(["region", "durationSec"]); break;
      case "partition":
        need("zone", ""); need("zoneB", ""); allow(["zone", "zoneB", "durationSec"]); break;
      case "trafficSpike":
        need("multiplier", ""); need("durationSec", ""); allow(["multiplier", "durationSec"]); break;
      case "hotKey":
        need("target", " (a shard id)"); allow(["target", "share", "durationSec"]); break;
      case "badDeploy":
        need("target", ""); allow(["target", "errorRate", "durationSec"]); break;
    }
  });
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

// ---- Phase 2 mission beats (docs/01 section 4) ----
type Issue = (path: (string | number)[], message: string) => void;
const issuer = (ctx: z.RefinementCtx, base: (string | number)[] = []): Issue => (path, message) =>
  ctx.addIssue({ code: "custom", path: [...base, ...path], message });

/** Accepted range for an estimate. Docs/02 section 10.1: within 2x of the answer is full credit. */
export const AcceptedRangeSchema = z
  .object({ min: z.number().positive(), max: z.number().positive() })
  .strict();

const estimateShape = {
  id: slug,
  /** Real term, e.g. "Peak QPS". */
  label: text,
  /** Plain words first, e.g. "Orders per second at the busiest minute". */
  plainLabel: text,
  unit: text,
  /** The reference answer. */
  answer: z.number().positive(),
  accepted: AcceptedRangeSchema,
  /** Slider range (log scale in the app). Defaults to a span around the accepted range. */
  scale: z.object({ min: z.number().positive(), max: z.number().positive() }).strict().optional(),
  /** The reasoning steps, shown after the guess. */
  steps: z.array(text).min(1),
};
type EstimateLike = {
  answer: number;
  accepted: { min: number; max: number };
  scale?: { min: number; max: number } | undefined;
};
function checkEstimate(q: EstimateLike, add: Issue) {
  if (q.accepted.min > q.accepted.max) add(["accepted"], "accepted.min must not be above accepted.max");
  else if (q.answer < q.accepted.min || q.answer > q.accepted.max) add(["answer"], "answer must sit inside the accepted range");
  if (q.scale) {
    if (q.scale.min >= q.scale.max) add(["scale"], "scale.min must be below scale.max");
    else if (q.scale.min > q.accepted.min || q.scale.max < q.accepted.max) add(["scale"], "scale must contain the accepted range");
  }
}
export const EstimateQuantitySchema = z
  .object(estimateShape)
  .strict()
  .superRefine((q, ctx) => checkEstimate(q, issuer(ctx)));
export type EstimateQuantity = z.infer<typeof EstimateQuantitySchema>;

export const EstimationSprintBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("estimationSprint"),
    /** The situation in plain words. */
    scenario: text,
    prompt: text,
    givens: z.array(z.object({ label: text, value: text }).strict()).default([]),
    quantities: z.array(EstimateQuantitySchema).min(1).max(5),
    /** A rule of thumb to pocket (Numbers to Remember). */
    rememberThis: text.optional(),
  })
  .strict();

export const PipRequestSchema = z
  .object({ kind: z.enum(["read", "write"]), plain: text })
  .strict();
export const PipHopSchema = z
  .object({
    /** The building Pip is standing at. */
    at: slug,
    /** "What happens here?" in plain words. */
    question: text,
    /** Which building comes next? Required on every hop except the last. */
    options: z.array(slug).min(2).optional(),
    explanation: text,
    /** Time spent so far, in ms, when Pip leaves this building. */
    latencySoFarMs: z.number().nonnegative(),
    /** Optional answer choices for the "latency so far" question; must include latencySoFarMs. */
    latencyChoices: z.array(z.number().nonnegative()).min(2).optional(),
  })
  .strict();
export const FollowPipBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("followPip"),
    prompt: text,
    graph: StarterGraphSchema,
    request: PipRequestSchema,
    /** Node ids from the client to the last stop. */
    path: z.array(slug).min(2),
    hops: z.array(PipHopSchema).min(2),
  })
  .strict();

export const FLAW_KINDS = [
  "singlePointOfFailure", "noCache", "missingIndex", "hotShard", "noRateLimit",
  "unboundedQueue", "retryStorm", "staleReads", "noTimeout", "other",
] as const;
export type FlawKind = (typeof FLAW_KINDS)[number];
export const FlawTargetSchema = z.union([
  z.object({ node: slug }).strict(),
  z.object({ edge: z.object({ from: slug, to: slug }).strict() }).strict(),
  z.object({ setting: slug }).strict(),
]);
export type FlawTarget = z.infer<typeof FlawTargetSchema>;
export const SpotTheFlawBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("spotTheFlaw"),
    prompt: text,
    /** What Vex says about the design. */
    vexSays: text.optional(),
    graph: StarterGraphSchema.optional(),
    /** Config-style design: labelled settings the player can tap. */
    settings: z.array(z.object({ id: slug, label: text, value: text }).strict()).optional(),
    flaws: z
      .array(
        z
          .object({
            id: slug,
            kind: z.enum(FLAW_KINDS),
            target: FlawTargetSchema,
            plain: text,
            real: text,
            explanation: text,
            fix: text,
          })
          .strict(),
      )
      .min(1),
    /** Things that look suspicious but are fine, so tapping everything does not win. */
    decoys: z.array(z.object({ target: FlawTargetSchema, explanation: text }).strict()).default([]),
  })
  .strict();

/** Numeric settings a config puzzle may change on a node. */
export const NODE_SETTING_KEYS = [
  "capacityRps", "baseLatencyMs", "hitRatioTarget", "warmupTauSec", "cacheableShare", "limitRps",
  "maxDepth", "replicationLagMs", "skew", "share",
] as const;
export const EDGE_SETTING_KEYS = ["timeoutMs", "retries"] as const;
export const ConfigTargetSchema = z.union([
  z.object({ node: slug, setting: z.enum(NODE_SETTING_KEYS) }).strict(),
  z.object({ edge: z.object({ from: slug, to: slug }).strict(), setting: z.enum(EDGE_SETTING_KEYS) }).strict(),
]);
export type ConfigTarget = z.infer<typeof ConfigTargetSchema>;
export const ConfigControlSchema = z
  .object({
    id: slug,
    /** Plain words, e.g. "How long a shelf copy stays fresh". */
    plainLabel: text,
    /** Real term, e.g. "Cache TTL". */
    label: text,
    target: ConfigTargetSchema,
    /** What the player may pick. `value` is the number the engine uses; `label` is what is shown ("5 min"). */
    values: z.array(z.object({ label: text, value: z.number() }).strict()).min(2),
    /** The starting value; must be one of the values. */
    start: z.number(),
  })
  .strict();
export type ConfigControl = z.infer<typeof ConfigControlSchema>;
export const ConfigPuzzleBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("configPuzzle"),
    prompt: text,
    graph: StarterGraphSchema,
    controls: z.array(ConfigControlSchema).min(1),
    goals: z.array(GoalSchema).min(1),
    scenario: ScenarioSchema.optional(),
    /** The reference settings: one entry per control. */
    reference: z.array(z.object({ control: slug, value: z.number() }).strict()).min(1),
    hints: z.array(text).default([]),
  })
  .strict();

export const SpeedItemSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("trueFalse"), id: slug, statement: text, answer: z.boolean(), explanation: text, concept: slug.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("pickOne"), id: slug, question: text, choices: z.array(text).min(2).max(4), answerIndex: z.number().int().min(0),
      explanation: text, concept: slug.optional(),
    })
    .strict(),
]);
export type SpeedItem = z.infer<typeof SpeedItemSchema>;
/** At least this many seconds per item, or the round cannot be finished. */
export const MIN_SEC_PER_SPEED_ITEM = 2;
export const SpeedRoundBeatSchema = z
  .object({
    ...beatBase,
    type: z.literal("speedRound"),
    prompt: text.optional(),
    timeLimitSec: z.number().int().min(10).max(600),
    items: z.array(SpeedItemSchema).min(3).max(30),
  })
  .strict();

function refineSpeedItems(items: readonly SpeedItem[], timeLimitSec: number, add: Issue) {
  const seen = new Set<string>();
  items.forEach((it, j) => {
    if (seen.has(it.id)) add(["items", j, "id"], `duplicate item id "${it.id}"`);
    seen.add(it.id);
    if (it.kind === "pickOne" && it.answerIndex >= it.choices.length) add(["items", j, "answerIndex"], "answerIndex is outside choices");
  });
  if (timeLimitSec < items.length * MIN_SEC_PER_SPEED_ITEM)
    add(["timeLimitSec"], `needs at least ${MIN_SEC_PER_SPEED_ITEM} seconds per item (${items.length * MIN_SEC_PER_SPEED_ITEM} s for ${items.length} items)`);
}

function refineEstimationSprint(b: z.infer<typeof EstimationSprintBeatSchema>, add: Issue) {
  const seen = new Set<string>();
  b.quantities.forEach((q, j) => {
    if (seen.has(q.id)) add(["quantities", j, "id"], `duplicate quantity id "${q.id}"`);
    seen.add(q.id);
  });
}

/** Keep in step with the kinds the engine treats as path stops. */
function refineFollowPip(b: z.infer<typeof FollowPipBeatSchema>, add: Issue) {
  const kinds = new Map(b.graph.nodes.map((n) => [n.id, n.kind]));
  let pathOk = true;
  b.path.forEach((id, i) => {
    if (!kinds.has(id)) {
      add(["path", i], `unknown node "${id}"`);
      pathOk = false;
    }
  });
  if (pathOk) {
    if (kinds.get(b.path[0]!) !== "client") add(["path", 0], "the path must start at a client");
    for (let i = 0; i + 1 < b.path.length; i++)
      if (!b.graph.edges.some((e) => e.from === b.path[i] && e.to === b.path[i + 1]))
        add(["path", i + 1], `no edge from "${b.path[i]}" to "${b.path[i + 1]}"`);
  }
  if (b.hops.length !== b.path.length) add(["hops"], `needs one hop per path stop (${b.path.length}), got ${b.hops.length}`);
  let prev = 0;
  b.hops.forEach((h, i) => {
    const last = i === b.hops.length - 1;
    if (h.at !== b.path[i]) add(["hops", i, "at"], `hop ${i + 1} must be at "${b.path[i] ?? "?"}" (got "${h.at}")`);
    if (h.latencySoFarMs < prev) add(["hops", i, "latencySoFarMs"], "latency so far cannot go down along the path");
    prev = h.latencySoFarMs;
    if (!last && !h.options) add(["hops", i, "options"], "every hop but the last needs options for the next building");
    if (last && h.options) add(["hops", i, "options"], "the last hop has no next building");
    if (h.options) {
      const next = b.path[i + 1];
      if (next !== undefined && !h.options.includes(next)) add(["hops", i, "options"], `options must include the next stop "${next}"`);
      if (new Set(h.options).size !== h.options.length) add(["hops", i, "options"], "options must be different from each other");
      h.options.forEach((o, j) => {
        if (!kinds.has(o)) add(["hops", i, "options", j], `unknown node "${o}"`);
      });
    }
    if (h.latencyChoices && !h.latencyChoices.includes(h.latencySoFarMs))
      add(["hops", i, "latencyChoices"], "latencyChoices must include latencySoFarMs");
  });
}

const targetKey = (t: FlawTarget): string =>
  "node" in t ? `node:${t.node}` : "edge" in t ? `edge:${t.edge.from}->${t.edge.to}` : `setting:${t.setting}`;

function refineSpotTheFlaw(b: z.infer<typeof SpotTheFlawBeatSchema>, add: Issue) {
  if (!b.graph && !b.settings) add(["graph"], "give a graph, settings, or both");
  const nodes = new Map((b.graph?.nodes ?? []).map((n) => [n.id, n]));
  const settingIds = new Set<string>();
  b.settings?.forEach((s, j) => {
    if (settingIds.has(s.id)) add(["settings", j, "id"], `duplicate setting id "${s.id}"`);
    settingIds.add(s.id);
  });
  const checkTarget = (t: FlawTarget, path: (string | number)[]) => {
    if ("node" in t && !nodes.has(t.node)) add([...path, "node"], b.graph ? `unknown node "${t.node}"` : "node targets need a graph");
    if ("edge" in t && !b.graph?.edges.some((e) => e.from === t.edge.from && e.to === t.edge.to))
      add([...path, "edge"], `no edge from "${t.edge.from}" to "${t.edge.to}"`);
    if ("setting" in t && !settingIds.has(t.setting)) add([...path, "setting"], `unknown setting "${t.setting}"`);
  };
  const ids = new Set<string>();
  const targets = new Set<string>();
  b.flaws.forEach((f, j) => {
    if (ids.has(f.id)) add(["flaws", j, "id"], `duplicate flaw id "${f.id}"`);
    ids.add(f.id);
    checkTarget(f.target, ["flaws", j, "target"]);
    if (targets.has(targetKey(f.target))) add(["flaws", j, "target"], "two flaws point at the same thing");
    targets.add(targetKey(f.target));
    const node = "node" in f.target ? nodes.get(f.target.node) : undefined;
    const ft = f.target;
    const edge = "edge" in ft ? b.graph?.edges.find((e) => e.from === ft.edge.from && e.to === ft.edge.to) : undefined;
    const need = (ok: boolean, why: string) => ok || add(["flaws", j, "kind"], `${f.kind} ${why}`);
    switch (f.kind) {
      case "hotShard": need(node?.kind === "shard", "must point at a shard node"); break;
      case "unboundedQueue": need(node?.kind === "queue", "must point at a queue node"); break;
      case "singlePointOfFailure": need(!!node, "must point at a node"); break;
      case "noTimeout": need(!!edge && edge.timeoutMs === undefined, "must point at an edge that has no timeout"); break;
      case "retryStorm": need(!!edge && (edge.retries ?? 0) >= 1, "must point at an edge that retries"); break;
      case "noCache": need(!!b.graph, "needs a graph"); break;
      case "staleReads": need(node?.kind === "readReplica" || node?.kind === "cache" || node?.kind === "cdn" || "setting" in f.target, "must point at a replica, cache, CDN or a setting"); break;
      default: break;
    }
  });
  b.decoys.forEach((d, j) => {
    checkTarget(d.target, ["decoys", j, "target"]);
    if (targets.has(targetKey(d.target))) add(["decoys", j, "target"], "a decoy cannot be a planted flaw");
  });
}

const CONTROL_RANGES: Record<string, (v: number) => boolean> = {
  capacityRps: (v) => v > 0, baseLatencyMs: (v) => v >= 0, hitRatioTarget: (v) => v >= 0 && v <= 1,
  warmupTauSec: (v) => v > 0, cacheableShare: (v) => v >= 0 && v <= 1, limitRps: (v) => v > 0, maxDepth: (v) => v > 0,
  replicationLagMs: (v) => v >= 0, skew: (v) => v >= 0 && v <= 1, share: (v) => v >= 0 && v <= 1,
  timeoutMs: (v) => v > 0, retries: (v) => Number.isInteger(v) && v >= 0 && v <= 5,
};
/** Settings that every node kind accepts. */
const ANY_NODE_SETTINGS: readonly string[] = ["capacityRps", "baseLatencyMs"];

function refineConfigPuzzle(b: z.infer<typeof ConfigPuzzleBeatSchema>, add: Issue) {
  const kinds = new Map(b.graph.nodes.map((n) => [n.id, n.kind]));
  const ids = new Set<string>();
  const valueOk = new Map<string, Set<number>>();
  b.controls.forEach((c, j) => {
    const at = (...p: (string | number)[]) => ["controls", j, ...p];
    if (ids.has(c.id)) add(at("id"), `duplicate control id "${c.id}"`);
    ids.add(c.id);
    const t = c.target;
    if ("node" in t) {
      const kind = kinds.get(t.node);
      if (!kind) add(at("target", "node"), `unknown node "${t.node}"`);
      else if (!ANY_NODE_SETTINGS.includes(t.setting) && !NODE_CONFIG_KEYS[kind].includes(t.setting as keyof NodeConfig))
        add(at("target", "setting"), `"${t.setting}" does not apply to kind "${kind}"`);
    } else if (!b.graph.edges.some((e) => e.from === t.edge.from && e.to === t.edge.to)) {
      add(at("target", "edge"), `no edge from "${t.edge.from}" to "${t.edge.to}"`);
    }
    const inRange = CONTROL_RANGES[t.setting]!;
    const seen = new Set<number>();
    c.values.forEach((v, k) => {
      if (!inRange(v.value)) add(at("values", k, "value"), `${v.value} is not a valid ${t.setting}`);
      if (seen.has(v.value)) add(at("values", k, "value"), `duplicate value ${v.value}`);
      seen.add(v.value);
    });
    valueOk.set(c.id, seen);
    if (!seen.has(c.start)) add(at("start"), "start must be one of the values");
  });
  const covered = new Set<string>();
  let differs = false;
  b.reference.forEach((r, j) => {
    if (!valueOk.has(r.control)) return add(["reference", j, "control"], `unknown control "${r.control}"`);
    if (covered.has(r.control)) add(["reference", j, "control"], `control "${r.control}" appears twice`);
    covered.add(r.control);
    if (!valueOk.get(r.control)!.has(r.value)) add(["reference", j, "value"], "value is not one of the control's values");
    if (b.controls.find((c) => c.id === r.control)?.start !== r.value) differs = true;
  });
  for (const c of b.controls) if (!covered.has(c.id)) add(["reference"], `reference is missing control "${c.id}"`);
  if (!differs && covered.size === b.controls.length) add(["reference"], "reference equals the starting values; nothing to solve");
  const events = b.scenario?.events ?? [];
  events.forEach((e, j) => {
    if (e.target !== undefined && !kinds.has(e.target)) add(["scenario", "events", j, "target"], `unknown node "${e.target}"`);
  });
}

/** Per-beat checks for the Phase 2 types; run from LevelSchema. */
function refinePhase2Beat(b: Beat, add: Issue) {
  switch (b.type) {
    case "estimationSprint": return refineEstimationSprint(b, add);
    case "followPip": return refineFollowPip(b, add);
    case "spotTheFlaw": return refineSpotTheFlaw(b, add);
    case "configPuzzle": return refineConfigPuzzle(b, add);
    case "speedRound": return refineSpeedItems(b.items, b.timeLimitSec, add);
    default: return;
  }
}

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
  EstimationSprintBeatSchema,
  FollowPipBeatSchema,
  SpotTheFlawBeatSchema,
  ConfigPuzzleBeatSchema,
  SpeedRoundBeatSchema,
]);
export type Beat = z.infer<typeof BeatSchema>;
export type BuildBeat = z.infer<typeof BuildBeatSchema>;
export type EstimationSprintBeat = z.infer<typeof EstimationSprintBeatSchema>;
export type FollowPipBeat = z.infer<typeof FollowPipBeatSchema>;
export type SpotTheFlawBeat = z.infer<typeof SpotTheFlawBeatSchema>;
export type ConfigPuzzleBeat = z.infer<typeof ConfigPuzzleBeatSchema>;
export type SpeedRoundBeat = z.infer<typeof SpeedRoundBeatSchema>;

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
    /** A boss level is a Seven Doors interview session (docs/01 mission 15). */
    boss: z.boolean().optional(),
    /** The chapter's capstone: never skippable by a Fast-Track Gate (docs/02 section 6). */
    capstone: z.boolean().optional(),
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
        const zones = new Set<string>();
        for (const n of [...b.starter.nodes, ...b.solution.nodes]) if (n.zone) zones.add(n.zone);
        b.scenario?.events?.forEach((e, j) => {
          if (e.target !== undefined && !ids.has(e.target))
            ctx.addIssue({ code: "custom", path: at("scenario", "events", j, "target"), message: `unknown node "${e.target}"` });
          for (const f of ["zone", "zoneB"] as const)
            if (e[f] !== undefined && !zones.has(e[f]!))
              ctx.addIssue({ code: "custom", path: at("scenario", "events", j, f), message: `no node is in zone "${e[f]}"` });
        });
      }
      refinePhase2Beat(b, (path, message) => ctx.addIssue({ code: "custom", path: at(...path), message }));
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

// ---- Interview Dojo and gates ----
export const DOOR_NAMES = ["Clarify", "Estimate", "Contract", "Data", "Sketch", "Deep Dive", "Stress Test"] as const;

export const DoorDrillSchema = z
  .object({
    door: z.number().int().min(1).max(7),
    name: z.enum(DOOR_NAMES),
    prompt: text,
    plainPrompt: text,
    timeBoxMin: z.number().positive().optional(),
    /** The model answer as an outline. */
    modelAnswer: z.array(text).min(1),
    /** Self-assessment: the player ticks what their answer covered. */
    checklist: z
      .array(z.object({ id: slug, text, weight: z.number().positive(), mustHave: z.boolean().optional() }).strict())
      .min(3)
      .max(10),
  })
  .strict();
export type DoorDrill = z.infer<typeof DoorDrillSchema>;

export const ExpeditionIncidentSchema = z
  .object({
    id: slug,
    event: text,
    question: text,
    options: z.array(z.object({ text, correct: z.boolean() }).strict()).min(2).max(4),
    explanation: text,
  })
  .strict()
  .superRefine((inc, ctx) => {
    if (!inc.options.some((o) => o.correct)) ctx.addIssue({ code: "custom", path: ["options"], message: "an incident needs at least one correct option" });
  });
export type ExpeditionIncident = z.infer<typeof ExpeditionIncidentSchema>;

/** A Grand Expedition: a full Seven Doors drill plus Gremlin incidents; unlocked by finishing the required worlds. */
export const ExpeditionSchema = z
  .object({
    /** 1..20 are the expeditions; 21 is the Launch Day finale. */
    number: z.number().int().min(1).max(21),
    title: text,
    requires: z.array(WorldIdSchema).min(1),
    incidents: z.array(ExpeditionIncidentSchema).min(2).max(5),
  })
  .strict()
  .superRefine((e, ctx) => {
    const seen = new Set<string>();
    e.incidents.forEach((inc, i) => {
      if (seen.has(inc.id)) ctx.addIssue({ code: "custom", path: ["incidents", i, "id"], message: `duplicate incident id "${inc.id}"` });
      seen.add(inc.id);
    });
  });
export type Expedition = z.infer<typeof ExpeditionSchema>;

export const DojoDrillSchema = z
  .object({
    kind: z.literal("dojoDrill"),
    id: slug,
    system: text,
    plainSystem: text,
    concepts: z.array(slug).min(1),
    /** Capstone level of this system, for per-system readiness. */
    level: slug.optional(),
    expedition: ExpeditionSchema.optional(),
    doors: z.array(DoorDrillSchema).length(7, "a drill needs exactly 7 doors"),
  })
  .strict()
  .superRefine((d, ctx) => {
    d.doors.forEach((door, i) => {
      if (door.door !== i + 1) ctx.addIssue({ code: "custom", path: ["doors", i, "door"], message: `door ${i + 1} must be numbered ${i + 1}` });
      if (door.name !== DOOR_NAMES[i])
        ctx.addIssue({ code: "custom", path: ["doors", i, "name"], message: `door ${i + 1} must be "${DOOR_NAMES[i]}"` });
      const seen = new Set<string>();
      door.checklist.forEach((c, j) => {
        if (seen.has(c.id)) ctx.addIssue({ code: "custom", path: ["doors", i, "checklist", j, "id"], message: `duplicate checklist id "${c.id}"` });
        seen.add(c.id);
      });
    });
  });
export type DojoDrill = z.infer<typeof DojoDrillSchema>;

export const ESTIMATE_CATEGORIES = ["qps", "storage", "bandwidth", "cacheSize", "servers", "latency", "availability", "other"] as const;
export const EstimateDrillItemSchema = z
  .object({
    ...estimateShape,
    scenario: text,
    category: z.enum(ESTIMATE_CATEGORIES),
    difficulty: z.number().int().min(1).max(3),
  })
  .strict()
  .superRefine((q, ctx) => checkEstimate(q, issuer(ctx)));
export const EstimationDrillSchema = z
  .object({
    kind: z.literal("estimationDrill"),
    id: slug,
    title: text,
    plainTitle: text,
    concepts: z.array(slug).default([]),
    numbersToRemember: z.array(text).default([]),
    items: z.array(EstimateDrillItemSchema).min(3),
  })
  .strict()
  .superRefine((d, ctx) => {
    const seen = new Set<string>();
    d.items.forEach((it, i) => {
      if (seen.has(it.id)) ctx.addIssue({ code: "custom", path: ["items", i, "id"], message: `duplicate item id "${it.id}"` });
      seen.add(it.id);
    });
  });
export type EstimationDrill = z.infer<typeof EstimationDrillSchema>;

const gateBase = { id: slug, concept: slug, difficulty: z.number().int().min(1).max(5).default(3), explanation: text };
export const GateQuestionSchema = z.discriminatedUnion("kind", [
  z.object({ ...gateBase, kind: z.literal("quiz"), prompt: text, choices: z.array(text).min(2).max(5), answerIndex: z.number().int().min(0) }).strict(),
  z.object({ ...gateBase, kind: z.literal("trueFalse"), statement: text, answer: z.boolean() }).strict(),
  z
    .object({
      ...gateBase,
      kind: z.literal("estimate"),
      prompt: text,
      unit: text,
      answer: z.number().positive(),
      accepted: AcceptedRangeSchema,
    })
    .strict(),
]);
export type GateQuestion = z.infer<typeof GateQuestionSchema>;
export const GATE_MIN_QUESTIONS = 6;
export const GATE_MAX_QUESTIONS = 10;
export const GateSchema = z
  .object({
    kind: z.literal("gate"),
    id: slug,
    title: text,
    plainTitle: text,
    world: WorldIdSchema,
    /** Omit for a world-wide gate. */
    chapter: slug.optional(),
    passMark: z.number().gt(0).max(1).default(0.8),
    questions: z.array(GateQuestionSchema).min(GATE_MIN_QUESTIONS).max(GATE_MAX_QUESTIONS),
  })
  .strict()
  .superRefine((g, ctx) => {
    const seen = new Set<string>();
    g.questions.forEach((q, i) => {
      if (seen.has(q.id)) ctx.addIssue({ code: "custom", path: ["questions", i, "id"], message: `duplicate question id "${q.id}"` });
      seen.add(q.id);
      if (q.kind === "quiz" && q.answerIndex >= q.choices.length)
        ctx.addIssue({ code: "custom", path: ["questions", i, "answerIndex"], message: "answerIndex is outside choices" });
      if (q.kind === "estimate") {
        if (q.accepted.min > q.accepted.max)
          ctx.addIssue({ code: "custom", path: ["questions", i, "accepted"], message: "accepted.min must not be above accepted.max" });
        else if (q.answer < q.accepted.min || q.answer > q.accepted.max)
          ctx.addIssue({ code: "custom", path: ["questions", i, "answer"], message: "answer must sit inside the accepted range" });
      }
    });
    if (new Set(g.questions.map((q) => q.kind)).size < 2)
      ctx.addIssue({ code: "custom", path: ["questions"], message: "a gate mixes at least 2 question kinds" });
  });
export type Gate = z.infer<typeof GateSchema>;

export type ContentFile = Concept | World | Level | Term | DojoDrill | EstimationDrill | Gate;
export type ContentKind = ContentFile["kind"];

const SCHEMAS = {
  concept: ConceptSchema,
  world: WorldSchema,
  level: LevelSchema,
  term: TermSchema,
  dojoDrill: DojoDrillSchema,
  estimationDrill: EstimationDrillSchema,
  gate: GateSchema,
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
