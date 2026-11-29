import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { compile, findRepoRoot, uncoveredConcepts, validateDir } from "../src/lib.ts";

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

  it("compiles by kind and id and reports coverage", () => {
    const r = validateDir(fx("good"));
    expect(Object.keys(compile(r.files).concept).sort()).toEqual(["cache", "request"]);
    expect(uncoveredConcepts(r.files)).toEqual(["cache", "request"]);
  });
});
