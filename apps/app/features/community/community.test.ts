// View models for events, plans, friends, guilds, reviews, teams and privacy.
import type { EventLeaderboard, Entitlements, Guild, MyReviewRequest, SeasonalEvent, TeamProgress } from '@stackopolis/api-client';
import { describe, expect, it } from 'vitest';
import { boardView, eventCard, eventPuzzle, eventSubmitView, rewardText, timeLeft } from './events';
import { PLAN_ROWS, checkoutUrl, planView, upgradeAction } from './plans';
import { CONFIRM_PHRASE, WHAT_IS_REMOVED, canDelete, exportFileName, exportText } from './privacy';
import { CRITERIA, draftProblem, myRequestView, openRequestRow, readyReview } from './reviews';
import { codeProblem, friendRows, guildView, leaveWarning, normaliseCode } from './social';
import { dashboardView, inviteLink, lastActive, teamCard, tokenFromInput } from './teams';

const NOW = Date.UTC(2026, 11, 1, 12);
const DAY = 86_400_000;

const event: SeasonalEvent = {
  id: 'winter',
  name: 'Winter Rush',
  startsAt: new Date(NOW - DAY).toISOString(),
  endsAt: new Date(NOW + 2 * DAY).toISOString(),
  rules: {
    kind: 'sim',
    brief: 'Snow day orders.',
    seed: 9,
    minStars: 2,
    scenario: { title: 'Snow day', brief: 'x', sim: { durationSec: 12, traffic: { readRps: 100, writeRps: 10, curve: 'steady' }, events: [] }, goals: [{ type: 'p99LatencyMs', max: 300 }] },
  },
  reward: { bytes: 100, badge: 'snow-day' },
  joined: true,
  me: { stars: 2, costPerMonth: 1500.4, p99Ms: 80.2, attempts: 1 },
};

describe('events', () => {
  it('counts the time left in days, then hours', () => {
    expect(timeLeft(new Date(NOW + 2 * DAY).toISOString(), NOW)).toBe('2 days left');
    expect(timeLeft(new Date(NOW + DAY).toISOString(), NOW)).toBe('1 day left');
    expect(timeLeft(new Date(NOW + 3 * 3_600_000).toISOString(), NOW)).toBe('3 hours left');
    expect(timeLeft(new Date(NOW - 1).toISOString(), NOW)).toBe('Closed');
  });
  it('words the reward', () => {
    expect(rewardText({ bytes: 100, badge: 'snow-day' })).toBe('100 Bytes and the snow day badge');
    expect(rewardText({})).toBe('A reward');
  });
  it('turns the rules into the same puzzle shape the Daily Incident plays', () => {
    const p = eventPuzzle(event)!;
    expect(p).toMatchObject({ title: 'Snow day', brief: 'Snow day orders.', seed: 9, practice: false });
    expect(p.goals).toHaveLength(1);
  });
  it('an event without a puzzle is not playable', () => {
    expect(eventPuzzle({ ...event, rules: { kind: 'sim' } })).toBeNull();
    expect(eventCard({ ...event, rules: { kind: 'sim' } }, NOW).playable).toBe(false);
  });
  it('the card says what I have done', () => {
    const c = eventCard(event, NOW);
    expect(c).toMatchObject({ id: 'winter', playable: true, joined: true, minStars: 2, left: '2 days left' });
    expect(c.mine).toBe('2 of 3 stars, 1500 per month, slowest orders 80 ms (1 try)');
  });
  it('reads the submit answers', () => {
    const verified = { passed: true, stars: 2 as const, costPerMonth: 1500, p99Ms: 80, errorRate: 0 };
    expect(eventSubmitView({ ok: true, data: { verified, stored: true, rank: 1 } })).toMatchObject({ kind: 'posted', message: 'Posted. You are #1 on the event leaderboard.' });
    expect(eventSubmitView({ ok: true, data: { verified, stored: false, rank: 3 } }).message).toMatch(/earlier design is better/);
    expect(eventSubmitView({ ok: true, data: { verified: { ...verified, stars: 0, passed: false }, stored: false, rank: null } }).message).toMatch(/no stars/);
    expect(eventSubmitView({ ok: false, reason: 'rejected', error: 'claim_mismatch', verified })).toMatchObject({ kind: 'differs' });
    expect(eventSubmitView({ ok: false, reason: 'rejected', error: 'event_not_open' }).kind).toBe('closed');
    expect(eventSubmitView({ ok: false, reason: 'guest' }).kind).toBe('sign-in');
    expect(eventSubmitView({ ok: false, reason: 'offline' }).kind).toBe('offline');
  });
  it('builds the leaderboard with me marked and the reward line', () => {
    const lb: EventLeaderboard = {
      eventId: 'winter',
      entries: [
        { rank: 1, displayName: 'Ada', stars: 3, costPerMonth: 900, p99Ms: 50, isMe: false },
        { rank: 2, displayName: 'Bo', stars: 2, costPerMonth: 1500, p99Ms: 80, isMe: true },
      ],
      me: null,
      reward: { bytes: 100 },
      rewardEarned: true,
      open: true,
    };
    const v = boardView(lb, 2);
    expect(v.rows.map((r) => r.name)).toEqual(['Ada', 'You']);
    expect(v.myRank).toBe(2);
    expect(v.rewardLine).toBe('Reward earned: 100 Bytes.');
    expect(boardView({ ...lb, rewardEarned: false }, 2).rewardLine).toBe('Earn 2 stars or more to win 100 Bytes.');
    expect(boardView({ ...lb, rewardEarned: false, open: false }, 2).rewardLine).toBe('This event is over.');
    expect(boardView({ ...lb, entries: [], me: null }).empty).toBe(true);
  });
});

describe('plans', () => {
  const free: Entitlements = { plan: 'free', source: null, expiresAt: null, features: { ai_mock_interviews: false, expeditions: false, unlimited_freezes: false, sprint_mode: false }, gated: ['ai_mock_interviews', 'expeditions', 'unlimited_freezes', 'sprint_mode'], limits: { maxFreezes: 2 } };
  it('lists every Pro extra from the decision, and the free core', () => {
    const titles = PLAN_ROWS.map((r) => r.title).join('|');
    for (const t of ['AI mock interviews', 'Expeditions', 'Unlimited streak freezes', 'Sprint mode', 'Higher AI limits', 'The core path']) expect(titles).toContain(t);
    expect(PLAN_ROWS.find((r) => r.title === 'The core path')!.free).toMatch(/free forever/);
  });
  it('reads the entitlement', () => {
    expect(planView(null, NOW).kind).toBe('unknown');
    expect(planView(free, NOW).headline).toBe('You are on the free plan');
    const pro = planView({ ...free, plan: 'pro', source: 'stripe', expiresAt: '2027-01-01T00:00:00Z' }, NOW);
    expect(pro).toMatchObject({ kind: 'pro', headline: 'You have Stackopolis Pro' });
    expect(pro.detail).toMatch(/web checkout/);
    expect(planView({ ...free, plan: 'pro', expiresAt: '2026-01-01T00:00:00Z' }, NOW).headline).toBe('Pro has ended');
  });
  it('only accepts a real web address for checkout', () => {
    expect(checkoutUrl('https://pay.example/checkout?plan=pro')).toBe('https://pay.example/checkout?plan=pro');
    expect(checkoutUrl('  ')).toBeNull();
    expect(checkoutUrl(undefined)).toBeNull();
    expect(checkoutUrl('javascript:alert(1)')).toBeNull();
    expect(checkoutUrl('not a url')).toBeNull();
  });
  it('upgrade opens the page on the web and is a stub on phones', () => {
    expect(upgradeAction('web', 'https://pay.example/')).toEqual({ kind: 'open-web', url: 'https://pay.example/' });
    expect(upgradeAction('web', null).kind).toBe('not-set-up');
    expect(upgradeAction('ios', 'https://pay.example/').kind).toBe('native-soon');
    expect(upgradeAction('android', null).kind).toBe('native-soon');
  });
});

describe('friends and guilds', () => {
  it('cleans and checks codes', () => {
    expect(normaliseCode(' abcd-2345 ')).toBe('ABCD2345');
    expect(codeProblem('')).toMatch(/Type a code/);
    expect(codeProblem('ABC')).toMatch(/shorter/);
    expect(codeProblem('ABCDEFGHJ')).toMatch(/longer/);
    expect(codeProblem('abcd2345')).toBeNull();
  });
  it('lists friends by weekly XP with streak words', () => {
    const rows = friendRows([
      { id: '1', displayName: 'Bo', weeklyXp: 10, streak: 1 },
      { id: '2', displayName: 'Ada', weeklyXp: 300, streak: 5 },
    ]);
    expect(rows.map((r) => r.name)).toEqual(['Ada', 'Bo']);
    expect(rows[0]!.line).toBe('300 XP this week, 5 days streak');
    expect(rows[1]!.line).toBe('10 XP this week, 1 day streak');
  });
  const guild: Guild = {
    name: 'Night Owls', joinCode: 'ABCD2345', role: 'owner', size: 2, maxSize: 30, totalWeeklyXp: 500,
    board: [
      { rank: 1, memberId: 'm1', displayName: 'Ada', role: 'owner', weeklyXp: 300, isMe: true },
      { rank: 2, memberId: 'm2', displayName: 'Bo', role: 'member', weeklyXp: 200, isMe: false },
    ],
  };
  it('shows the guild board', () => {
    const v = guildView(guild);
    expect(v).toMatchObject({ name: 'Night Owls', code: 'ABCD2345', size: '2 of 30 members', total: '500 XP together this week', isOwner: true });
    expect(v.rows.map((r) => [r.name, r.role, r.xp])).toEqual([['You', 'Owner', '300 XP'], ['Bo', 'Member', '200 XP']]);
  });
  it('warns before an owner leaves', () => {
    expect(leaveWarning(guild)).toMatch(/passes to its longest-standing member/);
    expect(leaveWarning({ role: 'owner', size: 1 })).toMatch(/closes/);
    expect(leaveWarning({ role: 'member', size: 5 })).toMatch(/join again/);
  });
});

describe('reviews', () => {
  const ratings = { clarity: 4, scalability: 3, reliability: 5, cost: 2 };
  it('asks for all four scores, then for words', () => {
    expect(draftProblem({ ratings: {}, text: '' })).toMatch(/clarity, scalability, reliability, cost/);
    expect(draftProblem({ ratings: { ...ratings, cost: undefined as never }, text: 'x'.repeat(20) })).toMatch(/cost/);
    expect(draftProblem({ ratings, text: 'short' })).toMatch(/at least 10/);
    expect(draftProblem({ ratings, text: 'x'.repeat(1001) })).toMatch(/under 1000/);
    expect(draftProblem({ ratings, text: 'Cache the menu reads and add a second kitchen.' })).toBeNull();
  });
  it('has the four criteria of the brief', () => {
    expect(CRITERIA.map((c) => c.id)).toEqual(['clarity', 'scalability', 'reliability', 'cost']);
  });
  it('only a complete draft can be sent, trimmed', () => {
    expect(readyReview({ ratings: {}, text: 'long enough text here' })).toBeNull();
    expect(readyReview({ ratings, text: '  Cache the menu reads.  ' })).toEqual({ ratings, text: 'Cache the menu reads.' });
  });
  it('browse rows say who and how many', () => {
    const r = openRequestRow({ id: 'q', title: 'Lunch', authorName: 'Ada', shareToken: 'tok', note: 'n', reviewCount: 1, reviewedByMe: false, createdAt: '' });
    expect(r).toMatchObject({ by: 'By Ada', count: '1 review', canReview: true, token: 'tok' });
    expect(openRequestRow({ id: 'q', title: 'x', authorName: 'a', shareToken: 't', note: '', reviewCount: 2, reviewedByMe: true, createdAt: '' })).toMatchObject({ canReview: false, count: '2 reviews' });
  });
  it('shows reviews on my design with averages', () => {
    const mine: MyReviewRequest = {
      id: 'q', title: 'Lunch', status: 'open', hidden: false, note: '', createdAt: '',
      average: { clarity: 4, scalability: null, reliability: 5, cost: 2.5 },
      reviews: [{ id: 'r1', reviewerName: 'Bo', ratings, text: 'Nice.', createdAt: '' }],
    };
    const v = myRequestView(mine);
    expect(v).toMatchObject({ status: 'Open for reviews', open: true, count: '1 review' });
    expect(v.averages[1]).toEqual({ label: 'Scalability', value: 'no scores yet' });
    expect(v.averages[3]).toEqual({ label: 'Cost', value: '2.5 of 5' });
    expect(v.reviews[0]!.scores).toBe('Clarity 4, Scalability 3, Reliability 5, Cost 2');
    expect(myRequestView({ ...mine, hidden: true }).open).toBe(false);
  });
});

describe('teams', () => {
  it('makes and reads invite links', () => {
    const link = inviteLink('abc_DEF-123', 'https://app.test/');
    expect(link).toBe('https://app.test/team-invite/abc_DEF-123');
    expect(tokenFromInput(link)).toBe('abc_DEF-123');
    expect(tokenFromInput('  rawtoken  ')).toBe('rawtoken');
    expect(tokenFromInput(`${link}?x=1`)).toBe('abc_DEF-123');
  });
  it('team cards explain the plan', () => {
    expect(teamCard({ id: 't', name: 'Acme', role: 'admin', memberCount: 1, planActive: false })).toMatchObject({ isAdmin: true, line: '1 member', plan: expect.stringContaining('No active plan') });
    expect(teamCard({ id: 't', name: 'Acme', role: 'admin', memberCount: 3, planActive: true, seats: 5, planExpiresAt: '2027-01-01T00:00:00Z' }).plan).toBe('Plan active, 5 seats, until 2027-01-01');
    expect(teamCard({ id: 't', name: 'Acme', role: 'member', memberCount: 3, planActive: true }).plan).toBe('Plan active');
  });
  it('words last activity', () => {
    expect(lastActive(null, NOW)).toBe('Not active yet');
    expect(lastActive(new Date(NOW - 1000).toISOString(), NOW)).toBe('Active today');
    expect(lastActive(new Date(NOW - DAY - 1000).toISOString(), NOW)).toBe('Active yesterday');
    expect(lastActive(new Date(NOW - 5 * DAY).toISOString(), NOW)).toBe('Active 5 days ago');
  });
  it('builds the admin dashboard', () => {
    const p: TeamProgress = {
      team: { id: 't', name: 'Acme' },
      members: [
        { memberId: 'a', displayName: 'Ada', role: 'admin', levelsDone: 1, readiness: 20, lastActiveAt: null },
        { memberId: 'b', displayName: 'Bo', role: 'member', levelsDone: 4, readiness: 60.4, lastActiveAt: new Date(NOW - 1000).toISOString() },
      ],
      summary: { memberCount: 2, activeLast7Days: 1, averageLevelsDone: 2.5, averageReadiness: 40.2 },
    };
    const v = dashboardView(p, NOW);
    expect(v.summary.map((s) => s.value)).toEqual(['2', '1', '2.5', '40 of 100']);
    expect(v.rows.map((r) => r.name)).toEqual(['Bo', 'Ada']);
    expect(v.rows[0]).toMatchObject({ levels: '4 levels done', readinessText: 'Readiness 60 of 100', active: 'Active today' });
  });
});

describe('your data', () => {
  it('needs the exact phrase to delete', () => {
    expect(CONFIRM_PHRASE).toBe('DELETE MY ACCOUNT');
    expect(canDelete('DELETE MY ACCOUNT')).toBe(true);
    expect(canDelete('  DELETE MY ACCOUNT ')).toBe(true);
    expect(canDelete('delete my account')).toBe(false);
    expect(canDelete('')).toBe(false);
  });
  it('names the export file by day and pretty-prints it', () => {
    expect(exportFileName(NOW)).toBe('stackopolis-my-data-2026-12-01.json');
    const text = exportText({ format: 1, exportedAt: 'x', progress: { events: [] } });
    expect(JSON.parse(text)).toMatchObject({ format: 1 });
    expect(text).toContain('\n');
  });
  it('explains what is removed', () => {
    expect(WHAT_IS_REMOVED.join(' ')).toMatch(/gallery/);
    expect(WHAT_IS_REMOVED.join(' ')).toMatch(/friend/);
  });
});
