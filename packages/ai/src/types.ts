/**
 * The port between Stackopolis and a language model. Pure types: nothing here knows about the Anthropic SDK.
 * The SDK adapter lives in ./anthropic.ts (separate entry point, so tests and the app bundle never load it).
 */

export type AiRoute = 'teachPip' | 'interviewTurn' | 'interviewFinish' | 'hint';
export type Effort = 'low' | 'medium' | 'high';

/** One piece of text. `cache: true` marks the end of a stable prefix (becomes cache_control: ephemeral). */
export interface LlmBlock {
  text: string;
  cache?: boolean;
}

export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string | LlmBlock[];
}

export interface LlmRequest {
  route: AiRoute;
  model: string;
  effort: Effort;
  maxTokens: number;
  /** Server-side refusal fallbacks (beta). */
  fallbacks: boolean;
  /** Stream and wait for the final message (used for the interviewer). */
  stream: boolean;
  /** Instructions only. Never contains player text. */
  system: LlmBlock[];
  messages: LlmMessage[];
  /** JSON Schema for structured output. */
  jsonSchema: Record<string, unknown>;
}

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}

export type LlmStopReason = 'end_turn' | 'max_tokens' | 'refusal' | 'other';

export interface LlmResponse {
  stopReason: LlmStopReason;
  /** Concatenated text content (the JSON document for structured routes). */
  text: string;
  usage: LlmUsage;
}

export interface LlmClient {
  complete(request: LlmRequest): Promise<LlmResponse>;
}

export type LlmErrorKind = 'rate_limit' | 'overloaded' | 'server' | 'connection' | 'auth' | 'bad_request' | 'unknown';

/** Normalised failure from any LlmClient. 429 and 5xx and connection errors are retryable. */
export class LlmError extends Error {
  constructor(
    message: string,
    readonly kind: LlmErrorKind,
    readonly status?: number,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'LlmError';
  }
  get retryable(): boolean {
    return this.kind === 'rate_limit' || this.kind === 'overloaded' || this.kind === 'server' || this.kind === 'connection';
  }
}

export const zeroUsage = (): LlmUsage => ({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 });
export const addUsage = (a: LlmUsage, b: LlmUsage): LlmUsage => ({
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
  cacheCreationTokens: a.cacheCreationTokens + b.cacheCreationTokens,
});
