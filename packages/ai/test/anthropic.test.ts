import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { AnthropicLlmClient, FALLBACK_BETA, fromSdkMessage, mapSdkError, toSdkParams } from '../src/anthropic';
import { buildInterviewTurnRequest, buildTeachPipRequest, newInterviewState, LlmError } from '../src';
import { teachInput } from './fixtures';

// No test here builds a real network client call: the SDK object is a stub and the real class is only used for its error types.
const h = (retryAfter?: string) => new Headers(retryAfter ? { 'retry-after': retryAfter } : {});

describe('toSdkParams', () => {
  it('sends effort, structured output format, cache markers and the fallback beta, and nothing forbidden', () => {
    const p = toSdkParams(buildTeachPipRequest(teachInput)) as Record<string, any>;
    expect(p.model).toBe('claude-opus-5-5');
    expect(p.output_config.effort).toBe('high');
    expect(p.output_config.format.type).toBe('json_schema');
    expect(p.betas).toEqual([FALLBACK_BETA]);
    expect(p.fallbacks).toBe('default');
    for (const k of ['temperature', 'top_p', 'top_k', 'thinking', 'tool_choice']) expect(p).not.toHaveProperty(k);
    expect(p.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(p.messages[0].content[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(p.messages[0].content[1]).not.toHaveProperty('cache_control');
    expect(p.messages.at(-1).role).toBe('user');
  });
  it('omits the beta fields when fallbacks are turned off', () => {
    const p = toSdkParams({ ...buildTeachPipRequest(teachInput), fallbacks: false });
    expect(p).not.toHaveProperty('betas');
    expect(p).not.toHaveProperty('fallbacks');
  });
});

describe('mapSdkError', () => {
  it('maps typed SDK errors, most specific first', () => {
    const rl = mapSdkError(new Anthropic.RateLimitError(429, { type: 'error' }, 'slow', h('3')));
    expect(rl).toMatchObject({ kind: 'rate_limit', retryable: true, retryAfterMs: 3000 });
    expect(mapSdkError(new Anthropic.InternalServerError(529, undefined, 'overloaded', h())).kind).toBe('overloaded');
    expect(mapSdkError(new Anthropic.InternalServerError(500, undefined, 'boom', h())).retryable).toBe(true);
    expect(mapSdkError(new Anthropic.APIConnectionError({ message: 'down' })).kind).toBe('connection');
    expect(mapSdkError(new Anthropic.AuthenticationError(401, undefined, 'no', h())).retryable).toBe(false);
    expect(mapSdkError(new Anthropic.BadRequestError(400, undefined, 'bad', h())).retryable).toBe(false);
    expect(mapSdkError(new Error('x'))).toBeInstanceOf(LlmError);
  });
});

describe('fromSdkMessage', () => {
  it('keeps text blocks only and reads cache usage', () => {
    const r = fromSdkMessage({
      stop_reason: 'end_turn',
      content: [{ type: 'thinking' }, { type: 'text', text: '{"a"' }, { type: 'text', text: ':1}' }],
      usage: { input_tokens: 5, output_tokens: 7, cache_read_input_tokens: 4, cache_creation_input_tokens: null },
    });
    expect(r).toEqual({ stopReason: 'end_turn', text: '{"a":1}', usage: { inputTokens: 5, outputTokens: 7, cacheReadTokens: 4, cacheCreationTokens: 0 } });
    expect(fromSdkMessage({ stop_reason: 'tool_use', content: [], usage: { input_tokens: 0, output_tokens: 0 } }).stopReason).toBe('other');
  });
});

describe('AnthropicLlmClient routing (stub SDK)', () => {
  const msg = { stop_reason: 'end_turn', content: [{ type: 'text', text: '{}' }], usage: { input_tokens: 1, output_tokens: 1 } };
  const calls: string[] = [];
  const sdk = {
    beta: { messages: { create: async () => (calls.push('beta.create'), msg), stream: () => ({ finalMessage: async () => (calls.push('beta.stream'), msg) }) } },
    messages: { create: async () => (calls.push('create'), msg), stream: () => ({ finalMessage: async () => (calls.push('stream'), msg) }) },
  };
  it('uses the beta endpoint with fallbacks, streaming for the interviewer, and plain endpoints otherwise', async () => {
    const c = new AnthropicLlmClient(sdk as never);
    await c.complete(buildTeachPipRequest(teachInput));
    await c.complete(buildInterviewTurnRequest(newInterviewState('chat'), 'hi'));
    await c.complete({ ...buildTeachPipRequest(teachInput), fallbacks: false });
    await c.complete({ ...buildInterviewTurnRequest(newInterviewState('chat'), 'hi'), fallbacks: false });
    expect(calls).toEqual(['beta.create', 'beta.stream', 'create', 'stream']);
  });
  it('wraps SDK failures as LlmError', async () => {
    const bad = { beta: { messages: { create: async () => { throw new Anthropic.RateLimitError(429, undefined, 'slow', h()); } } } };
    await expect(new AnthropicLlmClient(bad as never).complete(buildTeachPipRequest(teachInput))).rejects.toMatchObject({ kind: 'rate_limit' });
  });
});
