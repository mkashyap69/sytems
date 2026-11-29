import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { parse } from "yaml";
import { ContentFileSchema, type ContentFile, type ContentKind } from "@stackopolis/content-schema";

export interface LoadedFile {
  path: string; // relative to content dir
  data: ContentFile;
}
export interface Report {
  files: LoadedFile[];
  errors: string[];
  fileCount: number;
}

export function findRepoRoot(start: string): string {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) throw new Error("pnpm-workspace.yaml not found above " + start);
    dir = parent;
  }
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith(".yaml")) out.push(full);
  }
  return out;
}

export function validateDir(contentDir: string): Report {
  const errors: string[] = [];
  const files: LoadedFile[] = [];
  const paths = existsSync(contentDir) ? walk(contentDir) : [];

  for (const full of paths) {
    const rel = relative(contentDir, full);
    let raw: unknown;
    try {
      raw = parse(readFileSync(full, "utf8"));
    } catch (e) {
      errors.push(`${rel}: yaml ${(e as Error).message.split("\n")[0]}`);
      continue;
    }
    const r = ContentFileSchema.safeParse(raw);
    if (!r.success) {
      for (const i of r.error.issues) errors.push(`${rel}: ${i.path.join(".") || "(root)"} ${i.message}`);
      continue;
    }
    files.push({ path: rel, data: r.data });
  }

  // Unique ids per kind, and collect lookups.
  const byKind: Record<ContentKind, Map<string, LoadedFile>> = {
    concept: new Map(),
    world: new Map(),
    level: new Map(),
    term: new Map(),
  };
  for (const f of files) {
    const m = byKind[f.data.kind];
    const prev = m.get(f.data.id);
    if (prev) errors.push(`${f.path}: id duplicate ${f.data.kind} id "${f.data.id}" (also in ${prev.path})`);
    else m.set(f.data.id, f);
  }

  for (const f of files) {
    const d = f.data;
    if (d.kind === "concept") {
      d.prerequisites.forEach((p, i) => {
        if (!byKind.concept.has(p)) errors.push(`${f.path}: prerequisites.${i} unknown concept "${p}"`);
      });
    } else if (d.kind === "level") {
      d.concepts.forEach((c, i) => {
        if (!byKind.concept.has(c)) errors.push(`${f.path}: concepts.${i} unknown concept "${c}"`);
      });
      const world = byKind.world.get(d.world)?.data;
      if (!world || world.kind !== "world") errors.push(`${f.path}: world unknown world "${d.world}"`);
      else if (!world.chapters.some((c) => c.id === d.chapter))
        errors.push(`${f.path}: chapter unknown chapter "${d.chapter}" in world ${d.world}`);
      d.beats.forEach((b, i) => {
        if (b.type !== "pictureCards") return;
        b.cards.forEach((c, j) => {
          if (c.reveal && !byKind.term.has(c.reveal.term))
            errors.push(`${f.path}: beats.${i}.cards.${j}.reveal.term unknown term "${c.reveal.term}"`);
        });
      });
    }
  }

  return { files, errors, fileCount: paths.length };
}

export function compile(files: LoadedFile[]): Record<ContentKind, Record<string, ContentFile>> {
  const out: Record<ContentKind, Record<string, ContentFile>> = { concept: {}, world: {}, level: {}, term: {} };
  for (const f of files) out[f.data.kind][f.data.id] = f.data;
  return out;
}

export function uncoveredConcepts(files: LoadedFile[]): string[] {
  const taught = new Set<string>();
  for (const f of files) if (f.data.kind === "level") f.data.concepts.forEach((c) => taught.add(c));
  return files
    .filter((f) => f.data.kind === "concept" && !taught.has(f.data.id))
    .map((f) => f.data.id)
    .sort();
}
