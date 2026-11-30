import type { AiRoute, Effort } from './types';

/**
 * The one place that decides model, effort and limits per route (docs/05 decision 6).
 * Every route starts on Claude Opus 5.5. Do not downgrade a route without eval data.
 * On this model thinking is always on, so there is deliberately no `thinking` setting; depth is `effort`.
 */
export const DEFAULT_MODEL = 'claude-opus-5-5';

export interface RouteConfig {
  model: string;
  effort: Effort;
  maxTokens: number;
  /** Ask the API to retry on a fallback model if the first one declines (beta server-side-fallback-2026-07-01). */
  fallbacks: boolean;
  stream: boolean;
}

export const ROUTE_CONFIG: Record<AiRoute, RouteConfig> = {
  teachPip: { model: DEFAULT_MODEL, effort: 'high', maxTokens: 16000, fallbacks: true, stream: false },
  interviewTurn: { model: DEFAULT_MODEL, effort: 'medium', maxTokens: 16000, fallbacks: true, stream: true },
  interviewFinish: { model: DEFAULT_MODEL, effort: 'high', maxTokens: 16000, fallbacks: true, stream: true },
  hint: { model: DEFAULT_MODEL, effort: 'low', maxTokens: 16000, fallbacks: true, stream: false },
};

export type RouteConfigMap = Record<AiRoute, RouteConfig>;

export function resolveRouteConfig(route: AiRoute, overrides?: Partial<Record<AiRoute, Partial<RouteConfig>>>): RouteConfig {
  return { ...ROUTE_CONFIG[route], ...(overrides?.[route] ?? {}) };
}

/** Input caps shared by the API (zod) and the prompt builders. */
export const LIMITS = {
  explanationChars: 3000,
  questionChars: 400,
  conceptFieldChars: 1500,
  conceptTitleChars: 120,
  interviewMessageChars: 2500,
  interviewMaxPlayerTurns: 40,
  hintGraphNodes: 40,
  hintGraphEdges: 120,
  hintExplainLines: 20,
  hintLineChars: 300,
  hintGoals: 12,
  hintTextChars: 400,
} as const;
