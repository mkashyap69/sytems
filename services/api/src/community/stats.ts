import { allMastery, replay, streakInfo, weeklyXp } from '@stackopolis/game-core';
import type { MasteryState, PlayerState } from '@stackopolis/game-core';
import type { CommunityDeps } from './context';

export interface PlayerStats {
  weeklyXp: number;
  streak: number;
  levelsDone: number;
  /** 0 to 100. */
  readiness: number;
  /** Epoch ms of the newest synced event, null when the player has none. */
  lastActiveAt: number | null;
}

const MASTERY_WEIGHT: Record<MasteryState, number> = { new: 0, learning: 0.25, practiced: 0.5, mastered: 0.85, 'interview-ready': 1 };

/** Default readiness: average mastery over the concepts the player has met. Plug the Dojo's score in via deps.readiness. */
export function masteryReadiness(state: PlayerState): number {
  const all = Object.values(allMastery(state));
  if (!all.length) return 0;
  return Math.round((100 * all.reduce((s, m) => s + MASTERY_WEIGHT[m], 0)) / all.length);
}

/** Everything is derived from the player's synced events, never from a client-supplied number. */
export async function playerStats(deps: CommunityDeps, userId: string, now: number): Promise<PlayerStats> {
  const events = await deps.events.listEvents(userId);
  const state = replay(events);
  return {
    weeklyXp: weeklyXp(state, now, state.settings.tz),
    streak: streakInfo(state, now).current,
    levelsDone: Object.keys(state.levels).length,
    readiness: Math.max(0, Math.min(100, Math.round((deps.readiness ?? masteryReadiness)(state)))),
    lastActiveAt: events.length ? Math.max(...events.map((e) => e.at)) : null,
  };
}
