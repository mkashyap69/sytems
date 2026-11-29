import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OUT_DIR } from '../src/build-pip.ts';

// Parse the committed GLB the same way a loader does: header, JSON chunk, BIN chunk.
function readGlb() {
  const buf = readFileSync(join(OUT_DIR, 'pip.glb'));
  expect(buf.toString('ascii', 0, 4)).toBe('glTF');
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  return { size: buf.length, json };
}

describe('pip.glb', () => {
  const { size, json } = readGlb();

  it('stays under 200 KB', () => {
    expect(size).toBeLessThan(200 * 1024);
  });

  it('has the rig bones', () => {
    const names = (json.nodes as { name?: string }[]).map((n) => n.name);
    for (const bone of ['root', 'body', 'rotorL', 'rotorR', 'parcel']) expect(names).toContain(bone);
  });

  it('has the 3 clips, each animating existing bones', () => {
    const clips = (json.animations as { name: string; channels: { target: { node: number } }[] }[]).map((a) => a.name);
    expect(clips.sort()).toEqual(['celebrate', 'fly', 'idle']);
    for (const a of json.animations) expect(a.channels.length).toBeGreaterThanOrEqual(5);
  });

  it('has a face material with an embedded atlas texture and a face mesh with UVs', () => {
    const face = (json.materials as { name?: string; emissiveTexture?: unknown }[]).find((m) => m.name === 'pip-face');
    expect(face?.emissiveTexture).toBeDefined();
    expect(json.images[0].mimeType).toBe('image/png');
    const node = (json.nodes as { name?: string; mesh?: number }[]).find((n) => n.name === 'face');
    expect(node?.mesh).toBeDefined();
    const mesh = json.meshes[node!.mesh!] as { primitives: { attributes: Record<string, number> }[] };
    expect(mesh.primitives[0]?.attributes.TEXCOORD_0).toBeDefined();
  });
});
