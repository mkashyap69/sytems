// Builds Pip procedurally and writes apps/app/assets/characters/pip.glb and pip-faces.png.
// Run: pnpm --filter @stackopolis/asset-pipeline build:pip
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { renderFaceAtlas } from './faces.ts';
import { FACE_MATERIAL, buildClips, buildPipScene } from './model.ts';

const here = dirname(fileURLToPath(import.meta.url));
export const OUT_DIR = join(here, '..', '..', '..', 'apps', 'app', 'assets', 'characters');

// GLTFExporter reads its binary through FileReader, which Node does not have.
class NodeFileReader {
  result: string | ArrayBuffer | null = null;
  onloadend: (() => void) | null = null;
  readAsArrayBuffer(blob: Blob) {
    void blob.arrayBuffer().then((b) => {
      this.result = b;
      this.onloadend?.();
    });
  }
  readAsDataURL(blob: Blob) {
    void blob.arrayBuffer().then((b) => {
      this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`;
      this.onloadend?.();
    });
  }
}
(globalThis as unknown as { FileReader: unknown }).FileReader ??= NodeFileReader;

interface Glb {
  json: Record<string, any>;
  bin: Buffer;
}

function readGlb(buf: Buffer): Glb {
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binStart);
  return { json, bin: buf.subarray(binStart + 8, binStart + 8 + binLen) };
}

function writeGlb({ json, bin }: Glb): Buffer {
  const pad = (b: Buffer, byte: number) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, byte)]);
  const j = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const b = pad(bin, 0);
  const head = Buffer.alloc(12);
  head.write('glTF', 0, 'ascii');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + j.length + 8 + b.length, 8);
  const jh = Buffer.alloc(8);
  jh.writeUInt32LE(j.length, 0);
  jh.write('JSON', 4, 'ascii');
  const bh = Buffer.alloc(8);
  bh.writeUInt32LE(b.length, 0);
  bh.write('BIN\0', 4, 'ascii');
  return Buffer.concat([head, jh, j, bh, b]);
}

/** The exporter needs a canvas to embed textures, so the atlas is attached to the GLB by hand. */
function embedAtlas(glb: Glb, png: Buffer): Glb {
  const { json } = glb;
  const padded = (4 - (glb.bin.length % 4)) % 4;
  const offset = glb.bin.length + padded;
  const bin = Buffer.concat([glb.bin, Buffer.alloc(padded), png]);
  json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: png.length });
  json.buffers[0].byteLength = bin.length;
  json.images = [{ bufferView: json.bufferViews.length - 1, mimeType: 'image/png', name: 'pip-faces' }];
  json.samplers = [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }];
  json.textures = [{ sampler: 0, source: 0, name: 'pip-faces' }];
  const m = json.materials.find((x: { name?: string }) => x.name === FACE_MATERIAL);
  if (!m) throw new Error(`material ${FACE_MATERIAL} not found`);
  m.pbrMetallicRoughness = { ...m.pbrMetallicRoughness, baseColorFactor: [0.2, 0.2, 0.2, 1], baseColorTexture: { index: 0 } };
  m.emissiveFactor = [0.85, 0.85, 0.85];
  m.emissiveTexture = { index: 0 };
  return { json, bin };
}

export async function buildPipGlb(): Promise<{ glb: Buffer; atlas: Buffer }> {
  const scene = buildPipScene();
  const exporter = new GLTFExporter();
  const out = (await exporter.parseAsync(scene, { binary: true, trs: true, animations: buildClips() })) as ArrayBuffer;
  const atlas = renderFaceAtlas();
  const glb = writeGlb(embedAtlas(readGlb(Buffer.from(out)), atlas));
  return { glb, atlas };
}

async function main() {
  const { glb, atlas } = await buildPipGlb();
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, 'pip.glb'), glb);
  writeFileSync(join(OUT_DIR, 'pip-faces.png'), atlas);
  console.log(`pip.glb ${glb.length} bytes, pip-faces.png ${atlas.length} bytes -> ${OUT_DIR}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
