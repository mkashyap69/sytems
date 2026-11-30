import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  FREEZE_COST_BYTES,
  SHOP_ITEMS,
  buildSharePayload,
  currentWeekStart,
  dailyIncidentNumber,
  initialState,
  localMinuteOfDay,
  localTimeToMs,
  newlyUnlockedAchievements,
  planNotifications,
  reduce,
  replay,
  shopItem,
  weekStartOf,
  weeklyXp,
  type GameEvent,
  type NotificationPrefs,
} from '../src';
import { DAY, T0, level, onboard, review, uid } from './helpers';

const H = 3_600_000;

describe('achievements', () => {
  const ids = (s: ReturnType<typeof replay>) => Object.keys(s.achievements);

  it('catalog ids are unique and every entry has plain text and a reward', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) {
      expect(a.title.length).toBeGreaterThan(0);
      expect(a.description.length).toBeGreaterThan(0);
      expect(a.bytes).toBeGreaterThan(0);
    }
  });

  it('unlocks from state on replay, awards Bytes once, and reports the diff', () => {
    const e = level(T0, 50, 'w0.a');
    const prev = initialState();
    const next = reduce(prev, e);
    expect(newlyUnlockedAchievements(prev, next).map((a) => a.id)).toEqual(['first-level', 'perfect-1']);
    expect(next.bytes).toBe(5 + 5 + 10);
    // replaying the same event again changes nothing
    expect(reduce(next, e)).toBe(next);
    expect(newlyUnlockedAchievements(next, reduce(next, level(T0 + 1, 50, 'w0.b')))).toEqual([]);
  });

  it('is order- and duplicate-insensitive (derived, not minted)', () => {
    const a = level(T0, 50, 'w0.a');
    const b = level(T0 + 10, 50, 'w0.b');
    expect(replay([b, a, a])).toEqual(replay([a, b]));
  });

  it('streak milestone, reviews, build, capstone, hard mode and world completion', () => {
    const days = Array.from({ length: 8 }, (_, i) => level(T0 + i * DAY + 12 * H, 50, `x${i}`));
    expect(ids(replay([onboard(10), ...days]))).toContain('streak-7');

    const reviews = Array.from({ length: 10 }, (_, i) => review(T0 + i * 1000, 3, `c${i}`));
    expect(ids(replay(reviews))).toContain('reviews-10');

    const build: GameEvent = { id: uid(), at: T0, type: 'ConceptApplied', conceptId: 'k', context: 'build', correct: true };
    expect(ids(replay([build]))).toContain('first-build');
    const wrong: GameEvent = { id: uid(), at: T0, type: 'ConceptApplied', conceptId: 'k', context: 'build', correct: false };
    expect(ids(replay([wrong]))).not.toContain('first-build');

    const cap = level(T0, 50, 'w1.boss', { capstone: true, hard: true });
    expect(ids(replay([cap]))).toEqual(expect.arrayContaining(['capstone-1', 'hard-1']));

    const w0 = Array.from({ length: 9 }, (_, i) => level(T0 + i, 50, `w0.l${i}`));
    expect(ids(replay(w0.slice(0, 8)))).not.toContain('world-w0');
    expect(ids(replay(w0))).toContain('world-w0');
  });

  it('a 2-star level does not count as perfect', () => {
    const e = { ...level(T0, 40, 'p'), stars: 2 } as GameEvent;
    expect(ids(replay([e]))).not.toContain('perfect-1');
  });
});

describe('shop', () => {
  const rich = (bytes: number) => ({ ...initialState(), bytes });
  const buy = (itemId: string, at = T0): GameEvent => ({ id: uid(), at, type: 'ShopPurchased', itemId });

  it('prices are positive and cosmetic categories only', () => {
    for (const i of SHOP_ITEMS) expect(i.priceBytes).toBeGreaterThan(0);
    expect(new Set(SHOP_ITEMS.map((i) => i.category))).toEqual(new Set(['freeze', 'block-skin', 'pip-hat']));
  });

  it('buys a cosmetic once and takes the price', () => {
    const s1 = reduce(rich(100), buy('hat.beret'));
    expect(s1.inventory['hat.beret']).toBe(true);
    expect(s1.bytes).toBe(100 - shopItem('hat.beret')!.priceBytes);
    const s2 = reduce(s1, buy('hat.beret'));
    expect(s2.bytes).toBe(s1.bytes);
    expect(Object.keys(s2.inventory)).toHaveLength(1);
  });

  it('rejects unknown items and short balances without charging', () => {
    expect(reduce(rich(1000), buy('hat.nope')).bytes).toBe(1000);
    const s = reduce(rich(10), buy('skin.neon'));
    expect(s.bytes).toBe(10);
    expect(s.inventory['skin.neon']).toBeUndefined();
  });

  it('streak freezes respect the cap of 2', () => {
    let s = rich(1000);
    for (let i = 0; i < 3; i++) s = reduce(s, buy('streak-freeze'));
    expect(s.freezes).toBe(2);
    expect(s.bytes).toBe(1000 - 2 * FREEZE_COST_BYTES);
  });

  it('is idempotent by event id', () => {
    const e = buy('skin.sandstone');
    const s = reduce(reduce(rich(500), e), e);
    expect(s.bytes).toBe(500 - 60);
  });
});

describe('weekly XP', () => {
  // Tokyo (UTC+9) and New York (UTC-5 in January) see the same instants on different local days.
  const at = Date.UTC(2025, 0, 12, 20, 0); // Sunday 20:00 UTC = Monday 05:00 in Tokyo, Sunday 15:00 in New York
  const evs = (tz: string) => [onboard(10, tz, at - 10 * DAY), level(at, 50, 'a'), level(at - 2 * DAY, 30, 'b')];

  it('puts the same instant in different local weeks', () => {
    const tokyo = replay(evs('Asia/Tokyo'));
    const ny = replay(evs('America/New_York'));
    expect(weeklyXp(tokyo, '2025-01-13', 'Asia/Tokyo')).toBe(50); // Monday Jan 13 in Tokyo
    expect(weeklyXp(tokyo, '2025-01-06', 'Asia/Tokyo')).toBe(30);
    expect(weeklyXp(ny, '2025-01-06', 'America/New_York')).toBe(80); // both on Mon-Sun Jan 6-12
    expect(weeklyXp(ny, '2025-01-13', 'America/New_York')).toBe(0);
  });

  it('accepts an instant and snaps any weekday to Monday', () => {
    const ny = replay(evs('America/New_York'));
    expect(weeklyXp(ny, at, 'America/New_York')).toBe(80);
    expect(weeklyXp(ny, '2025-01-09', 'America/New_York')).toBe(80);
    expect(weekStartOf('2025-01-12')).toBe('2025-01-06');
    expect(currentWeekStart(at, 'Asia/Tokyo')).toBe('2025-01-13');
  });

  it('week boundaries are exact', () => {
    const s = replay([onboard(10, 0, T0 - DAY), level(T0 - 1, 20, 'a'), level(T0, 10, 'b'), level(T0 + 7 * DAY - 1, 5, 'c'), level(T0 + 7 * DAY, 7, 'd')]);
    expect(weeklyXp(s, '2025-01-06', 0)).toBe(15);
  });
});

describe('local time helpers', () => {
  it('converts local wall clock across DST', () => {
    // Berlin: UTC+1 in January, UTC+2 in July.
    expect(localTimeToMs('2025-01-15', 20 * 60, 'Europe/Berlin')).toBe(Date.UTC(2025, 0, 15, 19));
    expect(localTimeToMs('2025-07-15', 20 * 60, 'Europe/Berlin')).toBe(Date.UTC(2025, 6, 15, 18));
    expect(localMinuteOfDay(Date.UTC(2025, 6, 15, 18), 'Europe/Berlin')).toBe(20 * 60);
    expect(localTimeToMs('2025-01-15', 600, -300)).toBe(Date.UTC(2025, 0, 15, 15));
  });
});

describe('notification planner', () => {
  const prefs: NotificationPrefs = {
    enabled: true,
    reminderTime: '18:00',
    quietHours: { start: '22:00', end: '08:00' },
    tz: 0,
  };
  const noon = T0 + 8 * H; // Monday 08:00 UTC
  const streaky = (): ReturnType<typeof replay> => replay([onboard(10), level(T0 - DAY + 12 * H, 50, 'a'), level(T0 - 2 * DAY + 12 * H, 50, 'b')]);
  const kinds = (p: ReturnType<typeof planNotifications>) => p.map((n) => `${n.date}:${n.kind}`);

  it('schedules the daily reminder and the evening nudge when a streak is at risk', () => {
    const plan = planNotifications(streaky(), { ...prefs, reminderTime: '09:00' }, noon);
    expect(plan.filter((n) => n.date === '2025-01-06').map((n) => n.kind)).toEqual(['daily-reminder', 'streak-at-risk']);
    expect(plan[0]!.at).toBe(T0 + 9 * H);
  });

  it('sends nothing today when the goal is already met', () => {
    const s = replay([onboard(10), level(T0 + 7 * H, 50, 'a')]);
    const plan = planNotifications(s, prefs, noon);
    expect(plan.every((n) => n.date > '2025-01-06')).toBe(true);
  });

  it('no streak means no streak nudge', () => {
    const plan = planNotifications(replay([onboard(10)]), prefs, noon);
    expect(plan.some((n) => n.kind === 'streak-at-risk')).toBe(false);
    expect(plan.some((n) => n.kind === 'daily-reminder')).toBe(true);
  });

  it('never plans inside quiet hours', () => {
    const late = { ...prefs, reminderTime: '23:00' };
    const plan = planNotifications(streaky(), late, noon);
    expect(plan.some((n) => n.kind === 'daily-reminder')).toBe(false);
    const early = planNotifications(streaky(), { ...prefs, reminderTime: '07:00' }, T0 - 2 * H);
    expect(early.some((n) => n.kind === 'daily-reminder')).toBe(false);
  });

  it('caps notifications per day and keeps the most important', () => {
    const cards = Array.from({ length: 6 }, (_, i) => review(T0 - 30 * DAY + i, 3, `c${i}`));
    const s = replay([onboard(10), level(T0 - DAY + 12 * H, 50, 'a'), ...cards]);
    const two = planNotifications(s, { ...prefs, reminderTime: '15:00' }, noon).filter((n) => n.date === '2025-01-06');
    expect(two.map((n) => n.kind)).toEqual(['daily-reminder', 'streak-at-risk']);
    const one = planNotifications(s, { ...prefs, maxPerDay: 1 }, noon).filter((n) => n.date === '2025-01-06');
    expect(one.map((n) => n.kind)).toEqual(['daily-reminder']);
  });

  it('adds a review-due nudge when enough cards are due and there is room', () => {
    const cards = Array.from({ length: 6 }, (_, i) => review(T0 - 30 * DAY + i, 1, `c${i}`));
    const s = replay([onboard(10), ...cards]);
    const plan = planNotifications(s, { ...prefs, maxPerDay: 3 }, noon);
    expect(kinds(plan)).toContain('2025-01-06:review-due');
  });

  it('drops the evening nudge when it would land right next to the reminder', () => {
    const plan = planNotifications(streaky(), prefs, noon).filter((n) => n.date === '2025-01-06');
    expect(plan.map((n) => n.kind)).toEqual(['daily-reminder']); // 18:00 and 19:30 are less than 2h apart
  });

  it('backs off after ignored nudges and pauses after 3', () => {
    const s = streaky();
    const one = planNotifications(s, { ...prefs, ignoredInARow: 1 }, noon).filter((n) => n.date === '2025-01-06');
    expect(one).toHaveLength(1);
    expect(planNotifications(s, { ...prefs, ignoredInARow: 3 }, noon)).toEqual([]);
    expect(planNotifications(s, { ...prefs, enabled: false }, noon)).toEqual([]);
  });

  it('is deterministic and respects the player timezone', () => {
    const s = streaky();
    expect(planNotifications(s, prefs, noon)).toEqual(planNotifications(s, prefs, noon));
    const tokyo = planNotifications(s, { ...prefs, tz: 'Asia/Tokyo', quietHours: null }, noon);
    expect(tokyo[0]!.at % DAY).toBe((18 - 9 + 24) % 24 * H);
  });
});

describe('share payloads', () => {
  it('level completion', () => {
    const p = buildSharePayload({ kind: 'level-complete', levelTitle: 'The ready shelf', stars: 3, xp: 50, streak: 4 });
    expect(p).toMatchObject({ kind: 'level-complete', stars: 3, streak: 4, title: 'Built: The ready shelf' });
    expect(p.stats.map((s) => s.label)).toEqual(['Stars', 'XP', 'Streak']);
    expect(p.text).toContain('3 of 3 stars');
  });

  it('streak milestone', () => {
    const p = buildSharePayload({ kind: 'streak-milestone', days: 30 });
    expect(p).toMatchObject({ stars: null, streak: 30, title: '30 days in a row' });
  });

  it('daily incident numbering, cells and failure copy', () => {
    expect(dailyIncidentNumber('2026-01-01')).toBe(1);
    expect(dailyIncidentNumber('2026-05-22')).toBe(142);
    const p = buildSharePayload({
      kind: 'daily-incident',
      date: '2026-05-22',
      stars: 2,
      costPerMonth: 840.4,
      p99Ms: 123.6,
      goals: [{ label: 'Speed', passed: true }, { label: 'Errors', passed: false, near: true }, { label: 'Budget', passed: false }],
    });
    expect(p.title).toBe('Incident #142');
    expect(p.cells?.map((c) => c.result)).toEqual(['pass', 'near', 'fail']);
    expect(p.stats.find((s) => s.label === 'Cost')?.value).toBe('840 per month');
    const bad = buildSharePayload({ kind: 'daily-incident', date: '2026-05-22', stars: 0, costPerMonth: 1, p99Ms: 1 });
    expect(bad.line).toMatch(/Try again/);
  });

  it('carries no personal data fields and no emoji', () => {
    const p = buildSharePayload({ kind: 'level-complete', levelTitle: 'X', stars: 1, xp: 1 });
    expect(Object.keys(p).sort()).toEqual(['kind', 'line', 'stars', 'stats', 'streak', 'text', 'title']);
    expect(/\p{Extended_Pictographic}/u.test(p.text)).toBe(false);
  });
});
