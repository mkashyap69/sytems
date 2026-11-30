import Anthropic from '@anthropic-ai/sdk';
import { LlmError } from './types';
import type { LlmBlock, LlmClient, LlmMessage, LlmRequest, LlmResponse, LlmStopReason } from './types';

/**
 * LlmClient backed by the Anthropic SDK. Server-side only (edge function, eval script): the key is read from
 * ANTHROPIC_API_KEY by `new Anthropic()` and is never hardcoded or sent to the app.
 *
 * Notes on the request shape for Claude Opus 5.5:
 * - thinking is always on, so `thinking` is omitted; depth is output_config.effort.
 * - no temperature/top_p/top_k, no assistant prefill, no forced tool_choice. JSON comes from
 *   output_config.format (structured outputs).
 * - refusals: stop_reason is checked by the caller; with `fallbacks` the beta endpoint re-runs on a fallback model.
 * - retries are done by runStructured (testable), so the SDK's own retries are off to avoid doubling them.
 */
export const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

const cache = { type: 'ephemeral' } as const;
const toBlocks = (blocks: LlmBlock[]) =>
  blocks.map((b) => ({ type: 'text' as const, text: b.text, ...(b.cache ? { cache_control: cache } : {}) }));
const toMessage = (m: LlmMessage) => ({
  role: m.role,
  content: typeof m.content === 'string' ? m.content : toBlocks(m.content),
});

export function toSdkParams(req: LlmRequest) {
  return {
    model: req.model,
    max_tokens: req.maxTokens,
    system: toBlocks(req.system),
    messages: req.messages.map(toMessage),
    output_config: { effort: req.effort, format: { type: 'json_schema' as const, schema: req.jsonSchema } },
    ...(req.fallbacks ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {}),
  };
}

const retryAfter = (e: { headers?: Headers | null }): number | undefined => {
  const v = e.headers?.get?.('retry-after');
  const s = v ? Number(v) : NaN;
  return Number.isFinite(s) && s >= 0 && s <= 60 ? s * 1000 : undefined;
};

/** Typed SDK errors, most specific first. 429 and 5xx and connection errors are retryable. */
export function mapSdkError(e: unknown): LlmError {
  if (e instanceof Anthropic.RateLimitError) return new LlmError(e.message, 'rate_limit', 429, retryAfter(e));
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new LlmError(e.message, 'auth', e.status);
  if (e instanceof Anthropic.BadRequestError) return new LlmError(e.message, 'bad_request', 400);
  if (e instanceof Anthropic.APIConnectionError) return new LlmError(e.message, 'connection');
  if (e instanceof Anthropic.InternalServerError) {
    return new LlmError(e.message, e.status === 529 ? 'overloaded' : 'server', e.status, retryAfter(e));
  }
  if (e instanceof Anthropic.APIError) return new LlmError(e.message, 'unknown', e.status);
  return new LlmError(e instanceof Error ? e.message : 'unknown error', 'unknown');
}

type Msg = {
  stop_reason: string | null;
  content: { type: string; text?: string }[];
  usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };
};

const stopReason = (s: string | null): LlmStopReason => (s === 'end_turn' || s === 'max_tokens' || s === 'refusal' ? s : 'other');

export function fromSdkMessage(m: Msg): LlmResponse {
  return {
    stopReason: stopReason(m.stop_reason),
    // Thinking blocks are skipped; only text blocks carry the JSON document.
    text: m.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join(''),
    usage: {
      inputTokens: m.usage.input_tokens,
      outputTokens: m.usage.output_tokens,
      cacheReadTokens: m.usage.cache_read_input_tokens ?? 0,
      cacheCreationTokens: m.usage.cache_creation_input_tokens ?? 0,
    },
  };
}

export class AnthropicLlmClient implements LlmClient {
  private readonly sdk: Anthropic;
  constructor(sdk?: Anthropic) {
    // Reads ANTHROPIC_API_KEY from the environment. maxRetries 0: runStructured owns retries.
    this.sdk = sdk ?? new Anthropic({ maxRetries: 0 });
  }

  async complete(req: LlmRequest): Promise<LlmResponse> {
    const params = toSdkParams(req);
    try {
      let message: Msg;
      if (req.fallbacks) {
        // Server-side fallback is a beta feature, so these go through client.beta.messages.
        message = (req.stream
          ? await this.sdk.beta.messages.stream(params as never).finalMessage()
          : await this.sdk.beta.messages.create(params as never)) as unknown as Msg;
      } else {
        message = (req.stream
          ? await this.sdk.messages.stream(params as never).finalMessage()
          : await this.sdk.messages.create(params as never)) as unknown as Msg;
      }
      return fromSdkMessage(message);
    } catch (e) {
      throw mapSdkError(e);
    }
  }
}
