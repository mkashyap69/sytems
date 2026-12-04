import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { stringify } from "yaml";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  checkCapstones, checkConfigPuzzle, checkFollowPip, checkSpotTheFlaw, compile, findRepoRoot, validateDir, type LoadedFile,
} from "../src/lib.ts";

const dir = dirname(fileURLToPath(import.meta.url));
const real = validateDir(join(findRepoRoot(dir), "content"));
const level = () => structuredClone(real.files.find((f) => f.data.id === "w2.practice-window-under-load")!.data) as any;
const beat = (type: string) => level().beats.find((b: any) => b.type === type);
const get = (id: string) => structuredClone(real.files.find((f) => f.data.id === id)!.data) as any;

describe("phase 2 content", () => {
  it("the real folder validates with the new kinds", () => {
    expect(real.errors).toEqual([]);
    const kinds = new Set(real.files.map((f) => f.data.kind));
    for (const k of ["dojoDrill", "estimationDrill", "gate"]) expect(kinds.has(k as never)).toBe(true);
    const c = compile(real.files);
    // One world-wide gate per world, W0 to W12.
    expect(Object.keys(c.gate).sort()).toEqual(Array.from({ length: 13 }, (_, i) => `gate.w${i}`).sort());
    // Every drill is a capstone drill (linked to its level) or a Grand Expedition, never both.
    const drills = Object.values(c.dojoDrill) as { id: string; level?: string; expedition?: unknown }[];
    expect(drills.map((d) => d.id)).toContain("dojo.url-shortener");
    for (const d of drills) expect(Boolean(d.level) !== Boolean(d.expedition)).toBe(true);
    expect(drills.filter((d) => d.expedition).length).toBe(21);
  });
  it("the example level does not move existing levels", () => {
    expect(level().order).toBe(90);
    const others = real.files.filter((f) => f.data.kind === "level" && f.data.chapter === "big-frontends" && f.data.id !== "w2.practice-window-under-load");
    expect(others.every((f) => (f.data as any).order < 90)).toBe(true);
  });
});

describe("configPuzzle sanity", () => {
  it("the example passes", () => expect(checkConfigPuzzle(beat("configPuzzle"))).toEqual([]));
  it("reports reference settings that fail", () => {
    const b = beat("configPuzzle");
    b.reference = [{ control: "shelf-life", value: 0.2 }, { control: "cooks", value: 1200 }];
    expect(checkConfigPuzzle(b).some((e) => e.startsWith("reference settings fail goals"))).toBe(true);
  });
  it("reports starting settings that already pass", () => {
    const b = beat("configPuzzle");
    for (const c of b.controls) c.start = c.id === "cooks" ? 2400 : 0.9;
    expect(checkConfigPuzzle(b).some((e) => e.startsWith("starting settings already pass"))).toBe(true);
  });
  it("reports goals the engine cannot check and unmatched survives", () => {
    const b = beat("configPuzzle");
    b.goals = [{ survives: { eventType: "regionOutage" } }];
    expect(checkConfigPuzzle(b)[0]).toContain("scenario has no matching event");
    b.goals = [{ monthlyCost: { max: undefined } }];
    expect(checkConfigPuzzle(b)[0]).toContain("not a goal the engine can check");
  });
  it("reports edges the engine ignores", () => {
    const b = beat("configPuzzle");
    b.graph.edges.push({ from: "client", to: "storeroom" });
    expect(checkConfigPuzzle(b)[0]).toContain("edge client -> storeroom");
  });
});

describe("followPip sanity", () => {
  it("the example passes", () => expect(checkFollowPip(beat("followPip"))).toEqual([]));
  it("reports latency that does not match the graph", () => {
    const b = beat("followPip");
    b.hops[3].latencySoFarMs = 400;
    expect(checkFollowPip(b)[0]).toContain("hops.3.latencySoFarMs is 400");
  });
  it("reports edges the engine ignores", () => {
    const b = beat("followPip");
    b.graph.edges.push({ from: "client", to: "shelf" });
    b.path = ["client", "shelf"];
    b.hops = [b.hops[0], b.hops[3]];
    expect(checkFollowPip(b)[0]).toContain("engine ignores");
  });
});

describe("spotTheFlaw sanity", () => {
  it("the example passes", () => expect(checkSpotTheFlaw(beat("spotTheFlaw"))).toEqual([]));
  it("reports a claimed single point of failure that is not one", () => {
    const b = beat("spotTheFlaw");
    b.graph.nodes.push({ id: "kitchen2", kind: "server", plainName: "K2", realName: "K2" });
    b.graph.edges.push({ from: "client", to: "kitchen2" }, { from: "kitchen2", to: "storeroom" });
    expect(checkSpotTheFlaw(b)[0]).toContain('"kitchen" is a single point of failure');
  });
  it("reports a missing-cache claim when a cache exists, and a decoy that is a real flaw", () => {
    const b = beat("spotTheFlaw");
    b.graph.nodes.push({ id: "shelf", kind: "cache", plainName: "S", realName: "S" });
    b.graph.edges = [{ from: "client", to: "kitchen" }, { from: "kitchen", to: "shelf" }, { from: "shelf", to: "storeroom" }];
    const errs = checkSpotTheFlaw(b);
    expect(errs.some((e) => e.includes("no cache but a cache is on the read path"))).toBe(true);
    b.decoys = [{ target: { node: "kitchen" }, explanation: "x" }];
    expect(checkSpotTheFlaw(b).some((e) => e.startsWith("decoys.0"))).toBe(true);
  });
  it("settings-only designs have nothing to check", () => {
    const b = beat("spotTheFlaw");
    delete b.graph;
    expect(checkSpotTheFlaw(b)).toEqual([]);
  });
});

describe("references", () => {
  const run = (mut: (files: LoadedFile[]) => void) => {
    const files = structuredClone(real.files);
    mut(files);
    return files;
  };
  it("capstone: at most one per chapter", () => {
    const files = run((fs) => {
      for (const f of fs)
        if (f.data.kind === "level" && f.data.chapter === "big-frontends") (f.data as any).capstone = true;
    });
    const errs = checkCapstones(files);
    expect(errs.length).toBeGreaterThan(0);
    expect(errs[0]).toContain("second capstone in chapter");
    expect(checkCapstones(real.files)).toEqual([]);
  });
});

describe("expeditions", () => {
  const expedition = (number: number) => ({
    number, title: "News feed", requires: ["w4", "w5"],
    incidents: [1, 2].map((i) => ({ id: `inc-${i}`, event: "A spike hits.", question: "What now?", options: [{ text: "Scale out", correct: true }, { text: "Wait", correct: false }], explanation: "Add capacity." })),
  });
  const write = (dirPath: string, name: string, number: number) => {
    const d = get("dojo.url-shortener");
    d.id = `dojo.${name}`;
    d.expedition = expedition(number);
    writeFileSync(join(dirPath, `${name}.yaml`), stringify(d));
  };
  it("accepts distinct numbers and worlds that do not exist yet", () => {
    const tmp = mkdtempSync(join(tmpdir(), "content-exp-"));
    try {
      write(tmp, "a", 1); write(tmp, "b", 2);
      expect(validateDir(tmp).errors.filter((e) => e.includes("expedition"))).toEqual([]);
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  });
  it("rejects a duplicate expedition number", () => {
    const tmp = mkdtempSync(join(tmpdir(), "content-exp-"));
    try {
      write(tmp, "a", 3); write(tmp, "b", 3);
      expect(validateDir(tmp).errors.some((e) => e.includes("duplicate expedition number 3"))).toBe(true);
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  });
});

describe("validateDir on bad phase 2 files", () => {
  const bad = validateDir(join(dir, "fixtures", "phase2-bad")).errors;
  it("reports unknown references with paths", () => {
    const has = (s: string) => expect(bad.some((e) => e.includes(s)), `${s} in ${JSON.stringify(bad)}`).toBe(true);
    has('drill.yaml: concepts.0 unknown concept "ghost"');
    has('drill.yaml: level unknown level "w9.nope"');
    has('est.yaml: concepts.0 unknown concept "ghost"');
    has('gate-bad-world.yaml: world unknown world "w9"');
    has('gate-bad-chapter.yaml: chapter unknown chapter "nope" in world w0');
    has('gate-bad-chapter.yaml: questions.0.concept unknown concept "ghost"');
    has('gate-uncovered.yaml: questions do not cover concept "extra"');
    has('gate-uncovered.yaml: questions.5.concept "elsewhere" is not taught in this gate\'s scope');
    has('level.yaml: beats.2.items.0.concept unknown concept "ghost"');
  });
});
