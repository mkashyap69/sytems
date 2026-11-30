import type { ApiClient, CallResult, LeagueResponse } from '@stackopolis/api-client';
import { describe, expect, it } from 'vitest';
import { createEngagementApi } from './api';
import { leagueView, loadLeagueView, setOptAndLoad, timeLeftLabel, weekEndsAt, zoneExplainer } from './leagueView';

const H = 3_600_000;
const D = 24 * H;
const WEEK = '2026-05-18'; // a Monday
const NOW = Date.UTC(2026, 4, 20, 10);

const standings = (over: Partial<LeagueResponse> = {}): LeagueResponse => ({
  optedIn: true,
  weekStart: WEEK,
  tier: 2,
  tierName: 'LAN',
  standings: [
    { rank: 1, displayName: 'Ada', weeklyXp: 300, isMe: false, zone: 'promote' },
    { rank: 2, displayName: 'Me', weeklyXp: 120, isMe: true, zone: 'safe' },
    { rank: 3, displayName: 'Cy', weeklyXp: 10, isMe: false, zone: 'demote' },
  ],
  me: { rank: 2, weeklyXp: 120 },
  promoteCount: 1,
  demoteCount: 1,
  ...over,
});
const ok = (d: LeagueResponse): CallResult<LeagueResponse> => ({ ok: true, data: d });

/** A fake signed-in client with an in-memory league. */
function fakeClient() {
  let optedIn = false;
  const calls: string[] = [];
  const api = {
    async getLeague() {
      calls.push('get');
      return ok(optedIn ? standings() : standings({ optedIn: false, tier: null, tierName: null, standings: [], me: null }));
    },
    async setLeagueOptIn(v: boolean) {
      calls.push(`opt:${v}`);
      optedIn = v;
      return { ok: true as const, data: { optedIn: v } };
    },
  } satisfies Pick<ApiClient, 'getLeague' | 'setLeagueOptIn'>;
  return { api, calls };
}

describe('time left in the week', () => {
  it('the week ends on the next Monday at 12:00 UTC', () => {
    expect(weekEndsAt(WEEK)).toBe(Date.UTC(2026, 4, 25, 12));
  });
  it('reads in days and hours, then hours, then under an hour', () => {
    expect(timeLeftLabel(2 * D + 4 * H)).toBe('2 days 4 hours left');
    expect(timeLeftLabel(D + H)).toBe('1 day 1 hour left');
    expect(timeLeftLabel(5 * H + 10)).toBe('5 hours left');
    expect(timeLeftLabel(30 * 60_000)).toBe('Under an hour left');
    expect(timeLeftLabel(0)).toBe('The week is closing');
  });
});

describe('leagueView', () => {
  it('guest, offline, expired sign-in and server errors in plain words', () => {
    expect(leagueView({ ok: false, reason: 'guest' }, NOW)).toMatchObject({ kind: 'guest', message: expect.stringContaining('Sign in') });
    expect(leagueView({ ok: false, reason: 'offline' }, NOW)).toMatchObject({ kind: 'offline', message: expect.stringContaining('No connection') });
    expect(leagueView({ ok: false, reason: 'unauthorized' }, NOW).kind).toBe('guest');
    expect(leagueView({ ok: false, reason: 'server-error' }, NOW).kind).toBe('error');
  });
  it('not opted in shows the opt-in card', () => {
    expect(leagueView(ok(standings({ optedIn: false })), NOW).kind).toBe('opt-in');
  });
  it('opted in: tier, rank, XP, zones with words, and time left', () => {
    const v = leagueView(ok(standings()), NOW);
    if (v.kind !== 'standings') throw new Error('expected standings');
    expect(v).toMatchObject({ tierName: 'LAN', myRank: 2, myXp: 120, promoteCount: 1, demoteCount: 1 });
    expect(v.rows.map((r) => r.zoneLabel)).toEqual(['Moving up', 'Safe', 'Moving down']);
    expect(v.rows.find((r) => r.isMe)!.name).toBe('You');
    expect(v.timeLeft).toBe('5 days 2 hours left');
    expect(v.summary).toMatch(/#2 in LAN: safe/);
  });
  it('the summary follows my zone', () => {
    const base = standings();
    const up = leagueView(ok({ ...base, standings: base.standings.map((s) => (s.isMe ? { ...s, zone: 'promote' as const } : s)) }), NOW);
    const down = leagueView(ok({ ...base, standings: base.standings.map((s) => (s.isMe ? { ...s, zone: 'demote' as const } : s)) }), NOW);
    expect(up).toMatchObject({ summary: expect.stringContaining('move up') });
    expect(down).toMatchObject({ summary: expect.stringContaining('moves down') });
  });
  it('opted in but not placed yet', () => {
    const v = leagueView(ok(standings({ standings: [], me: null })), NOW);
    expect(v).toMatchObject({ kind: 'standings', myRank: null, summary: expect.stringContaining('being put together') });
  });
});

describe('zoneExplainer', () => {
  it('says who moves, and that the first and top leagues have no way down or up', () => {
    expect(zoneExplainer(2, 5, 5)).toBe('The top 5 move up a league (with some XP this week). The bottom 5 move down. It happens when the week ends.');
    expect(zoneExplainer(1, 2, 2)).toMatch(/Nobody moves down from the first league/);
    expect(zoneExplainer(7, 2, 2)).toMatch(/Nobody moves up from the top league/);
  });
});

describe('with a fake client', () => {
  it('opt in then standings; leaving goes back to the opt-in card', async () => {
    const { api, calls } = fakeClient();
    expect((await loadLeagueView(api, NOW)).kind).toBe('opt-in');
    expect((await setOptAndLoad(api, true, NOW)).kind).toBe('standings');
    expect((await setOptAndLoad(api, false, NOW)).kind).toBe('opt-in');
    expect(calls).toEqual(['get', 'opt:true', 'get', 'opt:false', 'get']);
  });
  it('a failed opt call is shown as such and does not reload', async () => {
    const calls: string[] = [];
    const api = {
      getLeague: async () => (calls.push('get'), ok(standings())),
      setLeagueOptIn: async () => ({ ok: false as const, reason: 'offline' as const }),
    };
    expect((await setOptAndLoad(api, true, NOW)).kind).toBe('offline');
    expect(calls).toEqual([]);
  });
  it('with nobody signed in every call answers guest', async () => {
    const api = createEngagementApi(() => null);
    expect(await api.getLeague()).toEqual({ ok: false, reason: 'guest' });
    expect(await api.setLeagueOptIn(true)).toEqual({ ok: false, reason: 'guest' });
    expect(await api.getDailyIncident()).toEqual({ ok: false, reason: 'guest' });
    expect((await loadLeagueView(api, NOW)).kind).toBe('guest');
  });
  it('with a client it forwards the call', async () => {
    const { api: league } = fakeClient();
    const api = createEngagementApi(() => league as unknown as ApiClient);
    expect((await loadLeagueView(api, NOW)).kind).toBe('opt-in');
  });
});
