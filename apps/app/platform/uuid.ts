import { uuidV4FromBytes } from '../features/ids/uuid';

/** A fresh random UUID v4. Web: crypto.randomUUID, with a getRandomValues / Math.random fallback. Native twin: uuid.native.ts. */
export function randomUuid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  return uuidV4FromBytes(bytes);
}
