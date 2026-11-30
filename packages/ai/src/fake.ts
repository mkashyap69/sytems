import { LlmError } from './types';
import type { LlmClient, LlmRequest, LlmResponse, LlmUsage } from './types';

export const fakeUsage = (over: Partial<LlmUsage> = {}): LlmUsage => ({
  inputTokens: 100, outputTokens: 50, cacheReadTokens: 0, cacheCreationTokens: 0, ...over,
});

export type FakeStep = LlmResponse | LlmError | ((req: LlmRequest) => LlmResponse | LlmError);

/** A scripted LlmClient for tests and the dry-run. Never touches the network. Records every request. */
export class FakeLlmClient implements LlmClient {
  readonly requests: LlmRequest[] = [];
  private steps: FakeStep[];
  constructor(steps: FakeStep[] = [], private readonly fallback?: (req: LlmRequest) => LlmResponse) {
    this.steps = [...steps];
  }
  push(...steps: FakeStep[]): void {
    this.steps.push(...steps);
  }
  async complete(request: LlmRequest): Promise<LlmResponse> {
    this.requests.push(request);
    const step = this.steps.shift();
    const out = typeof step === 'function' ? step(request) : step;
    if (out instanceof LlmError) throw out;
    if (out) return out;
    if (this.fallback) return this.fallback(request);
    throw new Error('FakeLlmClient: no scripted response left');
  }
}

/** Convenience: a normal end_turn response carrying a JSON document. */
export const jsonResponse = (value: unknown, usage: Partial<LlmUsage> = {}): LlmResponse => ({
  stopReason: 'end_turn',
  text: JSON.stringify(value),
  usage: fakeUsage(usage),
});
export const refusalResponse = (): LlmResponse => ({ stopReason: 'refusal', text: '', usage: fakeUsage({ outputTokens: 0 }) });
