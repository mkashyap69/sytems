import { z } from 'zod';
import {
  HintInputSchema, InterviewMessageSchema, LIMITS, TeachPipInputSchema, capstoneById, gradeTeachPip, interviewFinish, interviewTurn,
  newInterviewState, requestHint, zeroUsage,
} from '@stackopolis/ai';
import type { LlmClient, LlmUsage, RouteConfig, AiRoute, StructuredResult, UsageLogEntry } from '@stackopolis/ai';
import type { InterviewSessionRepository } from './sessions';
import { freeTierOnly, limitFor, nextResetAt, quotaMessage, utcDay } from './quota';
import type { EntitlementProvider, QuotaRepository, QuotaRoute } from './quota';

export interface AiDeps {
  authenticate(authorization: string | null): Promise<string | null>;
  now(): number;
  llm: LlmClient;
  quota: QuotaRepository;
  sessions: InterviewSessionRepository;
  /** Monetization hook. Defaults to the free tier for everyone. */
  entitlements?: EntitlementProvider;
  /** Per-route model/effort overrides, merged over packages/ai config. */
  routeOverrides?: Partial<Record<AiRoute, Partial<RouteConfig>>>;
  /** Usage log sink (tokens and cache hits, never player text). Defaults to console.log of a JSON line. */
  log?: (entry: UsageLogEntry & { quotaRoute: QuotaRoute }) => void;
  /** Tests inject a no-wait sleep. */
  sleep?: (ms: number) => Promise<void>;
}

export interface Reply {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

const MAX_BODY_CHARS = 64_000;

const bad = (status: number, error: string, message: string, extra: Record<string, unknown> = {}): Reply => ({ status, body: { error, message, ...extra } });

/** zod failure to 413 (a string was too long) or 400. */
function invalid(err: z.ZodError): Reply {
  const tooLong = err.issues.some((i) => i.code === 'too_big' && (i as { type?: string }).type === 'string');
  return tooLong
    ? bad(413, 'input_too_long', 'That text is too long. Shorten it and try again.', { issues: err.issues.map((i) => i.path.join('.')) })
    : bad(400, 'invalid_input', 'The request was not understood.', { issues: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
}

interface Charged {
  /** Outcome to send. */
  reply: Reply;
  usage: LlmUsage;
  /** Give the reserved call back (the model produced nothing the player can use). */
  refund: boolean;
}

/**
 * Reserve one call against the daily quota (atomic), run `work`, record tokens, and refund if asked.
 * Over quota: 429 with a plain-words message and no model call.
 */
async function charged(deps: AiDeps, userId: string, route: QuotaRoute, work: () => Promise<Charged>): Promise<Reply> {
  const now = deps.now();
  const day = utcDay(now);
  const ent = await (deps.entitlements ?? freeTierOnly).entitlementFor(userId, now);
  const limit = limitFor(ent, route);
  const slot = await deps.quota.consume(userId, route, day, limit);
  if (!slot.allowed) {
    const retry = Math.max(1, Math.ceil((Date.parse(nextResetAt(now)) - now) / 1000));
    return {
      status: 429,
      headers: { 'retry-after': String(retry) },
      body: { error: 'quota_exceeded', route, limit, used: slot.used, resetsAt: nextResetAt(now), message: quotaMessage(route, limit) },
    };
  }
  let out: Charged;
  try {
    out = await work();
  } catch (e) {
    await deps.quota.refund(userId, route, day).catch(() => {});
    throw e;
  }
  await deps.quota.recordTokens(userId, route, day, out.usage).catch(() => {});
  if (out.refund) await deps.quota.refund(userId, route, day).catch(() => {});
  const used = out.refund ? Math.max(0, slot.used - 1) : slot.used;
  return { ...out.reply, body: { ...(out.reply.body as object), quota: { route, limit, used } } };
}

const runDeps = (deps: AiDeps, route: QuotaRoute) => ({
  client: deps.llm,
  ...(deps.sleep ? { sleep: deps.sleep } : {}),
  log: (e: UsageLogEntry) => (deps.log ?? ((x) => console.log(JSON.stringify({ ai: x }))))({ ...e, quotaRoute: route }),
});

/** Refusals keep the quota unit (tokens were spent and it stops probing); other failures give it back. */
function outcome<T>(res: StructuredResult<T>, ok: (data: T) => unknown): Charged {
  if (res.ok) return { reply: { status: 200, body: { status: 'ok', ...(ok(res.data) as object) } }, usage: res.usage, refund: false };
  return {
    reply: { status: 200, body: { status: 'fallback', reason: res.reason, message: res.message } },
    usage: res.usage,
    refund: res.reason !== 'refusal',
  };
}

export async function handleTeachPip(a: { userId: string; body: unknown; deps: AiDeps }): Promise<Reply> {
  const parsed = TeachPipInputSchema.safeParse(a.body);
  if (!parsed.success) return invalid(parsed.error);
  return charged(a.deps, a.userId, 'teach_pip', async () =>
    outcome(await gradeTeachPip(runDeps(a.deps, 'teach_pip'), parsed.data, a.deps.routeOverrides?.teachPip), (result) => ({ result })),
  );
}

export async function handleHint(a: { userId: string; body: unknown; deps: AiDeps }): Promise<Reply> {
  const parsed = HintInputSchema.safeParse(a.body);
  if (!parsed.success) return invalid(parsed.error);
  return charged(a.deps, a.userId, 'hint', async () =>
    outcome(await requestHint(runDeps(a.deps, 'hint'), parsed.data, a.deps.routeOverrides?.hint), (r) => ({ hint: r.hint })),
  );
}

const sessionId = z.string().uuid();
const InterviewBodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start'), capstoneId: z.string().trim().min(1).max(64) }),
  z.object({ action: z.literal('turn'), sessionId, message: InterviewMessageSchema }),
  z.object({ action: z.literal('finish'), sessionId }),
]);

export async function handleInterview(a: { userId: string; body: unknown; deps: AiDeps }): Promise<Reply> {
  const { userId, deps } = a;
  const parsed = InterviewBodySchema.safeParse(a.body);
  if (!parsed.success) return invalid(parsed.error);
  const input = parsed.data;

  if (input.action === 'start') {
    if (!capstoneById(input.capstoneId)) return bad(400, 'unknown_capstone', 'That interview system does not exist.');
    // No model call: Wren's opening is fixed text, so starting costs only a quota unit.
    return charged(deps, userId, 'interview_start', async () => {
      const state = newInterviewState(input.capstoneId);
      const session = await deps.sessions.create(userId, state);
      return {
        usage: zeroUsage(),
        refund: false,
        reply: { status: 200, body: { status: 'ok', sessionId: session.id, door: state.door, reply: state.transcript[0]!.text, maxTurns: LIMITS.interviewMaxPlayerTurns } },
      };
    });
  }

  const session = await deps.sessions.get(userId, input.sessionId);
  if (!session) return bad(404, 'not_found', 'That interview was not found.');
  const state = session.state;

  if (input.action === 'finish') {
    // Idempotent: a finished interview returns its stored scorecard without another model call or quota unit.
    if (state.status === 'finished' && state.scorecard) return { status: 200, body: { status: 'ok', scorecard: state.scorecard, alreadyFinished: true } };
    if (state.playerTurns === 0) return bad(409, 'nothing_to_score', 'Answer at least one question before asking for the scorecard.');
    return charged(deps, userId, 'interview_finish', async () => {
      const res = await interviewFinish(runDeps(deps, 'interview_finish'), state, deps.routeOverrides?.interviewFinish);
      if (!res.ok) return outcome(res, () => ({}));
      const saved = await deps.sessions.save(session, { ...state, status: 'finished', scorecard: res.data });
      if (!saved) return { usage: res.usage, refund: false, reply: bad(409, 'conflict', 'This interview changed in another window. Reload it and try again.') };
      return outcome(res, (scorecard) => ({ scorecard }));
    });
  }

  if (state.status === 'finished') return bad(409, 'interview_finished', 'This interview is finished. Start a new one to try again.');
  if (state.readyToFinish) return bad(409, 'ready_to_finish', 'All seven doors are done. Ask for the scorecard.');
  if (state.playerTurns >= LIMITS.interviewMaxPlayerTurns) return bad(409, 'turn_limit', 'This interview has reached its turn limit. Ask for the scorecard.');

  return charged(deps, userId, 'interview_turn', async () => {
    const res = await interviewTurn(runDeps(deps, 'interview_turn'), state, input.message, deps.routeOverrides?.interviewTurn);
    if (!res.ok) return outcome(res, () => ({}));
    const saved = await deps.sessions.save(session, res.data.state);
    // A lost race still spent tokens, so no refund; the player just resends.
    if (!saved) return { usage: res.usage, refund: false, reply: bad(409, 'conflict', 'This interview changed in another window. Reload it and try again.') };
    const { turn, state: next } = res.data;
    return outcome(res, () => ({
      reply: turn.reply,
      door: next.door,
      doorComplete: turn.doorComplete,
      flags: turn.flags,
      readyToFinish: next.readyToFinish,
      turnsLeft: LIMITS.interviewMaxPlayerTurns - next.playerTurns,
    }));
  });
}

const json = (r: Reply): Response =>
  new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json', ...(r.headers ?? {}) } });

/**
 * Web-standard handler for the `ai` edge function:
 *   POST ai/teach-pip   POST ai/hint   POST ai/interview  { action: start | turn | finish }
 * Order of checks: method, auth, body size, validation, quota, then (and only then) the model.
 */
export function createAiRequestHandler(deps: AiDeps): (req: Request) => Promise<Response> {
  return async (req) => {
    const path = new URL(req.url).pathname.replace(/\/+$/, '');
    const route = /ai\/(teach-pip|hint|interview)$/.exec(path)?.[1];
    if (!route) return json(bad(404, 'not_found', 'not found'));
    if (req.method !== 'POST') return json(bad(405, 'method_not_allowed', `POST only for /ai/${route}`));
    const userId = await deps.authenticate(req.headers.get('authorization'));
    if (!userId) return json(bad(401, 'unauthorized', 'Please sign in to use this.'));
    const text = await req.text();
    if (text.length > MAX_BODY_CHARS) return json(bad(413, 'input_too_long', 'That request is too large.'));
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json(bad(400, 'invalid_json', 'invalid JSON'));
    }
    const args = { userId, body, deps };
    try {
      return json(await (route === 'teach-pip' ? handleTeachPip(args) : route === 'hint' ? handleHint(args) : handleInterview(args)));
    } catch (e) {
      console.error('ai route failed', e instanceof Error ? e.message : e);
      return json(bad(500, 'server_error', 'Something went wrong on our side. Try again, or use the model answer and checklist.'));
    }
  };
}
