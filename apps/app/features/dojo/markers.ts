// The marker concept ids that say where an InterviewScored event came from (see readiness.ts). No imports on purpose: the level
// screen uses this too, and it must stay tiny.
export type MarkerKind = 'drill' | 'gym' | 'ai' | 'boss';
export const markerOf = (kind: MarkerKind, ref: string): string => `${kind}:${ref}`;
