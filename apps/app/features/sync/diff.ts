import { streakInfo, type PlayerState } from '@stackopolis/game-core/core';

/**
 * Differences between what the device shows (its own event log) and what the server derived.
 * The server is authoritative, but for now the device keeps displaying its own numbers; this only feeds a dev log.
 */
export function serverDifferences(local: PlayerState, server: PlayerState, now: number): string[] {
  const out: string[] = [];
  if (local.xp !== server.xp) out.push(`xp: local ${local.xp}, server ${server.xp}`);
  const a = streakInfo(local, now);
  const b = streakInfo(server, now);
  if (a.current !== b.current) out.push(`streak: local ${a.current}, server ${b.current}`);
  if (a.longest !== b.longest) out.push(`longest streak: local ${a.longest}, server ${b.longest}`);
  if (local.freezes !== server.freezes) out.push(`freezes: local ${local.freezes}, server ${server.freezes}`);
  return out;
}
