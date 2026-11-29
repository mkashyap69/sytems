// Tiny key-value adapter. Web: localStorage. Native twin: storage.native.ts (AsyncStorage).
export async function getItem(key: string): Promise<string | null> {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function setItem(key: string, value: string): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked (private mode). Settings then last for this visit only.
  }
}

export async function removeItem(key: string): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {
    // Ignore.
  }
}
