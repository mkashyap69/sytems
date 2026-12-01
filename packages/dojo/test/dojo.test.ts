import { describe, expect, it } from "vitest";
import type { Pip } from "@stackopolis/sim-engine";
import type { SpeedAnswer } from "../src/index";
import type { DojoDrill, Gate, SpeedItem } from "@stackopolis/content-schema";
import {
  acceptedFromAnswer, answerPlacement, applyConfig, checkHop, evaluateGate, findPip, gradeQuestion, nextPlacementItem,
  overallReadiness, pathIssues, pathLatencies, pipFollowsPath, placementPool, placementStop, readinessBand, recommendStart,
  referenceSelection, scoreDoor, scoreDrill, scoreEstimate, scoreFollowPip, scoreSpeedRound, scoreSprint, startPlacement,
  startingSelection, systemReadiness,
} from "../src/index";

const door = (weights: [string, number, boolean?][]): DojoDrill["doors"][number] => ({
  door: 1, name: "Clarify", prompt: "p", plainPrompt: "pp", modelAnswer: ["m"],
  checklist: weights.map(([id, weight, mustHave]) => ({ id, text: `text ${id}`, weight, ...(mustHave ? { mustHave } : {}) })),
});

describe("seven doors", () => {
  const d = door([["a", 3, true], ["b", 1], ["c", 1]]);
  it("scores the weighted share and rubric", () => {
    expect(scoreDoor(d, []).rubric).toBe(0);
    expect(scoreDoor(d, ["b"]).score).toBeCloseTo(0.2);
    expect(scoreDoor(d, ["b"]).rubric).toBe(1);
    expect(scoreDoor(d, ["a"]).rubric).toBe(2); // 0.6
    expect(scoreDoor(d, ["a", "b", "c"])).toMatchObject({ score: 1, rubric: 3, label: "Strong" });
  });
  it("a missed must-have caps at Solid", () => {
    const x = door([["a", 1, true], ["b", 20]]);
    expect(scoreDoor(x, ["b"]).score).toBeGreaterThan(0.85);
    expect(scoreDoor(x, ["b"]).rubric).toBe(2);
  });
  it("ignores unknown ids and lists the most important misses first", () => {
    const r = scoreDoor(d, ["zzz"]);
    expect(r.score).toBe(0);
    expect(r.missing.map((m) => m.id)).toEqual(["a", "b", "c"]);
    expect(r.feedback).toContain("text a");
  });
  it("empty checklist scores 0", () => expect(scoreDoor(door([]), ["a"]).score).toBe(0));
  const drill = {
    doors: Array.from({ length: 7 }, (_, i) => ({ ...d, door: i + 1, name: `D${i + 1}` })),
  } as unknown as DojoDrill;
  it("overall readiness and bands", () => {
    const all = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [n, ["a", "b", "c"]]));
    expect(scoreDrill(drill, all)).toMatchObject({ readiness: 1, band: "interview-ready", improvements: [] });
    const none = scoreDrill(drill, {});
    expect(none).toMatchObject({ readiness: 0, band: "just-starting" });
    expect(none.improvements).toHaveLength(3);
    expect(none.improvements[0]).toMatchObject({ door: 1, text: "text a" });
    const half = scoreDrill(drill, { 1: ["a", "b", "c"], 2: ["a", "b", "c"], 3: ["a", "b", "c"], 4: ["a"] });
    expect(half.readiness).toBeCloseTo((9 + 2) / 21);
    expect(half.doors[3]!.rubric).toBe(2);
  });
  it("band edges", () => {
    expect(readinessBand(0.8)).toBe("interview-ready");
    expect(readinessBand(0.79)).toBe("getting-ready");
    expect(readinessBand(0.6)).toBe("getting-ready");
    expect(readinessBand(0.4)).toBe("warming-up");
    expect(readinessBand(0.39)).toBe("just-starting");
  });
});

describe("estimation", () => {
  const acc = acceptedFromAnswer(100);
  it("accepted range is 2x either way", () => expect(acc).toEqual({ min: 50, max: 200 }));
  it("full credit inside the range", () => {
    expect(scoreEstimate(100, acc, 100).verdict).toBe("spot-on");
    expect(scoreEstimate(150, acc, 100)).toMatchObject({ credit: 1, verdict: "in-range" });
    expect(scoreEstimate(50, acc, 100).credit).toBe(1);
    expect(scoreEstimate(200, acc, 100).credit).toBe(1);
  });
  it("partial credit by log distance from the range, none at a full decade", () => {
    expect(scoreEstimate(400, acc, 100).credit).toBeCloseTo(1 - Math.log10(2));
    expect(scoreEstimate(2000, acc, 100).credit).toBe(0);
    expect(scoreEstimate(25, acc, 100).credit).toBeCloseTo(1 - Math.log10(2));
    expect(scoreEstimate(1e6, acc, 100)).toMatchObject({ credit: 0, verdict: "miss" });
  });
  it("feedback is plain words", () => {
    const hi = scoreEstimate(400, acc, 100, "req/s");
    expect(hi.verdict).toBe("close");
    expect(hi.feedback).toContain("Too high by about 4x");
    expect(hi.feedback).toContain("100 req/s");
    expect(scoreEstimate(100000, acc, 100).feedback).toContain("orders of magnitude");
    expect(scoreEstimate(10, acc, 100).feedback).toContain("Too low");
    expect(scoreEstimate(0, acc, 100)).toMatchObject({ credit: 0, verdict: "miss" });
    expect(scoreEstimate(-5, acc, 100).credit).toBe(0);
    expect(scoreEstimate(Number.NaN, acc, 100).credit).toBe(0);
  });
  it("signed decades", () => {
    expect(scoreEstimate(1000, acc, 100).decadesOff).toBeCloseTo(1);
    expect(scoreEstimate(10, acc, 100).decadesOff).toBeCloseTo(-1);
  });
  it("sprint averages and counts missing guesses as 0", () => {
    const qs = [{ id: "a", answer: 100, accepted: acc }, { id: "b", answer: 10, accepted: acceptedFromAnswer(10) }];
    expect(scoreSprint(qs, { a: 100, b: 10 }).credit).toBe(1);
    expect(scoreSprint(qs, { a: 100 }).credit).toBe(0.5);
    expect(scoreSprint([], {}).credit).toBe(0);
  });
});

const gate: Pick<Gate, "passMark" | "questions"> = {
  passMark: 0.75,
  questions: [
    { id: "q1", kind: "quiz", concept: "a", difficulty: 1, prompt: "p", choices: ["x", "y"], answerIndex: 1, explanation: "e" },
    { id: "q2", kind: "trueFalse", concept: "a", difficulty: 1, statement: "s", answer: false, explanation: "e" },
    { id: "q3", kind: "estimate", concept: "b", difficulty: 1, prompt: "p", unit: "u", answer: 100, accepted: { min: 50, max: 200 }, explanation: "e" },
    { id: "q4", kind: "quiz", concept: "c", difficulty: 1, prompt: "p", choices: ["x", "y"], answerIndex: 0, explanation: "e" },
  ],
};
describe("gate", () => {
  it("grades each kind", () => {
    expect(gradeQuestion(gate.questions[0]!, 1)).toBe(1);
    expect(gradeQuestion(gate.questions[0]!, 0)).toBe(0);
    expect(gradeQuestion(gate.questions[1]!, false)).toBe(1);
    expect(gradeQuestion(gate.questions[1]!, true)).toBe(0);
    expect(gradeQuestion(gate.questions[2]!, 120)).toBe(1);
    expect(gradeQuestion(gate.questions[2]!, 400)).toBeGreaterThan(0);
    expect(gradeQuestion(gate.questions[2]!, true)).toBe(0);
    expect(gradeQuestion(gate.questions[3]!, undefined)).toBe(0);
  });
  it("pass: tests out every concept, flags the missed one for early review", () => {
    const r = evaluateGate(gate, { q1: 1, q2: false, q3: 100, q4: 1 });
    expect(r).toMatchObject({ passed: true, score: 0.75, testedOutConceptIds: ["a", "b", "c"], reviewConceptIds: ["c"], missedIds: ["q4"] });
    expect(r.feedback).toContain("tested out");
  });
  it("fail: only fully correct concepts are tested out", () => {
    const r = evaluateGate(gate, { q1: 1, q2: true, q3: 100, q4: 1 });
    expect(r.passed).toBe(false);
    expect(r.testedOutConceptIds).toEqual(["b"]);
    expect(r.reviewConceptIds).toEqual(["a", "c"]);
  });
  it("perfect and empty", () => {
    expect(evaluateGate(gate, { q1: 1, q2: false, q3: 100, q4: 0 })).toMatchObject({ score: 1, reviewConceptIds: [] });
    expect(evaluateGate(gate, {})).toMatchObject({ score: 0, passed: false, testedOutConceptIds: [] });
    expect(evaluateGate({ passMark: 0.8, questions: [] }, {}).passed).toBe(false);
  });
  it("partial credit on an estimate counts toward the score but not as correct", () => {
    const r = evaluateGate({ passMark: 0.5, questions: [gate.questions[2]!] }, { q3: 400 });
    expect(r.score).toBeGreaterThan(0.5);
    expect(r.passed).toBe(true);
    expect(r.reviewConceptIds).toEqual(["b"]);
  });
});

describe("adaptive placement", () => {
  const chapters = Array.from({ length: 12 }, (_, i) => ({ worldId: `w${Math.floor(i / 4)}`, chapterId: `c${i}` }));
  const items = chapters.flatMap((_, i) => [0, 1].map((k) => ({ id: `i${String(i).padStart(2, "0")}${k}`, concept: `k${i}`, position: i })));
  /** Run with a learner who knows everything up to and including `knows`. */
  const run = (knows: number, opts = {}) => {
    let s = startPlacement(items, chapters, opts);
    let it = nextPlacementItem(s);
    while (it) { s = answerPlacement(s, it.id, it.position <= knows); it = nextPlacementItem(s); }
    return s;
  };
  it("starts mid-curriculum", () => {
    const s = startPlacement(items, chapters);
    expect(s.target).toBe(5);
    expect(nextPlacementItem(s)!.position).toBe(5);
  });
  it("steps up on correct and down on wrong", () => {
    const s = startPlacement(items, chapters);
    const up = answerPlacement(s, nextPlacementItem(s)!.id, true);
    expect(nextPlacementItem(up)!.position).toBeGreaterThan(5);
    const down = answerPlacement(s, nextPlacementItem(s)!.id, false);
    expect(nextPlacementItem(down)!.position).toBeLessThan(5);
  });
  it("never repeats an item and ignores unknown or repeated answers", () => {
    const s = startPlacement(items, chapters);
    const a = answerPlacement(s, "nope", true);
    expect(a).toBe(s);
    const first = nextPlacementItem(s)!;
    const b = answerPlacement(s, first.id, true);
    expect(answerPlacement(b, first.id, false)).toBe(b);
    expect(nextPlacementItem(b)!.id).not.toBe(first.id);
  });
  it("stops after max items", () => {
    const s = run(-1, { minItems: 99, maxItems: 8 });
    expect(s.asked).toHaveLength(8);
    expect(placementStop(s)).toBe("max");
  });
  it("stops when the edge is pinned (confident) within 8 to 12 items", () => {
    for (const knows of [-1, 0, 3, 5, 8, 11]) {
      const s = run(knows, { maxItems: 12 });
      expect(s.asked.length).toBeLessThanOrEqual(12);
      expect(placementStop(s)).toBeDefined();
    }
    expect(placementStop(run(5, { maxItems: 12 }))).toBe("confident");
  });
  it("recommends the first chapter they did not prove", () => {
    expect(recommendStart(run(5)).position).toBe(6);
    expect(recommendStart(run(5)).chapterId).toBe("c6");
    expect(recommendStart(run(-1)).position).toBe(0);
    expect(recommendStart(run(11))).toMatchObject({ position: 11, chapterId: "c11" });
    expect(recommendStart(startPlacement(items, chapters)).stop).toBe("in-progress");
  });
  it("recommends conservatively when a lower item was missed", () => {
    let s = startPlacement(items, chapters);
    s = answerPlacement(s, "i020", false);
    s = answerPlacement(s, "i090", true);
    expect(recommendStart(s).position).toBe(2);
  });
  it("is deterministic and exhausts a tiny pool", () => {
    expect(run(4)).toEqual(run(4));
    const tiny = startPlacement([{ id: "only", concept: "k", position: 0 }], chapters);
    expect(placementStop(answerPlacement(tiny, "only", true))).toBe("exhausted");
  });
  it("handles a single chapter", () => {
    const one = startPlacement([{ id: "x", concept: "k", position: 0 }], [chapters[0]!]);
    expect(nextPlacementItem(one)!.id).toBe("x");
    expect(recommendStart(answerPlacement(one, "x", true)).position).toBe(0);
  });
  it("builds a pool from gates", () => {
    const pool = placementPool(
      [
        { id: "g0", world: "w0", chapter: "c1", questions: [{ id: "q", concept: "k1" }] },
        { id: "gw", world: "w1", questions: [{ id: "q", concept: "z" }, { id: "r", concept: "unknown" }] },
      ],
      chapters,
      { z: "c5" },
    );
    expect(pool).toEqual([
      { id: "g0/q", concept: "k1", position: 1 },
      { id: "gw/q", concept: "z", position: 5 },
    ]);
  });
});

const round: { timeLimitSec: number; items: SpeedItem[] } = {
  timeLimitSec: 60,
  items: [
    { kind: "trueFalse", id: "a", statement: "s", answer: true, explanation: "e" },
    { kind: "trueFalse", id: "b", statement: "s", answer: false, explanation: "e" },
    { kind: "pickOne", id: "c", question: "q", choices: ["x", "y"], answerIndex: 1, explanation: "e" },
    { kind: "pickOne", id: "d", question: "q", choices: ["x", "y"], answerIndex: 0, explanation: "e" },
  ],
};
describe("speed round", () => {
  it("accuracy and time bonus", () => {
    const r = scoreSpeedRound(round, [
      { itemId: "a", answer: true, atSec: 5 }, { itemId: "b", answer: false, atSec: 10 },
      { itemId: "c", answer: 1, atSec: 20 }, { itemId: "d", answer: 0, atSec: 30 },
    ]);
    expect(r).toMatchObject({ correct: 4, accuracy: 1, timeLeftFraction: 0.5, points: 400 + 100, passed: true });
  });
  it("wrong and missing answers count against accuracy", () => {
    const r = scoreSpeedRound(round, [{ itemId: "a", answer: false, atSec: 1 }, { itemId: "c", answer: 1, atSec: 2 }], 30);
    expect(r).toMatchObject({ correct: 1, accuracy: 0.25, passed: false, missedIds: ["a", "b", "d"] });
    expect(r.timeBonusPoints).toBe(Math.round(100 * 0.5 * 0.5 * 0.25));
  });
  it("answers after the time limit do not count; first answer wins", () => {
    const r = scoreSpeedRound(round, [
      { itemId: "a", answer: true, atSec: 61 }, { itemId: "b", answer: false, atSec: 3 }, { itemId: "b", answer: true, atSec: 4 },
    ]);
    expect(r.correctIds).toEqual(["b"]);
  });
  it("no time bonus when time ran out and zero answers", () => {
    expect(scoreSpeedRound(round, [], 60)).toMatchObject({ correct: 0, points: 0, timeLeftFraction: 0, timeBonusPoints: 0 });
    expect(scoreSpeedRound(round, [])).toMatchObject({ points: 0, timeLeftFraction: 1 });
    expect(scoreSpeedRound({ timeLimitSec: 60, items: [] }, []).accuracy).toBe(0);
  });
  it("80 percent passes", () => {
    const five: typeof round = { timeLimitSec: 60, items: [...round.items, { kind: "trueFalse", id: "e", statement: "s", answer: true, explanation: "e" }] };
    const answers: SpeedAnswer[] = [
      { itemId: "a", answer: true, atSec: 1 }, { itemId: "b", answer: false, atSec: 1 },
      { itemId: "e", answer: true, atSec: 1 }, { itemId: "c", answer: 1, atSec: 1 },
    ];
    const r = scoreSpeedRound(five, answers);
    expect(r.accuracy).toBe(0.8);
    expect(r.passed).toBe(true);
  });
});

const graph = {
  nodes: [
    { id: "client", kind: "client", plainName: "C", realName: "C" },
    { id: "gate", kind: "loadBalancer", plainName: "G", realName: "G" },
    { id: "kitchen", kind: "server", plainName: "K", realName: "K" },
    { id: "db", kind: "database", plainName: "D", realName: "D" },
  ],
  edges: [{ from: "client", to: "gate", latencyMs: 20 }, { from: "gate", to: "kitchen" }, { from: "kitchen", to: "db" }],
} as const;
describe("follow pip", () => {
  const g = graph as never;
  it("validates paths", () => {
    expect(pathIssues(g, ["client", "gate", "kitchen"])).toEqual([]);
    expect(pathIssues(g, ["client", "ghost"])).toEqual(['unknown node "ghost"']);
    expect(pathIssues(g, ["gate", "kitchen"])).toContain("the path must start at a client");
    expect(pathIssues(g, ["client", "kitchen"])).toEqual(['no edge from "client" to "kitchen"']);
    const bad = { ...graph, edges: [...graph.edges, { from: "client", to: "db" }] } as never;
    expect(pathIssues(bad, ["client", "db"])[0]).toContain("engine ignores");
  });
  it("adds node and edge latency", () => {
    expect(pathLatencies(g, ["client", "gate", "kitchen", "db"])).toEqual([0, 21, 33, 49]);
  });
  const beat = {
    path: ["client", "gate", "kitchen"],
    hops: [
      { at: "client", question: "q", options: ["gate", "kitchen"], explanation: "e0", latencySoFarMs: 0 },
      { at: "gate", question: "q", options: ["kitchen", "db"], explanation: "e1", latencySoFarMs: 21, latencyChoices: [2, 21] },
      { at: "kitchen", question: "q", explanation: "e2", latencySoFarMs: 33 },
    ],
  };
  it("checks a hop", () => {
    expect(checkHop(beat, 0, { next: "gate" })).toMatchObject({ nextCorrect: true, latencyCorrect: undefined, explanation: "e0" });
    expect(checkHop(beat, 0, { next: "kitchen" }).nextCorrect).toBe(false);
    expect(checkHop(beat, 1, { next: "kitchen", latencyMs: 24 })).toMatchObject({ nextCorrect: true, latencyCorrect: true });
    expect(checkHop(beat, 1, { latencyMs: 2 }).latencyCorrect).toBe(false);
    expect(checkHop(beat, 2, {}).nextCorrect).toBeUndefined();
    expect(() => checkHop(beat, 9, {})).toThrow();
  });
  it("scores a ride", () => {
    expect(scoreFollowPip(beat, [{ next: "gate" }, { next: "kitchen", latencyMs: 21 }, {}])).toEqual({ correct: 3, total: 3, score: 1 });
    expect(scoreFollowPip(beat, [])).toEqual({ correct: 0, total: 3, score: 0 });
  });
  it("matches sim pips to a path", () => {
    const pip = (ids: string[], outcome: "delivered" | "dropped" = "delivered"): Pip =>
      ({ atSec: 0, kind: "read" as const, totalMs: 1, outcome, hops: ids.map((nodeId) => ({ nodeId, latencyMs: 1, outcome: "ok" as const })) });
    const path = ["client", "gate", "kitchen"];
    expect(pipFollowsPath(pip(["client", "gate"]), path)).toBe(true);
    expect(pipFollowsPath(pip(["client", "kitchen"]), path)).toBe(false);
    expect(pipFollowsPath(pip(["client", "gate", "kitchen", "db"]), path)).toBe(false);
    expect(findPip([pip(["client"], "dropped"), pip(["client", "gate", "kitchen"])], path)?.hops).toHaveLength(3);
    expect(findPip([], path)).toBeUndefined();
  });
});

describe("config helpers", () => {
  const controls = [
    { id: "ttl", plainLabel: "p", label: "l", target: { node: "cache", setting: "hitRatioTarget" as const }, values: [{ label: "a", value: 0.2 }, { label: "b", value: 0.9 }], start: 0.2 },
    { id: "pool", plainLabel: "p", label: "l", target: { node: "kitchen", setting: "capacityRps" as const }, values: [{ label: "a", value: 1 }, { label: "b", value: 2 }], start: 1 },
    { id: "wait", plainLabel: "p", label: "l", target: { edge: { from: "kitchen", to: "cache" }, setting: "timeoutMs" as const }, values: [{ label: "a", value: 1 }, { label: "b", value: 2 }], start: 2 },
  ];
  const g = {
    nodes: [
      { id: "kitchen", kind: "server", plainName: "k", realName: "k" },
      { id: "cache", kind: "cache", plainName: "c", realName: "c", config: { warmupTauSec: 2 } },
    ],
    edges: [{ from: "kitchen", to: "cache" }],
  } as never;
  it("applies selections without mutating the input", () => {
    const before = JSON.stringify(g);
    const out = applyConfig(g, controls, { ttl: 0.9, pool: 2, wait: 1 }) as any;
    expect(out.nodes[1].config).toEqual({ warmupTauSec: 2, hitRatioTarget: 0.9 });
    expect(out.nodes[0].capacityRps).toBe(2);
    expect(out.edges[0].timeoutMs).toBe(1);
    expect(JSON.stringify(g)).toBe(before);
    expect((applyConfig(g, controls, {}) as any).nodes[1].config.hitRatioTarget).toBe(0.2);
  });
  it("starting and reference selections", () => {
    expect(startingSelection(controls)).toEqual({ ttl: 0.2, pool: 1, wait: 2 });
    expect(referenceSelection({ reference: [{ control: "ttl", value: 0.9 }] })).toEqual({ ttl: 0.9 });
  });
});

describe("readiness", () => {
  const input = {
    mastery: { a: "mastered", b: "new", c: "interview-ready" } as const,
    interviews: [{ systemId: "s1", score: 0.5 }, { systemId: "s1", score: 0.9 }],
    drills: [{ systemId: "s1", score: 0.6 }, { score: 1 }],
    systems: { s1: ["a", "c"], s2: ["b"] },
  };
  it("combines the three parts with weights", () => {
    const r = overallReadiness(input);
    expect(r.parts.mastery).toBeCloseTo((0.8 + 0 + 1) / 3);
    expect(r.parts.interviews).toBe(0.9);
    expect(r.parts.drills).toBeCloseTo(0.8);
    expect(r.readiness).toBeCloseTo(0.5 * ((0.8 + 1) / 3) + 0.35 * 0.9 + 0.15 * 0.8);
  });
  it("per system uses only that system's data", () => {
    const r = systemReadiness(input, "s1");
    expect(r.parts).toEqual({ mastery: 0.9, interviews: 0.9, drills: 0.6 });
    expect(r.readiness).toBeCloseTo(0.5 * 0.9 + 0.35 * 0.9 + 0.15 * 0.6);
    const s2 = systemReadiness(input, "s2");
    expect(s2.parts).toEqual({ mastery: 0, interviews: undefined, drills: undefined });
    expect(s2.readiness).toBe(0);
  });
  it("missing parts hand their weight to the rest", () => {
    const r = overallReadiness({ mastery: { a: "mastered" }, interviews: [], drills: [] });
    expect(r.readiness).toBeCloseTo(0.8);
    expect(r.band).toBe("interview-ready");
  });
  it("no data is zero, unknown system is zero, scores are clamped", () => {
    expect(overallReadiness({ mastery: {}, interviews: [], drills: [] })).toMatchObject({ readiness: 0, band: "just-starting" });
    expect(systemReadiness(input, "nope").readiness).toBe(0);
    expect(overallReadiness({ mastery: {}, interviews: [{ score: 7 }], drills: [] }).readiness).toBe(1);
  });
});
