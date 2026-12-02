import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { findRepoRoot, LOCALES_DIR, validateDir } from "../src/lib.ts";

// A locale bundle is a translated copy of the content tree under content/locales/<code>/. The base content leaves that folder
// out, so a bundle never counts as duplicate ids in the base, and each bundle validates as its own tree.
const root = mkdtempSync(join(tmpdir(), "content-locales-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("per-locale content bundles", () => {
  const real = join(findRepoRoot(import.meta.dirname), "content");
  const copy = join(root, "content");
  cpSync(real, copy, { recursive: true });
  for (const name of readdirSync(real)) if (name !== LOCALES_DIR) cpSync(join(real, name), join(copy, LOCALES_DIR, "es", name), { recursive: true });
  mkdirSync(join(copy, LOCALES_DIR, "es"), { recursive: true });

  it("leaves content/locales out of the base tree", () => {
    const base = validateDir(copy, { skip: [LOCALES_DIR] });
    expect(base.errors).toEqual([]);
    expect(base.fileCount).toBe(validateDir(real).fileCount);
  });

  it("without the skip, a bundle repeats every id", () => {
    expect(validateDir(copy).errors.some((e) => /duplicate/i.test(e))).toBe(true);
  });

  it("validates a bundle as a tree of its own", () => {
    const es = validateDir(join(copy, LOCALES_DIR, "es"));
    expect(es.errors).toEqual([]);
    expect(es.fileCount).toBe(validateDir(real).fileCount);
  });
});
