import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compile, findRepoRoot, uncoveredConcepts, validateDir } from "./lib.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = findRepoRoot(here);
const contentDir = join(root, "content");
const cmd = process.argv[2];

function loadOrExit() {
  const report = validateDir(contentDir);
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
  default:
    console.error("usage: content <validate|compile [--out <path>]|coverage>");
    process.exit(2);
}
