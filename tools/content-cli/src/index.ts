import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { generatedCapstones, handWrittenIds, renderGenerated } from "./capstones.ts";
import { compile, findRepoRoot, LOCALES_DIR, uncoveredConcepts, validateDir } from "./lib.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = findRepoRoot(here);
const contentDir = join(root, "content");
const cmd = process.argv[2];

const dirArg = process.argv.indexOf("--dir");
/** The tree to read: content/ (without locales/) by default, or one locale bundle with --dir. */
const readDir = dirArg > 0 && process.argv[dirArg + 1] ? resolve(process.argv[dirArg + 1]!) : contentDir;
const isBase = readDir === contentDir;

function loadOrExit() {
  const report = validateDir(readDir, isBase ? { skip: [LOCALES_DIR] } : {});
  if (report.errors.length) {
    for (const e of report.errors) console.error(e);
    process.exit(1);
  }
  return report;
}

switch (cmd) {
  case "validate": {
    const r = loadOrExit();
    console.log(`ok ${r.fileCount} files`);
    // Every locale bundle must be a valid tree too (see docs/05-roadmap.md, "Per-locale content").
    const localesRoot = join(contentDir, LOCALES_DIR);
    if (isBase && existsSync(localesRoot)) {
      for (const code of readdirSync(localesRoot).filter((n) => statSync(join(localesRoot, n)).isDirectory())) {
        const lr = validateDir(join(localesRoot, code));
        if (lr.errors.length) {
          for (const e of lr.errors) console.error(`${LOCALES_DIR}/${code}/${e}`);
          process.exit(1);
        }
        console.log(`ok ${lr.fileCount} files in ${LOCALES_DIR}/${code}`);
      }
    }
    break;
  }
  case "compile": {
    const r = loadOrExit();
    const outArg = process.argv.indexOf("--out");
    const outFile = outArg > 0 && process.argv[outArg + 1] ? resolve(process.argv[outArg + 1]!) : join(here, "..", "dist", "content.json");
    mkdirSync(dirname(outFile), { recursive: true });
    writeFileSync(outFile, JSON.stringify(compile(r.files), null, 2) + "\n");
    console.log(`wrote ${outFile} (${r.fileCount} files)`);
    break;
  }
  case "coverage": {
    const r = loadOrExit();
    const missing = uncoveredConcepts(r.files);
    if (missing.length === 0) console.log("every concept is taught by a level");
    else {
      console.log(`${missing.length} concepts no level teaches:`);
      for (const m of missing) console.log(`  ${m}`);
    }
    break;
  }
  case "capstones": {
    // AI interview capstones for every dojo drill the hand-written list does not cover.
    const r = loadOrExit();
    const aiSrc = join(root, "packages", "ai", "src");
    const out = join(aiSrc, "capstones.generated.ts");
    const text = renderGenerated(generatedCapstones(r.files, handWrittenIds(readFileSync(join(aiSrc, "capstones.ts"), "utf8"))));
    if (process.argv.includes("--check")) {
      if (!existsSync(out) || readFileSync(out, "utf8") !== text) {
        console.error("packages/ai/src/capstones.generated.ts is stale: run `pnpm content capstones`");
        process.exit(1);
      }
      console.log("capstones.generated.ts is up to date");
    } else {
      writeFileSync(out, text);
      console.log(`wrote ${out}`);
    }
    break;
  }
  default:
    console.error("usage: content <validate|compile [--out <path>] [--dir <path>]|coverage|capstones [--check]>");
    process.exit(2);
}
