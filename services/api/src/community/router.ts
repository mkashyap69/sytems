import { deleteAccount, exportAccount } from './account';
import { deleteBlueprint, getBlueprint, getShared, listBlueprints, remixShared, saveBlueprint, shareBlueprint, unshareBlueprint } from './blueprints';
import { getMyEntitlements, revenueCatWebhook, stripeWebhook } from './billing';
import type { CommunityDeps, Ctx, RouteHandler } from './context';
import { eventLeaderboard, joinEvent, listActiveEvents, submitEvent } from './events';
import { closeRequest, createReviewRequest, leaveReview, listOpenRequests, moderationDecision, moderationQueue, myRequests, reportContent } from './reviews';
import {
  acceptFriend, addBlock, createGuild, declineFriend, joinGuild, kickFromGuild, leaveGuild, listBlocks, listFriendRequests, listFriends, myFriendCode,
  myGuild, removeBlock, removeFriend, requestFriend,
} from './social';
import {
  acceptInvite, createOrg, inviteMember, leaveOrg, listInvites, listMembers, listMyOrgs, removeMember, revokeInvite, setMemberRole, teamProgress,
} from './teams';
import { fail } from './util';
import type { Reply } from './util';

interface Route {
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  handler: RouteHandler;
  /** No sign-in. Only the shared-link read and the signed webhooks. */
  public?: true;
}


const ROUTES: Route[] = [
  { method: 'POST', path: 'blueprints', handler: saveBlueprint },
  { method: 'GET', path: 'blueprints', handler: listBlueprints },
  { method: 'GET', path: 'blueprints/:id', handler: getBlueprint },
  { method: 'DELETE', path: 'blueprints/:id', handler: deleteBlueprint },
  { method: 'POST', path: 'blueprints/:id/share', handler: shareBlueprint },
  { method: 'POST', path: 'blueprints/:id/unshare', handler: unshareBlueprint },
  { method: 'GET', path: 'shared/:token', handler: getShared, public: true },
  { method: 'POST', path: 'shared/:token/remix', handler: remixShared },

  { method: 'GET', path: 'events/active', handler: listActiveEvents },
  { method: 'POST', path: 'events/:id/join', handler: joinEvent },
  { method: 'POST', path: 'events/:id/submit', handler: submitEvent },
  { method: 'GET', path: 'events/:id/leaderboard', handler: eventLeaderboard },

  { method: 'GET', path: 'me/entitlements', handler: getMyEntitlements },

  { method: 'GET', path: 'friends/code', handler: myFriendCode },
  { method: 'POST', path: 'friends/requests', handler: requestFriend },
  { method: 'GET', path: 'friends/requests', handler: listFriendRequests },
  { method: 'POST', path: 'friends/requests/:id/accept', handler: acceptFriend },
  { method: 'POST', path: 'friends/requests/:id/decline', handler: declineFriend },
  { method: 'GET', path: 'friends', handler: listFriends },
  { method: 'DELETE', path: 'friends/:id', handler: removeFriend },
  { method: 'POST', path: 'blocks', handler: addBlock },
  { method: 'GET', path: 'blocks', handler: listBlocks },
  { method: 'DELETE', path: 'blocks/:id', handler: removeBlock },

  { method: 'POST', path: 'guilds', handler: createGuild },
  { method: 'POST', path: 'guilds/join', handler: joinGuild },
  { method: 'GET', path: 'guilds/mine', handler: myGuild },
  { method: 'POST', path: 'guilds/leave', handler: leaveGuild },
  { method: 'DELETE', path: 'guilds/members/:memberId', handler: kickFromGuild },

  { method: 'POST', path: 'reviews/requests', handler: createReviewRequest },
  { method: 'GET', path: 'reviews/requests/open', handler: listOpenRequests },
  { method: 'GET', path: 'reviews/requests/mine', handler: myRequests },
  { method: 'POST', path: 'reviews/requests/:id/close', handler: closeRequest },
  { method: 'POST', path: 'reviews/requests/:id/reviews', handler: leaveReview },
  { method: 'POST', path: 'reports', handler: reportContent },
  { method: 'GET', path: 'moderation/queue', handler: moderationQueue },
  { method: 'POST', path: 'moderation/decisions', handler: moderationDecision },

  { method: 'POST', path: 'teams', handler: createOrg },
  { method: 'GET', path: 'teams', handler: listMyOrgs },
  { method: 'POST', path: 'teams/invites/accept', handler: acceptInvite },
  { method: 'POST', path: 'teams/:id/invites', handler: inviteMember },
  { method: 'GET', path: 'teams/:id/invites', handler: listInvites },
  { method: 'DELETE', path: 'teams/:id/invites/:inviteId', handler: revokeInvite },
  { method: 'GET', path: 'teams/:id/members', handler: listMembers },
  { method: 'DELETE', path: 'teams/:id/members/:memberId', handler: removeMember },
  { method: 'POST', path: 'teams/:id/members/:memberId/role', handler: setMemberRole },
  { method: 'POST', path: 'teams/:id/leave', handler: leaveOrg },
  { method: 'GET', path: 'teams/:id/progress', handler: teamProgress },

  { method: 'GET', path: 'account/export', handler: exportAccount },
  { method: 'DELETE', path: 'account', handler: deleteAccount },
];

export type CommunityHandler = (req: Request) => Promise<Response | null>;

/** Route prefixes the community router owns. The main router calls it first and falls through on `null`. */
export const COMMUNITY_PREFIXES = ['blueprints', 'shared', 'events', 'me', 'friends', 'blocks', 'guilds', 'reviews', 'reports', 'moderation', 'teams', 'account', 'webhooks'] as const;

const compiled = ROUTES.map((r) => ({ r, segs: r.path.split('/') }));

function match(segs: string[], path: string[]): Record<string, string> | null {
  if (segs.length !== path.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]!;
    if (s.startsWith(':')) {
      try {
        params[s.slice(1)] = decodeURIComponent(path[i]!);
      } catch {
        return null;
      }
    } else if (s !== path[i]) return null;
  }
  return params;
}

const json = (r: Reply): Response => new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });

/**
 * Handles every community route (see README). Returns null when the path is not one of ours, so the caller can try
 * its own routes. Supabase mounts each prefix as its own function, so a leading /functions/v1 is ignored.
 *
 *   blueprints      POST /blueprints, GET /blueprints, GET|DELETE /blueprints/:id, POST /blueprints/:id/share|unshare
 *   shared          GET /shared/:token (public), POST /shared/:token/remix
 *   events          GET /events/active, POST /events/:id/join|submit, GET /events/:id/leaderboard
 *   me              GET /me/entitlements
 *   webhooks        POST /webhooks/stripe, POST /webhooks/revenuecat (signed, no JWT)
 *   friends, blocks, guilds, reviews, reports, moderation, teams, account: see supabase/README.md
 */
export function createCommunityHandler(deps: CommunityDeps): CommunityHandler {
  return async (req) => {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^.*?\/functions\/v1/, '').split('/').filter(Boolean);
    if (!path.length || !(COMMUNITY_PREFIXES as readonly string[]).includes(path[0]!)) return null;

    try {
      if (path[0] === 'webhooks') {
        if (req.method !== 'POST' || path.length !== 2 || !['stripe', 'revenuecat'].includes(path[1]!)) return json(fail(path.length === 2 && req.method !== 'POST' ? 405 : 404, 'not_found', 'Not found.'));
        const text = await req.text();
        return json(
          path[1] === 'stripe'
            ? await stripeWebhook(deps, text, req.headers.get('stripe-signature'))
            : await revenueCatWebhook(deps, text, { authorization: req.headers.get('authorization'), signature: req.headers.get('x-revenuecat-signature') }),
        );
      }

      let route: Route | null = null;
      let params: Record<string, string> = {};
      let pathMatched = false;
      for (const { r, segs } of compiled) {
        const m = match(segs, path);
        if (!m) continue;
        pathMatched = true;
        if (r.method === req.method) {
          route = r;
          params = m;
          break;
        }
      }
      if (!route) return json(fail(pathMatched ? 405 : 404, pathMatched ? 'method_not_allowed' : 'not_found', pathMatched ? 'That method is not allowed here.' : 'Not found.'));

      let userId = '';
      if (!route.public) {
        const id = await deps.authenticate(req.headers.get('authorization'));
        if (!id) return json(fail(401, 'unauthorized', 'Sign in to continue.'));
        userId = id;
      }
      let body: unknown = {};
      if (req.method !== 'GET') {
        const text = await req.text();
        if (text.trim()) {
          try {
            body = JSON.parse(text);
          } catch {
            return json(fail(400, 'invalid_json', 'The request body is not valid JSON.'));
          }
        }
      }
      const ctx: Ctx = { userId, deps, now: deps.now(), url, params, body };
      return json(await route.handler(ctx));
    } catch (e) {
      console.error('community handler failed', e instanceof Error ? e.message : e);
      return json(fail(500, 'server_error', 'Something went wrong. Try again.'));
    }
  };
}
