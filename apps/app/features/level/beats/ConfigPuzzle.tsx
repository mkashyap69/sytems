// Config Puzzle: set labelled controls (plain words, real term underneath), run the town, see each goal pass or fail.
import type { ConfigPuzzleBeat } from '@stackopolis/content-schema';
import { useMemo, useState } from 'react';
import { ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { layoutGraph } from '../../city/layout';
import { LazyMapView as MapView } from '../../city/LazyMapView';
import { IDLE_FRAME } from '../../city/playback';
import { useEngine } from '../../engine/load';
import { Btn, Card, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';
import { describeGoal } from '../goals';
import { changedControls, configuredGraph, initSelection, referencePicks, runConfig, select, valueLabel, type ConfigRun } from './configPuzzle';
import { t } from '../../i18n';

interface Props {
  beat: ConfigPuzzleBeat;
  onAdvance: () => void;
  onAnswer?: (correct: boolean) => void;
}

export function ConfigPuzzle({ beat, onAdvance, onAnswer }: Props) {
  const engine = useEngine();
  const [sel, setSel] = useState(() => initSelection(beat));
  const [run, setRun] = useState<ConfigRun | null>(null);
  const [fails, setFails] = useState(0);
  const [hints, setHints] = useState(0);
  const [width, setWidth] = useState(340);
  const layout = useMemo(() => layoutGraph(configuredGraph(beat, sel)), [beat, sel]);
  const passed = run?.evaluation.passed === true;

  const go = () => {
    if (!engine) return;
    const r = runConfig(engine, beat, sel);
    setRun(r);
    if (!r.evaluation.passed) setFails((n) => n + 1);
    onAnswer?.(r.evaluation.passed);
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Txt style={{ fontSize: 20, fontWeight: '700', lineHeight: 28 }}>{beat.prompt}</Txt>
        <View onLayout={(e: LayoutChangeEvent) => setWidth(Math.max(240, Math.min(560, e.nativeEvent.layout.width)))} style={{ alignItems: 'center' }} testID="cfg-diagram">
          <MapView layout={layout} frame={IDLE_FRAME} width={width} />
        </View>
        {beat.controls.map((c) => (
          <Card key={c.id} testID={`cfg-control-${c.id}`}>
            <Txt style={{ fontWeight: '800', fontSize: 17 }}>{c.plainLabel}</Txt>
            <Txt style={{ color: C.sub, fontSize: 13 }}>{t('level.configPuzzle.realTerm', { label: c.label })}</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {c.values.map((v, i) => {
                const on = (sel[c.id] ?? c.start) === v.value;
                return (
                  <Btn
                    key={i}
                    testID={`cfg-${c.id}-${i}`}
                    small
                    tone={on ? 'primary' : 'sand'}
                    selected={on}
                    disabled={run !== null}
                    label={v.label}
                    onPress={() => setSel((s) => select(beat, s, c.id, v.value))}
                  />
                );
              })}
            </View>
          </Card>
        ))}
        <Txt testID="cfg-changed" style={{ color: C.sub, fontSize: 13 }}>{t('level.configPuzzle.ofControlsChangedFromWhere', { length: changedControls(beat, sel).length, length2: beat.controls.length })}</Txt>

        {run && (
          <Card testID="cfg-result" style={{ borderBottomColor: passed ? C.good : C.bad }}>
            <Txt style={{ fontWeight: '800', fontSize: 18, color: passed ? C.goodDark : C.badDark }}>{passed ? t('level.configPuzzle.everyGoalMet') : t('level.configPuzzle.notThereYet')}</Txt>
            {run.evaluation.results.map((r, i) => {
              const line = describeGoal(r);
              return (
                <Txt key={i} testID={`cfg-goal-${i}`} style={{ lineHeight: 22 }}>{t('level.configPuzzle.result', { v1: line.passed ? 'Met' : 'Missed', label: line.label, actual: line.actual })}</Txt>
              );
            })}
            <Txt style={{ color: C.sub, fontSize: 13 }}>{t('level.configPuzzle.yourSettings', { v1: beat.controls.map((c) => `${c.plainLabel.toLowerCase()}: ${valueLabel(c, sel[c.id] ?? c.start)}`).join('; ') })}</Txt>
          </Card>
        )}

        {!run && hints > 0 && beat.hints.slice(0, hints).map((h, i) => (
          <Card key={i} style={{ backgroundColor: '#FFF1C2' }}>
            <Txt testID={`cfg-hint-${i}`}>{t('level.configPuzzle.hint', { h })}</Txt>
          </Card>
        ))}
        {!run && fails >= 2 && <Txt style={{ color: C.sub }}>{t('level.configPuzzle.stuckYouCanFillIn')}</Txt>}
      </ScrollView>
      <View style={{ padding: 16, alignItems: 'center', gap: 8 }}>
        {!run && <Btn testID="cfg-run" label={engine ? t('level.configPuzzle.runTheTown') : t('level.configPuzzle.gettingTheSimulatorReady')} disabled={!engine} onPress={go} />}
        {!run && hints < beat.hints.length && <Btn testID="cfg-hint" small tone="sand" label={t('level.configPuzzle.showAHint')} onPress={() => setHints((h) => h + 1)} />}
        {!run && fails >= 2 && <Btn testID="cfg-reference" small tone="dark" label={t('level.configPuzzle.fillInTheReferenceSettings')} onPress={() => setSel(referencePicks(beat))} />}
        {run && !passed && <Btn testID="cfg-retry" label={t('level.configPuzzle.tryAgain')} onPress={() => setRun(null)} />}
        {run && passed && <Btn testID="advance" tone="good" label={t('level.configPuzzle.continue')} onPress={onAdvance} />}
        {run && passed && <Btn testID="cfg-adjust" small tone="sand" label={t('level.configPuzzle.adjustAndRunAgain')} onPress={() => setRun(null)} />}
      </View>
    </View>
  );
}
