/** A repair was open, and now it is not, with a streak alive: the player repaired it. Pure, for tests. */
export function streakWasRepaired(prev: { repairing: boolean } | null, next: { repairing: boolean; streak: number }): boolean {
  return !!prev && prev.repairing && !next.repairing && next.streak > 0;
}
