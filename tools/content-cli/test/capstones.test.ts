import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { capstoneOfDrill, generatedCapstones, handWrittenIds, renderGenerated } from "../src/capstones.ts";
import { findRepoRoot, validateDir } from "../src/lib.ts";

const dir = dirname(fileURLToPath(import.meta.url));
const root = findRepoRoot(dir);
const real = validateDir(join(root, "content"));
const aiSrc = join(root, "packages", "ai", "src");

describe("generated AI capstones", () => {
  it("builds one capstone per drill from its doors", () => {
    const drill = real.files.find((f) => f.data.id === "dojo.url-shortener")!.data as never;
    const c = capstoneOfDrill(drill);
    expect(c.id).toBe("url-shortener");
    expect(c.title).toBe("URL shortener");
    expect(c.prompt.startsWith("Design the URL shortener system.")).toBe(true);
    expect(c.referenceDesign.split("\n")).toHaveLength(7);
    expect(c.referenceDesign.startsWith("Clarify: ")).toBe(true);
  });
  it("skips hand-written ids", () => {
    const hand = handWrittenIds(readFileSync(join(aiSrc, "capstones.ts"), "utf8"));
    expect(hand).toEqual(["url-shortener", "news-feed", "chat"]);
    expect(generatedCapstones(real.files, hand).some((c) => hand.includes(c.id))).toBe(false);
    expect(generatedCapstones(real.files, [])[0]?.id).toBeDefined();
  });
  it("the committed capstones.generated.ts matches the content (run `pnpm content capstones` if this fails)", () => {
    const hand = handWrittenIds(readFileSync(join(aiSrc, "capstones.ts"), "utf8"));
    expect(readFileSync(join(aiSrc, "capstones.generated.ts"), "utf8")).toBe(renderGenerated(generatedCapstones(real.files, hand)));
  });
});
