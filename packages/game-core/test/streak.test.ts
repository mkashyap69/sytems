import { describe, expect, it } from 'vitest';
import {
  addDays, diffDays, localDate, missedDaysToFreeze, replay, streakInfo, type GameEvent,
} from '../src';
import { DAY, T0, level, onboard, uid } from './helpers';

/** A day counts with one 50 XP level (goal Regular = 40 XP). */
const dayAt = (i: number, hour = 12) => level(T0 + i * DAY + hour * 3_600_000, 50);

describe('time', () => {
  it('local dates for offsets and IANA zones', () => {
    const t = Date.UTC(2025, 0, 6, 23, 30);
    expect(localDate(t, 0)).toBe('2025-01-06');
    expect(localDate(t, 60)).toBe('2025-01-07');
    expect(localDate(t, -300)).toBe('2025-01-06');
    expect(localDate(t, 'Asia/Tokyo')).toBe('2025-01-07');
    expect(localDate(t, 'America/New_York')).toBe('2025-01-06');
  });
  it('calendar arithmetic across month and leap day', () => {
    expect(addDays('2024-02-28', 2)).toBe('2024-03-01');
    expect(addDays('2025-01-01', -1)).toBe('2024-12-31');
    expect(diffDays('2025-03-01', '2025-03-31')).toBe(30);
  });
});

describe('streak', () => {
  it('counts consecutive goal days and survives an unfinished today', () => {
    const s = replay([onboard(10), dayAt(0), dayAt(1), dayAt(2)]);
    expect(streakInfo(s, T0 + 2 * DAY + 13 * 3_600_000).current).toBe(3);
    const next = streakInfo(s, T0 + 3 * DAY + 1000);
    expect(next.current).toBe(3);
    expect(next.todayDone).toBe(false);
    expect(next.atRisk).toBe(true);
    expect(streakInfo(s, T0 + 4 * DAY + 1000).current).toBe(0);
  });
  it('goal not met does not count; session minutes do', () => {
    const small = level(T0 + 1000, 30); // 30 < 40
    expect(streakInfo(replay([onboard(10), small]), T0 + 2000).todayDone).toBe(false);
    const withSession: GameEvent = { id: uid(), at: T0 + 3000, type: 'SessionFinished', minutes: 10 };
    expect(streakInfo(replay([onboard(10), small, withSession]), T0 + 4000).todayDone).toBe(true);
    const short: GameEvent = { id: uid(), at: T0 + 3000, type: 'SessionFinished', minutes: 4 };
    expect(streakInfo(replay([onboard(10), short]), T0 + 4000).todayDone).toBe(false);
  });
  it('casual goal is 20 XP, intense 80', () => {
    expect(streakInfo(replay([onboard(5), level(T0, 20)]), T0 + 1).todayDone).toBe(true);
    expect(streakInfo(replay([onboard(20), level(T0, 50)]), T0 + 1).todayDone).toBe(false);
  });
  it('crossing local midnight splits days', () => {
    // UTC+2: 21:30 UTC is 23:30 local, 22:30 UTC is 00:30 next local day
    const a = level(Date.UTC(2025, 0, 6, 21, 30), 50);
    const b = level(Date.UTC(2025, 0, 6, 22, 30), 50);
    const s = replay([onboard(10, 120), a, b]);
    expect(Object.keys(s.days).sort()).toEqual(['2025-01-06', '2025-01-07']);
    expect(streakInfo(s, Date.UTC(2025, 0, 6, 23, 0)).current).toBe(2);
  });
  it('same UTC instant, different zone, different day', () => {
    const e = level(Date.UTC(2025, 0, 6, 23, 0), 50);
    expect(Object.keys(replay([onboard(10, 'Asia/Tokyo'), e]).days)).toEqual(['2025-01-07']);
    expect(Object.keys(replay([onboard(10, 'America/Los_Angeles'), e]).days)).toEqual(['2025-01-06']);
  });
  it('DST spring forward and fall back keep one entry per local day', () => {
    const tz = 'America/New_York';
    // US DST begins 2025-03-09 (23h day) and ends 2025-11-02 (25h day)
    const spring = [8, 9, 10].map((d) => level(Date.UTC(2025, 2, d, 17), 50));
    const s1 = replay([onboard(10, tz, Date.UTC(2025, 2, 1)), ...spring]);
    expect(Object.keys(s1.days)).toEqual(['2025-03-08', '2025-03-09', '2025-03-10']);
    expect(streakInfo(s1, Date.UTC(2025, 2, 10, 18)).current).toBe(3);
    // 23:30 local on the 25h day and 00:30 the next local day are 1h apart in UTC
    const late = level(Date.UTC(2025, 10, 3, 4, 30), 50); // 23:30 EST Nov 2
    const early = level(Date.UTC(2025, 10, 3, 5, 30), 50); // 00:30 EST Nov 3
    const s2 = replay([onboard(10, tz, Date.UTC(2025, 9, 1)), late, early]);
    expect(Object.keys(s2.days).sort()).toEqual(['2025-11-02', '2025-11-03']);
    // fall back repeated hour: 01:30 EDT and 01:30 EST are the same local day
    const e1 = level(Date.UTC(2025, 10, 2, 5, 30), 30);
    const e2 = level(Date.UTC(2025, 10, 2, 6, 30), 30);
    const s3 = replay([onboard(10, tz, Date.UTC(2025, 9, 1)), e1, e2]);
    expect(Object.keys(s3.days)).toEqual(['2025-11-02']);
    expect(s3.days['2025-11-02']?.met).toBe(true);
  });
  it('travel: timezone change is rate limited and does not rewrite old days', () => {
    const tz1: GameEvent = { id: uid(), at: T0 + 10 * DAY, type: 'TimezoneChanged', tz: 'Asia/Tokyo' };
    const tz2: GameEvent = { id: uid(), at: T0 + 12 * DAY, type: 'TimezoneChanged', tz: 'America/Los_Angeles' };
    const tz3: GameEvent = { id: uid(), at: T0 + 18 * DAY, type: 'TimezoneChanged', tz: 'America/Los_Angeles' };
    const before = level(T0 + 9 * DAY + 23 * 3_600_000, 50);
    const s = replay([onboard(10, 'UTC'), before, tz1, tz2]);
    expect(s.settings.tz).toBe('Asia/Tokyo');
    expect(Object.keys(s.days)).toEqual(['2025-01-15']);
    expect(replay([onboard(10, 'UTC'), before, tz1, tz2, tz3]).settings.tz).toBe('America/Los_Angeles');
  });
  it('weekend shield halves the goal on Sat/Sun only', () => {
    const toggle: GameEvent = { id: uid(), at: T0 - 1000, type: 'WeekendShieldToggled', enabled: true };
    const sat = level(T0 + 5 * DAY + 1000, 20); // 2025-01-11 is Saturday
    const mon = level(T0 + 7 * DAY + 1000, 20);
    const s = replay([onboard(10), toggle, sat, mon]);
    expect(s.days['2025-01-11']?.met).toBe(true);
    expect(s.days['2025-01-13']?.met).toBe(false);
  });
  it('longest streak is tracked', () => {
    const s = replay([onboard(10), dayAt(0), dayAt(1), dayAt(2), dayAt(5), dayAt(6)]);
    expect(streakInfo(s, T0 + 6 * DAY + 5).longest).toBe(3);
    expect(streakInfo(s, T0 + 6 * DAY + 5).current).toBe(2);
  });
});

describe('freezes', () => {
  const frozen = (day: number, at: number): GameEvent => ({
    id: uid(), at, type: 'FreezeUsed', day: localDate(T0 + day * DAY, 0),
  });
  const earn = (at: number): GameEvent => ({ id: uid(), at, type: 'FreezeEarned', reason: 'test' });

  it('a freeze bridges one missed day without adding to the count and is consumed', () => {
    const s = replay([onboard(10), earn(T0 - 500), dayAt(0), dayAt(1), frozen(2, T0 + 3 * DAY), dayAt(3)]);
    expect(s.freezes).toBe(0);
    expect(streakInfo(s, T0 + 3 * DAY + 13 * 3_600_000).current).toBe(3);
  });
  it('without a freeze the streak breaks', () => {
    const s = replay([onboard(10), dayAt(0), dayAt(1), dayAt(3)]);
    expect(streakInfo(s, T0 + 3 * DAY + 13 * 3_600_000).current).toBe(1);
  });
  it('holds at most 2 and cannot use a freeze when none held, on active days or on today', () => {
    expect(replay([earn(1), earn(2), earn(3)]).freezes).toBe(2);
    expect(replay([onboard(10), frozen(1, T0 + 2 * DAY)]).frozenDays).toEqual({});
    const s = replay([onboard(10), earn(T0 - 500), dayAt(0), frozen(0, T0 + DAY)]);
    expect(s.freezes).toBe(1);
    const t = replay([onboard(10), earn(T0 - 500), frozen(1, T0 + DAY + 100)]);
    expect(t.freezes).toBe(1); // day must be strictly before today
  });
  it('purchase costs Bytes and respects the cap', () => {
    const buy = (at: number): GameEvent => ({ id: uid(), at, type: 'FreezePurchased' });
    expect(replay([buy(1)]).freezes).toBe(0);
    const levels = Array.from({ length: 10 }, (_, i) => level(T0 + i * 10, 5, 'b' + i)); // 10 * 5 bytes
    // 50 from levels + 60 from achievements (first-level 5, perfect-1 10, levels-10 15, perfect-10 30) - 50 price
    expect(replay([...levels, buy(T0 + 1000)])).toMatchObject({ freezes: 1, bytes: 60 });
    const many = Array.from({ length: 30 }, (_, i) => level(T0 + i * 10, 5, 'c' + i));
    const s = replay([...many, buy(T0 + 1000), buy(T0 + 1001), buy(T0 + 1002)]);
    expect(s.freezes).toBe(2);
    // 150 level Bytes + 90 achievements (first-level 5, perfect-1 10, levels-10 15, levels-25 30, perfect-10 30) - 100
    expect(s.bytes).toBe(140);
  });
  it('planner covers exactly the gap when affordable, else nothing', () => {
    const base = [onboard(10), earn(T0 - 500), earn(T0 - 400), dayAt(0), dayAt(1)];
    expect(missedDaysToFreeze(replay(base), T0 + 2 * DAY + 1000)).toEqual([]);
    expect(missedDaysToFreeze(replay(base), T0 + 3 * DAY + 1000)).toEqual(['2025-01-08']);
    expect(missedDaysToFreeze(replay(base), T0 + 4 * DAY + 1000)).toEqual(['2025-01-08', '2025-01-09']);
    expect(missedDaysToFreeze(replay(base), T0 + 5 * DAY + 1000)).toEqual([]);
  });
  it('milestone at 7 days awards Bytes and a freeze once', () => {
    const days = Array.from({ length: 8 }, (_, i) => dayAt(i));
    const s = replay([onboard(10), ...days]);
    expect(s.milestones).toEqual({ '7': true });
    expect(s.freezes).toBe(1);
    // 40 level Bytes + 25 milestone + achievements (first-level 5, perfect-1 10, streak-7 10)
    expect(s.bytes).toBe(8 * 5 + 25 + 25);
  });
});

describe('repair', () => {
  it('a double-goal day repairs yesterday', () => {
    const miss = [onboard(10), dayAt(0), dayAt(1)];
    const now = T0 + 3 * DAY + 3_600_000;
    const info = streakInfo(replay(miss), now);
    expect(info.current).toBe(0); // broken until repaired
    expect(info.repair).toEqual({ missedDay: '2025-01-08', xpNeeded: 80 });
    const repaired = replay([...miss, level(now, 50), level(now + 10, 50)]);
    const r = streakInfo(repaired, now + 100);
    expect(r.current).toBe(4);
    expect(r.repair).toBeNull();
  });
  it('a single goal day does not repair', () => {
    const s = replay([onboard(10), dayAt(0), dayAt(1), dayAt(3)]);
    expect(streakInfo(s, T0 + 3 * DAY + 13 * 3_600_000).current).toBe(1);
  });
  it('repair window is the next calendar day only', () => {
    const s = replay([onboard(10), dayAt(0), dayAt(1), level(T0 + 4 * DAY, 50), level(T0 + 4 * DAY + 5, 50)]);
    // day 2 stays missed, so there is no live streak for day 4's double goal to repair: streak is 1
    expect(streakInfo(s, T0 + 4 * DAY + 100).current).toBe(1);
  });
  it("a new player's first double-goal day does not invent a repaired day", () => {
    const s = replay([onboard(10), level(T0, 50), level(T0 + 5, 50)]);
    expect(streakInfo(s, T0 + 100).current).toBe(1);
  });
});
