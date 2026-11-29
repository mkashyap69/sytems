import { randomUUID } from 'expo-crypto';

/** A fresh random UUID v4 from the OS secure random source. Web twin: uuid.ts. */
export function randomUuid(): string {
  return randomUUID();
}
