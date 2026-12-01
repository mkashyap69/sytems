import { handleLeaderboard, handleGetIncident, handleSubmit } from './daily-incident';
import type { DailyIncidentRepository, VerifySubmission } from './daily-incident';
import type { HttpDeps } from './http';
import { handleGetLeague, handleLeagueOpt, refreshMemberXp } from './league';
import type { LeagueRepository } from './league';
import { handlePull } from './pull';
import { handleSync } from './sync';
import type { CommunityHandler } from './community/router';

export interface ApiDeps extends HttpDeps {
  league: LeagueRepository;
  incidents: DailyIncidentRepository;
  /** Defaults to the sim-engine verifier. Tests inject fakes. */
  verify?: VerifySubmission;
  /** Gallery, events, billing, social, teams and account routes (see community/router.ts). Tried first. */
  community?: CommunityHandler;
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * One authenticated router for every edge function (Supabase routes by function name, so the same handler is
 * mounted as sync, league and daily-incident). Matching is on the path suffix:
 *   POST sync                       upload events
 *   GET  sync/events                download events
 *   GET  league                     my cohort standings
 *   POST league/opt                 { optIn }
 *   GET  daily-incident/today       ?date= the puzzle and seed
 *   POST daily-incident/submit      { date, graph, claimed }
 *   GET  daily-incident/leaderboard ?date=
 */
export function createApiRequestHandler(deps: ApiDeps): (req: Request) => Promise<Response> {
  return async (req) => {
    if (deps.community) {
      const handled = await deps.community(req);
      if (handled) return handled;
    }
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '');
    const route = /(sync\/events|sync|league\/opt|league|daily-incident\/(?:today|submit|leaderboard))$/.exec(path)?.[1];
    if (!route) return json(404, { error: 'not found' });
    const expected = route === 'sync' || route === 'league/opt' || route === 'daily-incident/submit' ? 'POST' : 'GET';
    if (req.method !== expected) return json(405, { error: `${expected} only for /${route}` });

    const userId = await deps.authenticate(req.headers.get('authorization'));
    if (!userId) return json(401, { error: 'unauthorized' });
    const now = deps.now();

    if (route === 'sync/events') {
      const res = await handlePull({
        userId,
        after: url.searchParams.get('after'),
        limit: url.searchParams.get('limit'),
        repo: deps.repo,
        now,
      });
      return json(res.status, res.body);
    }
    if (route === 'league') {
      const res = await handleGetLeague({ userId, league: deps.league, events: deps.repo, now });
      return json(res.status, res.body);
    }
    if (route === 'daily-incident/today') {
      const res = await handleGetIncident({ date: url.searchParams.get('date'), repo: deps.incidents, now });
      return json(res.status, res.body);
    }
    if (route === 'daily-incident/leaderboard') {
      const res = await handleLeaderboard({ userId, date: url.searchParams.get('date'), repo: deps.incidents, now });
      return json(res.status, res.body);
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json(400, { error: 'invalid JSON' });
    }
    if (route === 'league/opt') {
      const res = await handleLeagueOpt({ userId, body, league: deps.league, now });
      return json(res.status, res.body);
    }
    if (route === 'daily-incident/submit') {
      const res = await handleSubmit({ userId, body, repo: deps.incidents, now, verify: deps.verify });
      return json(res.status, res.body);
    }
    const res = await handleSync({ userId, body, repo: deps.repo, now });
    if (res.status === 200 && res.body.accepted.length > 0) {
      // Keep the player's cohort standing fresh. XP is recomputed from the stored events, never from the client.
      try {
        await refreshMemberXp({ league: deps.league, events: deps.repo }, userId, now);
      } catch {
        // The sync itself succeeded; the weekly job will catch up.
      }
    }
    return json(res.status, res.body);
  };
}
