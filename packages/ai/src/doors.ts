/** The Seven Doors (docs/02 section 9) and the per-door rubric (section 10.3, each scored 0 to 3). */
export const DOOR_IDS = ['clarify', 'estimate', 'contract', 'data', 'sketch', 'deep_dive', 'stress_test'] as const;
export type DoorId = (typeof DOOR_IDS)[number];

export interface Door {
  id: DoorId;
  number: number;
  name: string;
  minutes: string;
  does: string;
  /** What a score of 0, 1, 2 and 3 looks like. */
  rubric: readonly [string, string, string, string];
}

export const DOORS: readonly Door[] = [
  { id: 'clarify', number: 1, name: 'Clarify', minutes: '5',
    does: 'Functional requirements, non-functional requirements (scale, latency, availability, consistency), what is out of scope.',
    rubric: ['Jumped straight in', 'Some functional requirements', 'Functional and non-functional', 'Prioritized, scoped, quantified'] },
  { id: 'estimate', number: 2, name: 'Estimate', minutes: '3 to 5',
    does: 'Users, read and write QPS (average and peak), storage, bandwidth, cache size.',
    rubric: ['None', 'Rough, with errors', 'Right order of magnitude', 'Right, and used to drive decisions'] },
  { id: 'contract', number: 3, name: 'Contract', minutes: '3 to 5',
    does: 'API endpoints or events: inputs, outputs, idempotency.',
    rubric: ['None', 'Partial endpoints', 'Complete for core flows', 'Plus idempotency, pagination, errors'] },
  { id: 'data', number: 4, name: 'Data', minutes: '5',
    does: 'Data model, storage choice, access patterns, keys and indexes.',
    rubric: ['None', 'Tables listed', 'Model fits access patterns', 'Plus keys, indexes, partitioning reasoning'] },
  { id: 'sketch', number: 5, name: 'Sketch', minutes: '8 to 10',
    does: 'High-level architecture: the main boxes and arrows, request flows for the key use cases.',
    rubric: ['Missing core parts', 'Works for the happy path', 'Scales to the target', 'Clean, justified, no single point of failure'] },
  { id: 'deep_dive', number: 6, name: 'Deep Dive', minutes: '10 to 12',
    does: 'Two or three hardest components in depth (the interviewer often picks).',
    rubric: ['None', 'Surface-level', 'Correct mechanics', 'Mechanics plus alternatives plus trade-offs'] },
  { id: 'stress_test', number: 7, name: 'Stress Test', minutes: '5',
    does: 'Bottlenecks, failure modes, scaling the next 10x, monitoring, trade-offs made, what you would do differently.',
    rubric: ['None', 'Names one risk', 'Failure modes plus mitigations', 'Plus monitoring, evolution, honest trade-offs'] },
];

export const doorById = (id: DoorId): Door => DOORS.find((d) => d.id === id)!;
export const nextDoor = (id: DoorId): DoorId | null => DOOR_IDS[DOOR_IDS.indexOf(id) + 1] ?? null;
