// Web: where Firebase Auth keeps the session. IndexedDB first, localStorage as the fallback. Native twin: persistence.native.ts.
import type { Persistence } from 'firebase/auth';
import * as A from 'firebase/auth';

export function sessionPersistence(): Persistence[] {
  return [A.indexedDBLocalPersistence, A.browserLocalPersistence];
}
