import type { ZodType } from 'zod';
import { LlmError, addUsage, zeroUsage } from './types';
import type { AiRoute, LlmClient, LlmRequest, LlmUsage } from './types';

export type FailureReason = 'refusal' | 'truncated' | 'invalid_output' | 'rate_limited' | 'unavailable';

export type StructuredResult<T> =
  | { ok: true; data: T; usage: LlmUsage }
  | { ok: false; reason: FailureReason; message: string; usage: LlmUsage };

export interface RunDeps {
  client: LlmClient;
  /** Injected so tests do not wait. */
  sleep?: (ms: number) => Promise<void>;
  /** Total attempts for retryable errors (429, 5xx, connection). */
  maxAttempts?: number;
  baseDelayMs?: number;
  /** Receives one line per call: tokens and cache hits. No player text. */
  log?: (entry: UsageLogEntry) => void;
}

export interface UsageLogEntry {
  route: AiRoute;
  outcome: 'ok' | FailureReason;
  usage: LlmUsage;
  attempts: number;
}

/** Plain-words messages the app can show. Every one points to the no-AI path. */
export const FAILURE_MESSAGES: Record<FailureReason, string> = {
  refusal: "Pip can't help with that one. Compare your answer with the model answer using the checklist instead.",
  truncated: 'Pip ran out of room for that answer. Try again, or use the model answer and checklist.',
  invalid_output: "Pip couldn't put the answer together this time. Try again, or use the model answer and checklist.",
  rate_limited: 'Pip is busy right now. Try again in a minute, or use the model answer and checklist.',
  unavailable: 'Pip is resting. Try again later, or use the model answer and checklist.',
};

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * One structured call: retries 429/5xx/connection errors with backoff, checks stop_reason before reading content,
 * parses the JSON and validates it with Zod. Never throws for model-side problems; returns a typed failure.
 */
export async function runStructured<T>(deps: RunDeps, request: LlmRequest, schema: ZodType<T>): Promise<StructuredResult<T>> {
  const maxAttempts = deps.maxAttempts ?? 3;
  const sleep = deps.sleep ?? defaultSleep;
  const base = deps.baseDelayMs ?? 1000;
  let usage = zeroUsage();
  const finish = (r: StructuredResult<T>, attempts: number): StructuredResult<T> => {
    deps.log?.({ route: request.route, outcome: r.ok ? 'ok' : r.reason, usage: r.usage, attempts });
    return r;
  };
  const fail = (reason: FailureReason, attempts: number): StructuredResult<T> =>
    finish({ ok: false, reason, message: FAILURE_MESSAGES[reason], usage }, attempts);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let res;
    try {
      res = await deps.client.complete(request);
    } catch (e) {
      if (!(e instanceof LlmError)) throw e;
      if (e.retryable && attempt < maxAttempts) {
        await sleep(e.retryAfterMs ?? base * 2 ** (attempt - 1));
        continue;
      }
      return fail(e.kind === 'rate_limit' ? 'rate_limited' : 'unavailable', attempt);
    }
    usage = addUsage(usage, res.usage);
    // Always look at stop_reason before reading content.
    if (res.stopReason === 'refusal') return fail('refusal', attempt);
    if (res.stopReason === 'max_tokens') return fail('truncated', attempt);
    let parsed: unknown;
    try {
      parsed = JSON.parse(res.text);
    } catch {
      return fail('invalid_output', attempt);
    }
    const checked = schema.safeParse(parsed);
    if (!checked.success) return fail('invalid_output', attempt);
    return finish({ ok: true, data: checked.data, usage }, attempt);
  }
  return fail('unavailable', maxAttempts);
}
