import { expect, it } from 'vitest';
import { streakWasRepaired } from './streak';

it('fires only when an open repair closes with a live streak', () => {
  expect(streakWasRepaired({ repairing: true }, { repairing: false, streak: 5 })).toBe(true);
  expect(streakWasRepaired({ repairing: true }, { repairing: true, streak: 5 })).toBe(false);
  expect(streakWasRepaired({ repairing: false }, { repairing: false, streak: 5 })).toBe(false);
  expect(streakWasRepaired(null, { repairing: false, streak: 5 })).toBe(false);
  expect(streakWasRepaired({ repairing: true }, { repairing: false, streak: 0 })).toBe(false);
});
