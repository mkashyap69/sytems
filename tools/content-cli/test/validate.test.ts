import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkBuildBeat, checkLevelOrders, compile, findRepoRoot, uncoveredConcepts, validateDir } from "../src/lib.ts";

const dir = dirname(fileURLToPath(import.meta.url));
const fx = (n: string) => join(dir, "fixtures", n);

describe("validateDir", () => {
  it("passes a good folder", () => {
    const r = validateDir(fx("good"));
    expect(r.errors).toEqual([]);
    expect(r.fileCount).toBe(4);
  });

  it("reports schema, duplicate id and reference errors with paths", () => {
    const e = validateDir(fx("bad")).errors;
    expect(e).toContain("terms/missing-real.yaml: real Required");
    expect(e.some((x) => x.startsWith("terms/dup-b.yaml: id duplicate term"))).toBe(true);
    expect(e).toContain('concepts/unknown-prereq.yaml: prerequisites.0 unknown concept "nothing-here"');
    expect(e).toContain('worlds/level-bad-refs.yaml: concepts.0 unknown concept "ghost"');
    expect(e).toContain('worlds/level-bad-refs.yaml: world unknown world "w9"');
    expect(e.some((x) => x.startsWith("worlds/not-yaml.yaml: yaml"))).toBe(true);
  });

  it("validates the real content folder", () => {
    const r = validateDir(join(findRepoRoot(dir), "content"));
    expect(r.errors).toEqual([]);
  });

  it("scenario sanity: the real level starter fails and its solution passes", () => {
    const r = validateDir(join(findRepoRoot(dir), "content"));
    const lvl = r.files.map((f) => f.data).find((d) => d.kind === "level" && d.id === "w1.ready-shelf");
    const build = lvl && lvl.kind === "level" ? lvl.beats.find((b) => b.type === "build") : undefined;
    expect(build?.type).toBe("build");
    if (build?.type !== "build") return;
    expect(checkBuildBeat(build)).toEqual([]);
  });

  it("scenario sanity: reports a solution that does not pass", () => {
    const r = validateDir(join(findRepoRoot(dir), "content"));
    const lvl = r.files.map((f) => f.data).find((d) => d.kind === "level");
    const build = lvl && lvl.kind === "level" ? lvl.beats.find((b) => b.type === "build") : undefined;
    if (build?.type !== "build") throw new Error("no build beat");
    const broken = { ...build, solution: { nodes: [], edges: [{ from: "client", to: "hostgate" }] } };
    const e = checkBuildBeat(broken);
    expect(e.some((x) => x.startsWith("reference solution fails goals"))).toBe(true);
  });

  it("scenario sanity: reports a starter that already passes", () => {
    const r = validateDir(join(findRepoRoot(dir), "content"));
    const lvl = r.files.map((f) => f.data).find((d) => d.kind === "level");
    const build = lvl && lvl.kind === "level" ? lvl.beats.find((b) => b.type === "build") : undefined;
    if (build?.type !== "build") throw new Error("no build beat");
    const easy = {
      ...build,
      starter: {
        nodes: [...build.starter.nodes, ...build.solution.nodes],
        edges: [...build.starter.edges, ...build.solution.edges],
      },
    };
    expect(checkBuildBeat(easy).some((x) => x.includes("trivially solved"))).toBe(true);
  });

  it("scenario sanity: survives goal needs a matching scenario event", () => {
    const r = validateDir(join(findRepoRoot(dir), "content"));
    const lvl = r.files.map((f) => f.data).find((d) => d.kind === "level");
    const build = lvl && lvl.kind === "level" ? lvl.beats.find((b) => b.type === "build") : undefined;
    if (build?.type !== "build") throw new Error("no build beat");
    const bad = { ...build, goals: [...build.goals, { survives: { eventType: "crash" } }] };
    expect(checkBuildBeat(bad).some((x) => x.includes("no matching event"))).toBe(true);
  });

  it("compiles by kind and id and reports coverage", () => {
    const r = validateDir(fx("good"));
    expect(Object.keys(compile(r.files).concept).sort()).toEqual(["cache", "request"]);
    expect(uncoveredConcepts(r.files)).toEqual(["cache", "request"]);
  });
});

describe("checkLevelOrders", () => {
  const real = validateDir(join(findRepoRoot(dir), "content")).files.filter((f) => f.data.kind === "level");
  const base = real[0]!;
  const copy = (path: string, id: string, order: number | undefined, chapter?: string): (typeof real)[number] => ({
    path,
    data: { ...(base.data as object), id, order, ...(chapter ? { chapter } : {}) } as (typeof real)[number]["data"],
  });
  it("accepts the real content", () => {
    expect(checkLevelOrders(real)).toEqual([]);
  });
  it("reports the same order twice in one chapter, but not across chapters", () => {
    expect(checkLevelOrders([copy("a.yaml", "w0.a", 1), copy("b.yaml", "w0.b", 1)])).toEqual([
      expect.stringContaining("b.yaml: order duplicate order 1"),
    ]);
    expect(checkLevelOrders([copy("a.yaml", "w0.a", 1), copy("b.yaml", "w0.b", 1, "other")])).toEqual([]);
    expect(checkLevelOrders([copy("a.yaml", "w0.a", undefined), copy("b.yaml", "w0.b", undefined)])).toEqual([]);
  });
});
