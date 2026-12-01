// Pure: Estimation Sprint. Each quantity gets one guess; grading is order of magnitude (full credit inside the accepted range).
import type { EstimationSprintBeat } from '@stackopolis/content-schema';
import { scoreSprint, type EstimateScore } from '@stackopolis/dojo/estimation';
import { scaleFor, type Scale } from '../../estimate/logScale';

export type Guesses = Readonly<Record<string, number | undefined>>;

export const scaleOf = (q: EstimationSprintBeat['quantities'][number]): Scale => scaleFor(q);

/** Check is on once every quantity has a guess. */
export const canCheck = (beat: Pick<EstimationSprintBeat, 'quantities'>, guesses: Guesses): boolean =>
  beat.quantities.every((q) => typeof guesses[q.id] === 'number' && (guesses[q.id] as number) > 0);

export interface SprintGrade {
  credit: number;
  perQuantity: Record<string, EstimateScore>;
  /** One scored answer per quantity, in order: right when it earns full credit. */
  answers: boolean[];
  fullCredit: number;
}

export function gradeSprint(beat: Pick<EstimationSprintBeat, 'quantities'>, guesses: Guesses): SprintGrade {
  const defined = Object.fromEntries(Object.entries(guesses).filter((e): e is [string, number] => typeof e[1] === 'number'));
  const r = scoreSprint(beat.quantities, defined);
  const answers = beat.quantities.map((q) => (r.perQuantity[q.id]?.credit ?? 0) >= 1);
  return { credit: r.credit, perQuantity: r.perQuantity, answers, fullCredit: answers.filter(Boolean).length };
}
