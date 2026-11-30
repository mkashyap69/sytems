// Block skins: a pure recolouring of the town's blocks. Cosmetic only, never changes the simulation.
// Each skin tints the block colours toward a hue and may change the material (gloss, glass, glow).
export interface SkinStyle {
  /** Colour the base colour is mixed toward, and how much (0..1). */
  tint: string;
  mix: number;
  roughness: number;
  metalness: number;
  opacity: number;
  /** Emissive glow (0 = none). */
  glow: number;
}

export const SKINS: Readonly<Record<string, SkinStyle>> = {
  'skin.sandstone': { tint: '#D9B779', mix: 0.65, roughness: 0.9, metalness: 0, opacity: 1, glow: 0 },
  'skin.brick': { tint: '#B5442E', mix: 0.7, roughness: 0.85, metalness: 0, opacity: 1, glow: 0 },
  'skin.glass': { tint: '#BFE3F2', mix: 0.55, roughness: 0.08, metalness: 0.1, opacity: 0.72, glow: 0 },
  'skin.neon': { tint: '#35E0C6', mix: 0.45, roughness: 0.45, metalness: 0, opacity: 1, glow: 0.35 },
};

const hex = (c: string): [number, number, number] => {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (rgb: number[]) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

/** Mix a "#rrggbb" colour toward the skin tint. Keeps the lightness differences between blocks so buildings stay readable. */
export function skinColor(base: string, skinId: string | null | undefined): string {
  const s = skinId ? SKINS[skinId] : undefined;
  if (!s || !/^#[0-9a-fA-F]{6}$/.test(base)) return base;
  const a = hex(base);
  const b = hex(s.tint);
  // Lightness of the original (0..1) scales the tint, so dark roofs stay darker than walls.
  const light = (0.299 * a[0] + 0.587 * a[1] + 0.114 * a[2]) / 255;
  const tinted = b.map((v) => v * (0.55 + 0.6 * light));
  return toHex(a.map((v, i) => v * (1 - s.mix) + tinted[i]! * s.mix));
}

export function skinStyle(skinId: string | null | undefined): SkinStyle | null {
  return (skinId && SKINS[skinId]) || null;
}
