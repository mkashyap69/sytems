// Pip's face atlas: 4 cells in one row, drawn as vector shapes and rasterised into a PNG.
// No canvas needed: every shape is a distance test, antialiased by supersampling.
import { PNG } from 'pngjs';

export const FACES = ['happy', 'worried', 'focused', 'sleepy'] as const;
export type Face = (typeof FACES)[number];

export const CELL = 128;
export const ATLAS_W = CELL * FACES.length;
export const ATLAS_H = CELL;

const BG: [number, number, number] = [0x1e, 0x2a, 0x3a];
const INK: [number, number, number] = [0x7f, 0xf0, 0xe0];
const ACCENT: [number, number, number] = [0x8a, 0xc6, 0xff];

type Test = (x: number, y: number) => boolean;

const disc = (cx: number, cy: number, r: number): Test => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

function segment(x1: number, y1: number, x2: number, y2: number, w: number): Test {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  return (x, y) => {
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / l2));
    return (x - (x1 + t * dx)) ** 2 + (y - (y1 + t * dy)) ** 2 <= (w / 2) ** 2;
  };
}

/** Thick circular arc centred on (cx, cy); angles in radians, y points down. */
function arc(cx: number, cy: number, r: number, a0: number, a1: number, w: number): Test {
  return (x, y) => {
    const d = Math.hypot(x - cx, y - cy);
    if (Math.abs(d - r) > w / 2) return false;
    const a = Math.atan2(y - cy, x - cx);
    return a >= a0 && a <= a1;
  };
}

const rect = (x0: number, y0: number, x1: number, y1: number): Test => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

const any = (...t: Test[]): Test => (x, y) => t.some((f) => f(x, y));

interface Layer {
  test: Test;
  color: [number, number, number];
}

const PI = Math.PI;

/** Shapes for one face in a 0..1 cell space (scaled to CELL below). */
function faceLayers(face: Face): Layer[] {
  const s = CELL;
  const eyesRound = any(disc(0.32 * s, 0.4 * s, 0.09 * s), disc(0.68 * s, 0.4 * s, 0.09 * s));
  switch (face) {
    case 'happy':
      return [
        { test: eyesRound, color: INK },
        { test: arc(0.5 * s, 0.56 * s, 0.17 * s, 0.15 * PI, 0.85 * PI, 0.055 * s), color: INK },
      ];
    case 'worried':
      return [
        { test: any(disc(0.32 * s, 0.46 * s, 0.075 * s), disc(0.68 * s, 0.46 * s, 0.075 * s)), color: INK },
        // Brows slope up toward the middle.
        { test: any(segment(0.2 * s, 0.3 * s, 0.4 * s, 0.22 * s, 0.05 * s), segment(0.8 * s, 0.3 * s, 0.6 * s, 0.22 * s, 0.05 * s)), color: INK },
        { test: arc(0.5 * s, 0.82 * s, 0.14 * s, -0.85 * PI, -0.15 * PI, 0.05 * s), color: INK },
        // Sweat drop.
        { test: any(disc(0.88 * s, 0.3 * s, 0.04 * s), segment(0.88 * s, 0.17 * s, 0.88 * s, 0.3 * s, 0.03 * s)), color: ACCENT },
      ];
    case 'focused':
      return [
        { test: any(rect(0.2 * s, 0.37 * s, 0.42 * s, 0.45 * s), rect(0.58 * s, 0.37 * s, 0.8 * s, 0.45 * s)), color: INK },
        { test: any(segment(0.18 * s, 0.28 * s, 0.42 * s, 0.31 * s, 0.04 * s), segment(0.82 * s, 0.28 * s, 0.58 * s, 0.31 * s, 0.04 * s)), color: INK },
        { test: rect(0.4 * s, 0.64 * s, 0.6 * s, 0.69 * s), color: INK },
      ];
    case 'sleepy':
      return [
        // Closed eyes: downward-curving lids.
        { test: any(arc(0.32 * s, 0.38 * s, 0.1 * s, 0.1 * PI, 0.9 * PI, 0.05 * s), arc(0.68 * s, 0.38 * s, 0.1 * s, 0.1 * PI, 0.9 * PI, 0.05 * s)), color: INK },
        { test: disc(0.5 * s, 0.66 * s, 0.045 * s), color: INK },
        // A small z.
        { test: any(segment(0.78 * s, 0.14 * s, 0.9 * s, 0.14 * s, 0.025 * s), segment(0.9 * s, 0.14 * s, 0.78 * s, 0.26 * s, 0.025 * s), segment(0.78 * s, 0.26 * s, 0.9 * s, 0.26 * s, 0.025 * s)), color: ACCENT },
      ];
  }
}

const SS = 4;

/** Render the 4-cell face atlas to PNG bytes (deterministic). */
export function renderFaceAtlas(): Buffer {
  const png = new PNG({ width: ATLAS_W, height: ATLAS_H });
  FACES.forEach((face, cell) => {
    const layers = faceLayers(face);
    for (let py = 0; py < CELL; py++) {
      for (let px = 0; px < CELL; px++) {
        let r = 0;
        let g = 0;
        let b = 0;
        for (let sy = 0; sy < SS; sy++) {
          for (let sx = 0; sx < SS; sx++) {
            const x = px + (sx + 0.5) / SS;
            const y = py + (sy + 0.5) / SS;
            let c = BG;
            for (const l of layers) if (l.test(x, y)) c = l.color;
            r += c[0];
            g += c[1];
            b += c[2];
          }
        }
        const n = SS * SS;
        const i = ((py * ATLAS_W) + cell * CELL + px) * 4;
        png.data[i] = Math.round(r / n);
        png.data[i + 1] = Math.round(g / n);
        png.data[i + 2] = Math.round(b / n);
        png.data[i + 3] = 255;
      }
    }
  });
  return PNG.sync.write(png, { colorType: 2, deflateLevel: 9 });
}
