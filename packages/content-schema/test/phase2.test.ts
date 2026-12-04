import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { ContentFileSchema, LevelSchema } from "../src/index.js";

const dir = dirname(fileURLToPath(import.meta.url));
const { parse } = createRequire(join(dir, "../../../tools/content-cli/package.json"))("yaml") as { parse: (s: string) => unknown };
const load = (rel: string): any => parse(readFileSync(join(dir, "../../../content", rel), "utf8"));
const LEVEL = "worlds/w2/levels/practice-window-under-load.yaml";
const issues = (v: unknown) => {
  const r = ContentFileSchema.safeParse(v);
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
};
/** Clone the example level, mutate one beat, return issue strings. */
const mutate = (beatIndex: number, fn: (b: any) => void, top?: (l: any) => void) => {
  const l = structuredClone(load(LEVEL));
  fn(l.beats[beatIndex]);
  top?.(l);
  return issues(l);
};
const has = (list: string[], needle: string) => expect(list.some((x) => x.includes(needle)), `${needle} in ${JSON.stringify(list)}`).toBe(true);
const PIP = 1, SPEED = 2, CONFIG = 3, FLAW = 4, EST = 5;

describe("phase 2 examples", () => {
  it("all examples validate", () => {
    expect(issues(load(LEVEL))).toEqual([]);
    for (const f of ["dojo/url-shortener.yaml", "dojo/estimation-gym-1.yaml", "gates/w0-gate.yaml"]) expect(issues(load(f)), f).toEqual([]);
  });
  it("boss and capstone are optional booleans", () => {
    expect(mutate(0, () => {}, (l) => { l.boss = true; l.capstone = true; })).toEqual([]);
    has(mutate(0, () => {}, (l) => { l.boss = "yes"; }), "boss");
    expect(LevelSchema.safeParse(load(LEVEL)).success).toBe(true);
  });
});

describe("estimationSprint", () => {
  it("rejects answer outside accepted range", () => has(mutate(EST, (b) => { b.quantities[0].answer = 5000; }), "answer must sit inside"));
  it("rejects inverted range", () => has(mutate(EST, (b) => { b.quantities[0].accepted = { min: 300, max: 10 }; }), "accepted.min must not be above"));
  it("rejects scale that misses the range", () => has(mutate(EST, (b) => { b.quantities[0].scale = { min: 100, max: 200 }; }), "scale must contain"));
  it("rejects inverted scale", () => has(mutate(EST, (b) => { b.quantities[0].scale = { min: 9, max: 2 }; }), "scale.min must be below"));
  it("rejects duplicate ids", () => has(mutate(EST, (b) => { b.quantities[1].id = b.quantities[0].id; }), "duplicate quantity id"));
  it("needs steps and a plain label", () => {
    const e = mutate(EST, (b) => { b.quantities[0].steps = []; delete b.quantities[0].plainLabel; });
    has(e, "steps"); has(e, "plainLabel");
  });
  it("rejects non-positive answers", () => has(mutate(EST, (b) => { b.quantities[0].answer = 0; }), "answer"));
});

describe("followPip", () => {
  it("rejects unknown path node", () => has(mutate(PIP, (b) => { b.path[1] = "nowhere"; }), 'unknown node "nowhere"'));
  it("rejects a path not starting at a client", () => has(mutate(PIP, (b) => { b.path = ["hostgate", "kitchen"]; b.hops = b.hops.slice(1, 3); }), "start at a client"));
  it("rejects a missing edge", () => has(mutate(PIP, (b) => { b.path = ["client", "kitchen", "shelf", "shelf"]; }), "no edge"));
  it("needs one hop per stop", () => has(mutate(PIP, (b) => { b.hops.pop(); }), "one hop per path stop"));
  it("hop order must match path", () => has(mutate(PIP, (b) => { b.hops[1].at = "kitchen"; }), "hop 2 must be at"));
  it("latency cannot go down", () => has(mutate(PIP, (b) => { b.hops[2].latencySoFarMs = 5; }), "cannot go down"));
  it("options required except the last hop", () => {
    has(mutate(PIP, (b) => { delete b.hops[0].options; }), "needs options");
    has(mutate(PIP, (b) => { b.hops[3].options = ["kitchen", "shelf"]; }), "no next building");
  });
  it("options must include the real next stop and be distinct, known nodes", () => {
    has(mutate(PIP, (b) => { b.hops[0].options = ["kitchen", "storeroom"]; }), 'include the next stop "hostgate"');
    has(mutate(PIP, (b) => { b.hops[0].options = ["hostgate", "hostgate"]; }), "different from each other");
    has(mutate(PIP, (b) => { b.hops[0].options = ["hostgate", "ghost"]; }), 'unknown node "ghost"');
  });
  it("latencyChoices must include the answer", () => has(mutate(PIP, (b) => { b.hops[1].latencyChoices = [1, 2]; }), "latencyChoices must include"));
});

describe("spotTheFlaw", () => {
  it("needs a graph or settings", () => has(mutate(FLAW, (b) => { delete b.graph; b.flaws = [{ ...b.flaws[0], target: { setting: "x" } }]; }), "give a graph, settings, or both"));
  it("rejects unknown targets", () => {
    has(mutate(FLAW, (b) => { b.flaws[0].target = { node: "ghost" }; }), 'unknown node "ghost"');
    has(mutate(FLAW, (b) => { b.flaws[2].target = { edge: { from: "client", to: "storeroom" } }; }), "no edge from");
    has(mutate(FLAW, (b) => { b.flaws[0].target = { setting: "ttl" }; }), 'unknown setting "ttl"');
  });
  it("accepts settings-only designs", () => {
    expect(mutate(FLAW, (b) => {
      delete b.graph;
      b.settings = [{ id: "ttl", label: "TTL", value: "0 s" }];
      b.flaws = [{ ...b.flaws[0], kind: "other", target: { setting: "ttl" } }];
      b.decoys = [];
    })).toEqual([]);
  });
  it("rejects duplicate ids and shared targets", () => {
    has(mutate(FLAW, (b) => { b.flaws[1].id = b.flaws[0].id; }), "duplicate flaw id");
    has(mutate(FLAW, (b) => { b.flaws[1].target = b.flaws[0].target; }), "same thing");
  });
  it("decoy cannot be a flaw", () => has(mutate(FLAW, (b) => { b.decoys[0].target = { node: "kitchen" }; }), "decoy cannot be a planted flaw"));
  it("kind and target must agree", () => {
    has(mutate(FLAW, (b) => { b.flaws[0].kind = "hotShard"; }), "must point at a shard");
    has(mutate(FLAW, (b) => { b.flaws[0].kind = "unboundedQueue"; }), "must point at a queue");
    has(mutate(FLAW, (b) => { b.flaws[2].kind = "retryStorm"; }), "edge that retries");
    has(mutate(FLAW, (b) => { b.flaws[2].kind = "noTimeout"; b.graph.edges[1].timeoutMs = 100; }), "no timeout");
    has(mutate(FLAW, (b) => { b.flaws[0].kind = "staleReads"; }), "replica, cache, CDN");
  });
  it("needs at least one flaw and plain-words fields", () => {
    has(mutate(FLAW, (b) => { b.flaws = []; }), "flaws");
    has(mutate(FLAW, (b) => { delete b.flaws[0].plain; }), "plain");
  });
});

describe("configPuzzle", () => {
  it("setting must fit the node kind", () => has(mutate(CONFIG, (b) => { b.controls[0].target = { node: "kitchen", setting: "hitRatioTarget" }; }), "does not apply to kind"));
  it("rejects unknown node and edge", () => {
    has(mutate(CONFIG, (b) => { b.controls[0].target.node = "ghost"; }), 'unknown node "ghost"');
    has(mutate(CONFIG, (b) => { b.controls[0].target = { edge: { from: "client", to: "shelf" }, setting: "timeoutMs" }; }), "no edge from");
  });
  it("values must be valid for the setting and distinct", () => {
    has(mutate(CONFIG, (b) => { b.controls[0].values[1].value = 1.5; }), "not a valid hitRatioTarget");
    has(mutate(CONFIG, (b) => { b.controls[0].values[1].value = 0.2; }), "duplicate value");
  });
  it("start must be an allowed value", () => has(mutate(CONFIG, (b) => { b.controls[0].start = 0.33; }), "start must be one of"));
  it("reference must cover each control once with allowed values", () => {
    has(mutate(CONFIG, (b) => { b.reference.pop(); }), "missing control");
    has(mutate(CONFIG, (b) => { b.reference[1].control = "shelf-life"; }), "appears twice");
    has(mutate(CONFIG, (b) => { b.reference[0].value = 0.55; }), "not one of the control's values");
    has(mutate(CONFIG, (b) => { b.reference[0].control = "ghost"; }), 'unknown control "ghost"');
  });
  it("reference must differ from the start", () => has(mutate(CONFIG, (b) => { b.reference = [{ control: "shelf-life", value: 0.2 }, { control: "cooks", value: 400 }]; }), "nothing to solve"));
  it("duplicate control ids and empty goals", () => {
    has(mutate(CONFIG, (b) => { b.controls[1].id = "shelf-life"; }), "duplicate control id");
    has(mutate(CONFIG, (b) => { b.goals = []; }), "goals");
  });
  it("accepts edge settings", () => {
    expect(mutate(CONFIG, (b) => {
      b.controls.push({ id: "wait", plainLabel: "How long to wait", label: "Timeout", target: { edge: { from: "kitchen", to: "shelf" }, setting: "timeoutMs" }, values: [{ label: "50 ms", value: 50 }, { label: "500 ms", value: 500 }], start: 500 });
      b.reference.push({ control: "wait", value: 50 });
    })).toEqual([]);
    has(mutate(CONFIG, (b) => {
      b.controls.push({ id: "wait", plainLabel: "x", label: "y", target: { edge: { from: "kitchen", to: "shelf" }, setting: "retries" }, values: [{ label: "a", value: 2.5 }, { label: "b", value: 1 }], start: 1 });
      b.reference.push({ control: "wait", value: 1 });
    }), "not a valid retries");
  });
});

describe("speedRound", () => {
  it("time limit needs 2 seconds per item", () => has(mutate(SPEED, (b) => { b.timeLimitSec = 10; b.items.push(...b.items.map((i: any) => ({ ...i, id: i.id + "2" }))); }), "at least 2 seconds per item"));
  it("limits the time range", () => { has(mutate(SPEED, (b) => { b.timeLimitSec = 5; }), "timeLimitSec"); has(mutate(SPEED, (b) => { b.timeLimitSec = 601; }), "timeLimitSec"); });
  it("needs 3 to 30 items", () => has(mutate(SPEED, (b) => { b.items = b.items.slice(0, 2); }), "items"));
  it("pickOne answerIndex must be inside choices", () => has(mutate(SPEED, (b) => { b.items[2].answerIndex = 7; }), "answerIndex is outside"));
  it("duplicate ids", () => has(mutate(SPEED, (b) => { b.items[1].id = b.items[0].id; }), "duplicate item id"));
  it("unknown item kind", () => has(mutate(SPEED, (b) => { b.items[0].kind = "essay"; }), "items"));
});

describe("dojoDrill", () => {
  const drill = () => structuredClone(load("dojo/url-shortener.yaml"));
  it("needs exactly 7 doors", () => { const d = drill(); d.doors.pop(); has(issues(d), "exactly 7 doors"); });
  it("doors are numbered and named in order", () => {
    let d = drill(); d.doors[2].door = 5; has(issues(d), "must be numbered 3");
    d = drill(); d.doors[0].name = "Estimate"; has(issues(d), 'must be "Clarify"');
  });
  it("checklist rules", () => {
    let d = drill(); d.doors[0].checklist[1].id = d.doors[0].checklist[0].id; has(issues(d), "duplicate checklist id");
    d = drill(); d.doors[0].checklist = d.doors[0].checklist.slice(0, 2); has(issues(d), "checklist");
    d = drill(); d.doors[0].checklist[0].weight = 0; has(issues(d), "weight");
    d = drill(); d.doors[0].modelAnswer = []; has(issues(d), "modelAnswer");
  });
});

describe("expedition", () => {
  const drill = () => {
    const d = structuredClone(load("dojo/url-shortener.yaml"));
    d.expedition = {
      number: 4, title: "News feed", requires: ["w4"],
      incidents: [1, 2].map((i) => ({
        id: `inc-${i}`, event: "A spike hits.", question: "What now?",
        options: [{ text: "Scale out", correct: true }, { text: "Wait", correct: false }], explanation: "Add capacity.",
      })),
    };
    return d;
  };
  it("a drill without an expedition still validates", () => expect(issues(load("dojo/url-shortener.yaml"))).toEqual([]));
  it("a valid expedition validates", () => expect(issues(drill())).toEqual([]));
  it("number is 1..21", () => {
    let d = drill(); d.expedition.number = 0; has(issues(d), "expedition.number");
    d = drill(); d.expedition.number = 22; has(issues(d), "expedition.number");
    d = drill(); d.expedition.number = 21; expect(issues(d)).toEqual([]);
  });
  it("requires valid world ids, at least one", () => {
    let d = drill(); d.expedition.requires = []; has(issues(d), "expedition.requires");
    d = drill(); d.expedition.requires = ["w13"]; has(issues(d), "world id");
  });
  it("2 to 5 incidents", () => {
    let d = drill(); d.expedition.incidents = d.expedition.incidents.slice(0, 1); has(issues(d), "expedition.incidents");
    d = drill(); d.expedition.incidents = Array.from({ length: 6 }, (_, i) => ({ ...d.expedition.incidents[0], id: `i-${i}` })); has(issues(d), "expedition.incidents");
  });
  it("incident ids are unique", () => { const d = drill(); d.expedition.incidents[1].id = "inc-1"; has(issues(d), "duplicate incident id"); });
  it("2 to 4 options with a correct one", () => {
    let d = drill(); d.expedition.incidents[0].options[0].correct = false; has(issues(d), "at least one correct");
    d = drill(); d.expedition.incidents[0].options = d.expedition.incidents[0].options.slice(0, 1); has(issues(d), "options");
    d = drill(); d.expedition.incidents[0].options = Array.from({ length: 5 }, () => ({ text: "x", correct: true })); has(issues(d), "options");
  });
});

describe("estimationDrill", () => {
  const drill = () => structuredClone(load("dojo/estimation-gym-1.yaml"));
  it("rules", () => {
    let d = drill(); d.items[0].answer = 1; has(issues(d), "answer must sit inside");
    d = drill(); d.items[1].id = d.items[0].id; has(issues(d), "duplicate item id");
    d = drill(); d.items = d.items.slice(0, 2); has(issues(d), "items");
    d = drill(); d.items[0].category = "weather"; has(issues(d), "category");
    d = drill(); d.items[0].difficulty = 4; has(issues(d), "difficulty");
    d = drill(); delete d.items[0].scenario; has(issues(d), "scenario");
  });
});

describe("gate", () => {
  const gate = () => structuredClone(load("gates/w0-gate.yaml"));
  it("defaults the pass mark", () => { const g = gate(); delete g.passMark; expect((ContentFileSchema.parse(g) as any).passMark).toBe(0.8); });
  it("needs 6 to 10 questions", () => {
    let g = gate(); g.questions = g.questions.slice(0, 5); has(issues(g), "questions");
    g = gate(); g.questions = [...g.questions, ...g.questions.slice(0, 3).map((q: any, i: number) => ({ ...q, id: `x${i}` }))]; has(issues(g), "questions");
  });
  it("mixes at least 2 kinds", () => {
    const g = gate();
    g.questions = g.questions.map((q: any, i: number) => ({ id: q.id, kind: "trueFalse", concept: q.concept, statement: `s${i}`, answer: true, explanation: "e" }));
    has(issues(g), "mixes at least 2 question kinds");
  });
  it("question rules", () => {
    let g = gate(); g.questions[1].answerIndex = 9; has(issues(g), "answerIndex is outside");
    g = gate(); g.questions[1].id = g.questions[0].id; has(issues(g), "duplicate question id");
    g = gate(); g.questions[3].answer = 500; has(issues(g), "answer must sit inside");
    g = gate(); g.questions[3].accepted = { min: 9, max: 2 }; has(issues(g), "accepted.min must not be above");
    g = gate(); delete g.questions[0].concept; has(issues(g), "concept");
    g = gate(); g.questions[0].difficulty = 6; has(issues(g), "difficulty");
  });
  it("pass mark must be in (0, 1]", () => { const g = gate(); g.passMark = 0; has(issues(g), "passMark"); g.passMark = 1.2; has(issues(g), "passMark"); });
  it("world id is checked", () => { const g = gate(); g.world = "w13"; has(issues(g), "world id must be"); });
});
