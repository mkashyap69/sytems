// Which log is on screen. Every player on this device has their own event log in storage:
//  - the guest slot is the original key (EVENTS_KEY): whoever plays without a full account, signed in anonymously or not;
//  - a member (email account) has a slot of their own, named by user id.
// The rules when the signed-in user changes (pure, storage and store are injected):
//  1. A guest signing in to a DIFFERENT, existing account leaves the guest slot untouched and loads that account's slot
//     (empty on a new device). Nothing is merged either way.
//  2. A guest upgrading to a brand-new account keeps the same user id, so its log moves into the member slot.
//  3. Signing out goes back to the guest slot; a new anonymous guest after that continues the same guest slot.
//  4. A device from before slots existed (no guest record) hands its single log to the first account that signs in.
// What belongs to whom is decided only here; sync follows the same ids (see features/sync/session.ts).
import { dedupeEvents, type GameEvent } from '@stackopolis/game-core/core';
import { EVENTS_KEY, saltKeyFor, type ProgressStore } from './store';

export interface SlotStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** The signed-in user as the progress layer sees it. null: signed out. */
export type SlotSession = { userId: string; isAnonymous: boolean } | null;

export const GUEST_SLOT_KEY = EVENTS_KEY;
export const slotKeyForUser = (userId: string) => `${EVENTS_KEY}.u.${userId}`;
/** The anonymous user id the guest slot was last used with. Seeing it again as a full account means an upgrade. */
export const GUEST_USER_KEY = 'stackopolis.profile.guestUser.v1';
/** The slot that was on screen last, so a restart opens the right log before the session is known. */
export const ACTIVE_SLOT_KEY = 'stackopolis.profile.activeSlot.v1';

export type SlotChange = 'guest' | 'member' | 'upgraded';

function parse(raw: string | null): GameEvent[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? (v as GameEvent[]).filter((e) => !!e && typeof e.id === 'string') : [];
  } catch {
    return [];
  }
}

export function createProfileSlots(opts: { storage: SlotStorage; store: Pick<ProgressStore, 'flush' | 'useKey'> }) {
  const { storage, store } = opts;

  async function adoptGuestLog(into: string) {
    const merged = dedupeEvents([...parse(await storage.getItem(into)), ...parse(await storage.getItem(GUEST_SLOT_KEY))]);
    // The log's salt travels with it, so the named ids it made stay recognisable (an existing salt of the target wins).
    const guestSalt = await storage.getItem(saltKeyFor(GUEST_SLOT_KEY));
    if (guestSalt && (await storage.getItem(saltKeyFor(into))) === null) await storage.setItem(saltKeyFor(into), guestSalt);
    await storage.setItem(into, JSON.stringify(merged)); // copy first, empty the guest slot second: a crash in between repeats harmlessly
    await storage.setItem(GUEST_SLOT_KEY, '[]');
    await storage.removeItem(GUEST_USER_KEY);
  }

  return {
    /** Puts the right log on screen for this session and says what changed. Safe to call again with the same session. */
    async select(session: SlotSession): Promise<{ key: string; change: SlotChange }> {
      await store.flush();
      let key = GUEST_SLOT_KEY;
      let change: SlotChange = 'guest';
      if (session?.isAnonymous) {
        await storage.setItem(GUEST_USER_KEY, session.userId);
      } else if (session) {
        key = slotKeyForUser(session.userId);
        change = 'member';
        const recorded = await storage.getItem(GUEST_USER_KEY);
        const unclaimedLegacy = recorded === null && (await storage.getItem(key)) === null;
        if (recorded === session.userId || unclaimedLegacy) {
          await adoptGuestLog(key);
          change = 'upgraded';
        }
      }
      await storage.setItem(ACTIVE_SLOT_KEY, key);
      await store.useKey(key);
      return { key, change };
    },
    /** For createProgressStore({ resolveKey }). */
    async activeKey(): Promise<string> {
      return (await storage.getItem(ACTIVE_SLOT_KEY)) ?? GUEST_SLOT_KEY;
    },
  };
}

export type ProfileSlots = ReturnType<typeof createProfileSlots>;
