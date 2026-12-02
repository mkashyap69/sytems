// The Build beat of a level: the shared build canvas, scored against the level's goals (content specs) with a fixed seed.
import type { BuildBeat } from '@stackopolis/content-schema';
import type { Goal } from '@stackopolis/sim-engine';
import { useCallback } from 'react';
import { LazyBuildCanvas as BuildCanvas } from '../../canvas/LazyBuildCanvas';
import { missingForGoals } from '../../canvas/missing';
import { SaveDesign } from '../../community/lazy';
import { Btn } from '../../ui/kit';
import { getLevelTitle } from '../content';
import type { Stars } from '../reducer';
import { t } from '../../i18n';

interface Props {
  beat: BuildBeat;
  levelId?: string;
  onResult: (passed: boolean, stars: Stars, hard: boolean) => void;
  onAdvance: () => void;
}

const SEED = 7;

export function Build({ beat, levelId, onResult, onAdvance }: Props) {
  const missing = useCallback(
    (engine: Parameters<typeof missingForGoals>[0], spec: Parameters<typeof missingForGoals>[1]) =>
      missingForGoals(engine, spec, beat.goals as Record<string, unknown>[], beat.scenario),
    [beat.goals, beat.scenario],
  );
  const execute = useCallback(
    (engine: Parameters<typeof missingForGoals>[0], spec: Parameters<typeof missingForGoals>[1]) => {
      const { buildGraph, buildScenario, evaluate, explain, simulate, toSimGoal } = engine;
      const graph = buildGraph(spec);
      const goals = beat.goals.map((g) => toSimGoal(g as Record<string, unknown>)).filter((g): g is Goal => g !== undefined);
      const result = simulate(graph, buildScenario(beat.scenario), { seed: SEED });
      const evaluation = evaluate(graph, result, goals);
      return { graph, result, evaluation, lines: explain(graph, result, { reliability: goals.some((g) => g.type === 'noSinglePointOfFailure') }) };
    },
    [beat.goals, beat.scenario],
  );
  return (
    <BuildCanvas
      starter={beat.starter}
      palette={beat.palette}
      prompt={beat.prompt}
      hints={beat.hints}
      execute={execute}
      missing={missing}
      onResult={(r) => onResult(r.evaluation.passed, r.evaluation.stars, r.hard)}
      renderResultActions={(run, tryAgain) => (
        <>
          {run.evaluation.passed ? (
            <Btn testID="continue" tone="good" label={t('level.build.continue')} onPress={onAdvance} />
          ) : (
            <Btn testID="try-again" label={t('level.build.tryAgain')} onPress={tryAgain} />
          )}
          {run.evaluation.passed && <Btn small tone="sand" testID="run-again" label={t('level.build.adjustAndRunAgain')} onPress={tryAgain} />}
          {run.evaluation.passed && levelId && <SaveDesign run={run} levelId={levelId} defaultTitle={`${getLevelTitle(levelId) ?? 'Level'} (my design)`.slice(0, 80)} openLabel={t('level.build.saveThisDesign')} testIDPrefix="level-save" />}
        </>
      )}
    />
  );
}
