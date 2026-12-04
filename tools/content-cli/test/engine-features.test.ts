import { describe, expect, it } from "vitest";
import { NODE_KIND_IDS as SCHEMA_KINDS, type BuildBeat } from "@stackopolis/content-schema";
import { NODE_KIND_IDS as ENGINE_KINDS } from "@stackopolis/sim-engine";
import { checkBuildBeat } from "../src/lib.ts";

const n = (id: string, kind: string, extra: object = {}) => ({ id, kind, plainName: id, realName: kind, ...extra }) as never;

function beat(over: Partial<BuildBeat>): BuildBeat {
  return {
    beat: "play", type: "build", prompt: "x", hints: [], palette: ["server", "database"],
    starter: { nodes: [], edges: [] }, solution: { nodes: [], edges: [{ from: "client", to: "client" }] },
    goals: [{ errorRate: { max: 0.05 } }], ...over,
  } as BuildBeat;
}

describe("checkBuildBeat with engine v1 kinds", () => {
  it("schema and engine agree on node kinds", () => {
    expect([...SCHEMA_KINDS].sort()).toEqual([...ENGINE_KINDS].sort());
  });

  // Two zones survive a zone outage; one zone does not.
  const zoneBeat = beat({
    palette: ["loadBalancer", "server", "database"],
    starter: {
      nodes: [n("client", "client"), n("lb-a", "loadBalancer", { zone: "a" }), n("s-a", "server", { zone: "a" }), n("db-a", "database", { zone: "a" })],
      edges: [{ from: "client", to: "lb-a" }, { from: "lb-a", to: "s-a" }, { from: "s-a", to: "db-a" }],
    },
    solution: {
      nodes: [n("lb-b", "loadBalancer", { zone: "b" }), n("s-b", "server", { zone: "b" }), n("db-b", "database", { zone: "b" })],
      edges: [{ from: "client", to: "lb-b" }, { from: "lb-b", to: "s-b" }, { from: "s-b", to: "db-b" }],
    },
    goals: [{ survives: { eventType: "zoneOutage" } }],
    scenario: { readRps: 200, writeRps: 0, curve: "steady", events: [{ atSec: 10, type: "zoneOutage", zone: "a" }] },
  } as never);

  it("accepts a zone-outage level whose solution adds the second zone", () => {
    expect(checkBuildBeat(zoneBeat)).toEqual([]);
  });

  it("accepts a queue level and a rate-limiter level", () => {
    const queueBeat = beat({
      starter: {
        nodes: [n("client", "client"), n("s", "server", { capacityRps: 5000 }), n("db", "database")],
        edges: [{ from: "client", to: "s" }, { from: "s", to: "db" }],
      },
      solution: {
        nodes: [n("q", "queue"), n("w", "worker"), n("w2", "worker")],
        edges: [{ from: "s", to: "q" }, { from: "q", to: "w" }, { from: "q", to: "w2" }, { from: "w", to: "db" }, { from: "w2", to: "db" }],
      },
      palette: ["queue", "worker"],
      goals: [{ errorRate: { max: 0.05 } }, { queueLagSec: { max: 5 } }],
      scenario: { readRps: 0, writeRps: 100, curve: "spike", spike: { atSec: 5, durationSec: 8, multiplier: 9 } },
    } as never);
    expect(checkBuildBeat(queueBeat)).toEqual([]);
    const limiterBeat = beat({
      starter: {
        nodes: [n("client", "client"), n("lb", "loadBalancer"), n("s", "server", { capacityRps: 5000 }), n("db", "database", { capacityRps: 5000 })],
        edges: [{ from: "client", to: "lb" }, { from: "s", to: "db" }],
      },
      solution: { nodes: [n("rl", "rateLimiter")], edges: [{ from: "lb", to: "rl" }, { from: "rl", to: "s" }] },
      palette: ["rateLimiter"],
      goals: [{ errorRate: { max: 0.8 } }, { p99LatencyMs: { max: 150 } }],
      scenario: { readRps: 3000, writeRps: 0, curve: "steady" },
    } as never);
    // the starter leaves the gate unconnected; the default turnstile (2,000 a second) caps what reaches the database
    expect(checkBuildBeat(limiterBeat)).toEqual([]);
  });

  it("judges the solution as the player can build it: config and capacity on solution nodes are ignored", () => {
    const b = beat({
      starter: {
        nodes: [n("client", "client"), n("s", "server", { capacityRps: 5000 }), n("db", "database")],
        edges: [{ from: "client", to: "s" }, { from: "s", to: "db" }],
      },
      solution: {
        nodes: [n("q", "queue"), n("w", "worker", { capacityRps: 800 })],
        edges: [{ from: "s", to: "q" }, { from: "q", to: "w" }, { from: "w", to: "db" }],
      },
      palette: ["queue", "worker"],
      goals: [{ errorRate: { max: 0.05 } }, { queueLagSec: { max: 5 } }],
      scenario: { readRps: 0, writeRps: 100, curve: "spike", spike: { atSec: 5, durationSec: 8, multiplier: 9 } },
    } as never);
    expect(checkBuildBeat(b).some((m) => m.includes("reference solution fails goals"))).toBe(true);
  });

  it("reports an edge the engine would ignore, in plain words", () => {
    const bad = beat({
      starter: { nodes: [n("client", "client"), n("s", "server"), n("db", "database")], edges: [{ from: "client", to: "s" }, { from: "db", to: "s" }] },
      solution: { nodes: [], edges: [{ from: "s", to: "db" }] },
    } as never);
    expect(checkBuildBeat(bad).some((m) => m.includes("edge db -> s: a database cannot connect to a app server"))).toBe(true);
  });

  it("reports hotKey on a node that is not a shard", () => {
    const b = beat({
      starter: { nodes: [n("client", "client"), n("s", "server")], edges: [{ from: "client", to: "s" }] },
      solution: { nodes: [], edges: [{ from: "client", to: "s" }] },
      goals: [{ survives: { eventType: "hotKey" } }],
      scenario: { readRps: 10, writeRps: 0, curve: "steady", events: [{ atSec: 3, type: "hotKey", target: "s" }] },
    } as never);
    expect(checkBuildBeat(b).some((m) => m.includes("hotKey needs a shard target"))).toBe(true);
  });

  it("flags a survives goal with no matching event", () => {
    const b = { ...zoneBeat, scenario: { ...zoneBeat.scenario!, events: [] } } as BuildBeat;
    expect(checkBuildBeat(b).some((m) => m.includes('survives "zoneOutage" but scenario has no matching event'))).toBe(true);
  });
});
