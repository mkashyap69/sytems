import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { ContentFileSchema, LevelSchema } from "../src/index.js";

const dir = dirname(fileURLToPath(import.meta.url));
// yaml is not a dependency of this package (no new deps); borrow the CLI's copy for tests only.
const { parse } = createRequire(join(dir, "../../../tools/content-cli/package.json"))("yaml") as {
  parse: (s: string) => unknown;
};
const load = (rel: string): any => parse(readFileSync(join(dir, "../../../content", rel), "utf8"));
const paths = (r: { success: boolean; error?: { issues: { path: (string | number)[]; message: string }[] } }) =>
  (r.error?.issues ?? []).map((i) => `${i.path.join(".")}: ${i.message}`);

describe("content schema", () => {
  it("accepts the sample level, concept, term, world", () => {
    for (const f of [
      "worlds/w1/levels/ready-shelf.yaml",
      "concepts/cache.yaml",
      "terms/ready-shelf.yaml",
      "worlds/w1/world.yaml",
    ])
      expect(ContentFileSchema.safeParse(load(f)).success, f).toBe(true);
  });

  it("rejects unknown kind", () => {
    const r = ContentFileSchema.safeParse({ kind: "nope" });
    expect(paths(r)[0]).toContain("kind");
  });

  it("rejects bad world id", () => {
    const r = ContentFileSchema.safeParse({ kind: "world", id: "w13", title: "x", order: 1, chapters: [{ id: "c1", title: "c" }] });
    expect(paths(r)[0]).toMatch(/^id: world id must be/);
  });

  it("rejects wrong beat order with a path", () => {
    const lvl = load("worlds/w1/levels/ready-shelf.yaml");
    [lvl.beats[0], lvl.beats[1]] = [lvl.beats[1], lvl.beats[0]];
    expect(paths(LevelSchema.safeParse(lvl)).some((p) => p.startsWith("beats.0.beat:"))).toBe(true);
  });

  it("rejects fewer than 7 beats", () => {
    const lvl = load("worlds/w1/levels/ready-shelf.yaml");
    lvl.beats.pop();
    expect(paths(LevelSchema.safeParse(lvl))[0]).toMatch(/^beats: .*7 beats/);
  });

  it("rejects a bad goal and an edge to an unknown node", () => {
    const lvl = load("worlds/w1/levels/ready-shelf.yaml");
    lvl.beats[3].goals.push({ p99LatencyMs: { max: -1 } });
    lvl.beats[3].starter.edges.push({ from: "client", to: "ghost" });
    const p = paths(ContentFileSchema.safeParse(lvl));
    expect(p.some((x) => x.startsWith("beats.3.goals.3"))).toBe(true);
    expect(p.some((x) => x.startsWith("beats.3.starter.edges.3.to: unknown node"))).toBe(true);
  });

  it("rejects an unknown node kind in the palette", () => {
    const lvl = load("worlds/w1/levels/ready-shelf.yaml");
    lvl.beats[3].palette = ["toaster"];
    expect(paths(LevelSchema.safeParse(lvl))[0]).toMatch(/^beats\.3\.palette\.0/);
  });

  it("requires a solution and rejects solution edges to unknown nodes", () => {
    const lvl = load("worlds/w1/levels/ready-shelf.yaml");
    lvl.beats[3].solution.edges.push({ from: "shelf", to: "ghost" });
    expect(paths(LevelSchema.safeParse(lvl)).some((x) => x.startsWith("beats.3.solution.edges.2.to: unknown node"))).toBe(true);
    const lvl2 = load("worlds/w1/levels/ready-shelf.yaml");
    delete lvl2.beats[3].solution;
    expect(paths(LevelSchema.safeParse(lvl2))[0]).toMatch(/^beats\.3\.solution/);
  });

  it("requires a spike block for the spike curve", () => {
    const lvl = load("worlds/w1/levels/ready-shelf.yaml");
    delete lvl.beats[3].scenario.spike;
    expect(paths(LevelSchema.safeParse(lvl)).some((x) => x.startsWith("beats.3.scenario.spike"))).toBe(true);
  });

  it("validates scenario event targets and times", () => {
    const lvl = load("worlds/w1/levels/ready-shelf.yaml");
    lvl.beats[3].scenario.events = [
      { atSec: 5, type: "crash", target: "ghost" },
      { atSec: 999, type: "crash", target: "shelf" },
    ];
    const p = paths(LevelSchema.safeParse(lvl));
    expect(p.some((x) => x.startsWith("beats.3.scenario.events.0.target: unknown node"))).toBe(true);
    expect(p.some((x) => x.startsWith("beats.3.scenario.events.1.atSec"))).toBe(true);
  });

  it("requires exactly 3 recap bullets", () => {
    const lvl = load("worlds/w1/levels/ready-shelf.yaml");
    lvl.beats[6].recap.pop();
    expect(paths(LevelSchema.safeParse(lvl))[0]).toMatch(/^beats\.6\.recap/);
  });
});

describe("build beat: new kinds, zones, edge options, events", () => {
  const withBuild = (mut: (b: any) => void) => {
    const lvl = load("worlds/w1/levels/ready-shelf.yaml");
    const b = lvl.beats[3];
    mut(b);
    return paths(LevelSchema.safeParse(lvl));
  };
  it("accepts new kinds, config, zones, edge options and event types", () => {
    const p = withBuild((b) => {
      b.palette.push("cdn", "rateLimiter", "queue", "worker", "readReplica", "shard", "objectStore", "searchIndex");
      b.solution.nodes.push(
        { id: "edge-cache", kind: "cdn", plainName: "Kiosk", realName: "CDN", zone: "a", config: { hitRatioTarget: 0.8, cacheableShare: 0.5 } },
        { id: "wing", kind: "shard", plainName: "Wing", realName: "Shard", zone: "b", config: { skew: 0.3 } },
      );
      b.solution.edges.push({ from: "client", to: "edge-cache", latencyMs: 20, timeoutMs: 300, retries: 2, circuitBreaker: { openSec: 3 } });
      b.scenario = { readRps: 100, writeRps: 10, events: [
        { atSec: 5, type: "zoneOutage", zone: "a", durationSec: 5 },
        { atSec: 5, type: "partition", zone: "a", zoneB: "b" },
        { atSec: 5, type: "trafficSpike", multiplier: 3, durationSec: 2 },
        { atSec: 5, type: "hotKey", target: "wing", share: 0.6 },
        { atSec: 5, type: "badDeploy", target: "edge-cache", errorRate: 0.3, durationSec: 4 },
        { atSec: 5, type: "regionOutage" },
      ] };
      b.goals.push({ queueLagSec: { max: 5 } }, { staleReadRate: { max: 0.1 } }, { monthlyCost: { max: 900 } }, { availability: { min: 0.99 } });
    });
    expect(p).toEqual([]);
  });
  it("rejects config that does not fit the kind, bad events and unknown zones", () => {
    const p = withBuild((b) => {
      b.starter.nodes[0].config = { limitRps: 5 };
      b.scenario = { readRps: 1, writeRps: 0, events: [
        { atSec: 1, type: "zoneOutage" },
        { atSec: 1, type: "trafficSpike", multiplier: 2 },
        { atSec: 1, type: "partition", zone: "q", zoneB: "r" },
        { atSec: 1, type: "crash", target: "client", zone: "a" },
      ] };
    });
    expect(p.some((x) => x.includes('"limitRps" does not apply to kind "client"'))).toBe(true);
    expect(p.some((x) => x.startsWith("beats.3.scenario.events.0.zone: zoneOutage needs zone"))).toBe(true);
    expect(p.some((x) => x.startsWith("beats.3.scenario.events.1.durationSec"))).toBe(true);
    expect(p.some((x) => x.includes('no node is in zone "q"'))).toBe(true);
    expect(p.some((x) => x.includes("zone does not apply to crash"))).toBe(true);
  });
});
