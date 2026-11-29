import type { BuildBeat } from '@stackopolis/content-schema';
import {
  buildGraph, buildScenario, evaluate, explain, simulate, toSimGoal,
  type Evaluation, type Goal, type GraphSpec, type NodeKind, type SimResult,
} from '@stackopolis/sim-engine';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import type { PipMood } from '../../characters/pipFaces';
import { LazyCityScene as CityScene } from '../../city/LazyCityScene';
import { findSlot, layoutGraph, placeInSlot, removeNode } from '../../city/layout';
import { LazyMapView as MapView } from '../../city/LazyMapView';
import { answerMapBanner, useMapBanner } from '../../city/graphics';
import { isPinchOut, touchDistance } from '../../city/pinch';
import { IDLE_FRAME } from '../../city/playback';
import { usePlayback } from '../../city/usePlayback';
import { Btn, Card, Chip, StarRow, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';
import { describeGoal } from '../goals';
import { KIND_INFO, newNodeSpec } from '../kinds';
import type { Stars } from '../reducer';

interface Run {
  result: SimResult;
  evaluation: Evaluation;
  lines: string[];
}

type Phase = 'build' | 'running' | 'result';

interface Props {
  beat: BuildBeat;
  onResult: (passed: boolean, stars: Stars) => void;
  onAdvance: () => void;
}

const SEED = 7;

export function Build({ beat, onResult, onAdvance }: Props) {
  const [spec, setSpec] = useState<GraphSpec>(beat.starter);
  const [view, setView] = useState<'city' | 'map'>('city');
  const [selected, setSelected] = useState<NodeKind | null>(null);
  const [phase, setPhase] = useState<Phase>('build');
  const [run, setRun] = useState<Run | null>(null);
  const [hint, setHint] = useState(-1);
  const [note, setNote] = useState('');
  const [box, setBox] = useState({ w: 360, h: 300 });
  const pinchStart = useRef<number | null>(null);
  const showBanner = useMapBanner() && view === 'city';

  const runRef = useRef<Run | null>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const finish = useCallback(() => {
    setPhase('result');
    const r = runRef.current;
    if (r) onResultRef.current(r.evaluation.passed, r.evaluation.stars);
  }, []);
  const { frameRef, frame, skip } = usePlayback(run?.result ?? null, finish);

  const layout = useMemo(() => layoutGraph(spec), [spec]);
  const slot = useMemo(() => (beat.palette.includes('cache') ? findSlot(spec, 'cache') : null), [spec, beat.palette]);
  const hasCache = spec.nodes.some((n) => n.kind === 'cache');
  const editable = phase === 'build';

  const place = () => {
    if (!editable || !slot) return;
    if (selected !== 'cache') {
      setNote(`Pick the ${KIND_INFO.cache.plain} from the palette first, then tap the empty lot.`);
      return;
    }
    setSpec((s) => placeInSlot(s, slot, newNodeSpec('cache', 'shelf')));
    setSelected(null);
    setNote(`${KIND_INFO.cache.plain} placed between the Kitchen and the Storeroom.`);
  };

  const undo = () => {
    setSpec((s) => removeNode(s, 'shelf'));
    setNote('Ready shelf removed.');
  };

  const runIt = () => {
    const graph = buildGraph(spec);
    const goals = beat.goals.map((g) => toSimGoal(g as Record<string, unknown>)).filter((g): g is Goal => g !== undefined);
    const result = simulate(graph, buildScenario(beat.scenario), { seed: SEED });
    const evaluation = evaluate(graph, result, goals);
    const next: Run = { result, evaluation, lines: explain(graph, result, { reliability: goals.some((g) => g.type === 'noSinglePointOfFailure') }) };
    runRef.current = next;
    setRun(next);
    setPhase('running');
    setNote('');
  };

  const tryAgain = () => {
    runRef.current = null;
    setRun(null);
    setPhase('build');
    setNote('');
  };

  const mood: PipMood = phase === 'running' ? 'running' : phase === 'result' && run ? (run.evaluation.passed ? 'pass' : 'fail') : 'idle';
  const f = run ? frame : IDLE_FRAME;
  const showChips = phase !== 'build';
  const sceneW = Math.max(200, Math.min(box.w, (box.h - 20) * (100 / 70)));

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6, gap: 6 }}>
        <Txt style={{ fontSize: 15, lineHeight: 21 }} testID="build-prompt">{beat.prompt}</Txt>
        {hint >= 0 && beat.hints[hint] !== undefined && <Txt style={{ fontSize: 14, color: C.sub }} testID="hint">{`Hint: ${beat.hints[hint]}`}</Txt>}
      </View>

      <View
        style={{ flex: 1, backgroundColor: view === 'city' ? '#DDEBF2' : C.bg, overflow: 'hidden' }}
        onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        onTouchStart={(e) => {
          if (Platform.OS !== 'web') return; // native: CityScene owns the touch camera and the pinch to Map
          pinchStart.current = touchDistance(e.nativeEvent.touches);
        }}
        onTouchMove={(e) => {
          if (Platform.OS !== 'web') return;
          // Web touch: spread fingers on the City to open the Map. OrbitControls handles the camera.
          if (view === 'city' && isPinchOut(pinchStart.current, touchDistance(e.nativeEvent.touches))) {
            pinchStart.current = null;
            setView('map');
          }
        }}
        onTouchEnd={() => {
          pinchStart.current = null;
        }}
      >
        {view === 'city' ? (
          <CityScene layout={layout} frameRef={frameRef} slot={slot} slotActive={selected === 'cache'} onPlace={place} onOpenMap={() => setView('map')} mood={mood} />
        ) : (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <MapView layout={layout} frame={f} slot={slot} slotActive={selected === 'cache'} onPlace={place} width={sceneW} />
          </View>
        )}

        <View style={{ position: 'absolute', top: 10, left: 0, right: 0, alignItems: 'center' }} pointerEvents="box-none">
          <View style={{ flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 14, padding: 4, gap: 4 }} accessibilityRole="tablist">
            {(['city', 'map'] as const).map((v) => (
              <Btn key={v} testID={`view-${v}`} small label={v === 'city' ? 'City' : 'Map'} tone={view === v ? 'dark' : 'sand'} selected={view === v} onPress={() => setView(v)} />
            ))}
          </View>
        </View>

        {showBanner && (
          <View testID="map-banner" style={{ position: 'absolute', bottom: 10, left: 10, right: 10, backgroundColor: C.card, borderRadius: 14, padding: 10, gap: 8, borderWidth: 1, borderColor: C.line }}>
            <Txt style={{ fontSize: 14, fontWeight: '700' }}>This phone works best in Map view</Txt>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn testID="banner-switch" small tone="primary" label="Switch" onPress={() => { answerMapBanner(); setView('map'); }} />
              <Btn testID="banner-keep" small tone="sand" label="Keep City" onPress={answerMapBanner} />
            </View>
          </View>
        )}

        <View style={{ position: 'absolute', top: 58, left: 10, gap: 6 }} pointerEvents="none">
          {showChips && (
            <>
              <Chip testID="chip-p99" label="Slowest 1 in 100 (p99)" value={`${Math.round(f.p99)} ms`} tone={f.p99 > 200 ? 'bad' : undefined} />
              <Chip testID="chip-errors" label="Failed orders" value={`${(f.errorRate * 100).toFixed(1)}%`} tone={f.errorRate > 0.01 ? 'bad' : undefined} />
              <Chip testID="chip-pips" label="Pips on the road" value={String(f.pipCount)} />
            </>
          )}
        </View>

        <View style={{ position: 'absolute', top: 58, right: 10, gap: 4, alignItems: 'flex-end' }} pointerEvents="none">
          <Legend color="#E8473B" label="Reads (red)" />
          <Legend color="#2563EB" label="Writes (blue)" />
        </View>
      </View>

      {phase === 'build' && (
        <View style={{ padding: 12, gap: 8, backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line }}>
          <Txt style={{ fontSize: 12, fontWeight: '700', color: C.sub }}>PALETTE</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {beat.palette.map((k) => {
              const built = spec.nodes.some((n) => n.kind === k);
              const canPlace = k === 'cache' && !!slot;
              return (
                <Btn
                  key={k}
                  testID={`palette-${k}`}
                  small
                  tone={selected === k ? 'primary' : 'sand'}
                  selected={selected === k}
                  disabled={!canPlace}
                  label={`${KIND_INFO[k].plain} (${KIND_INFO[k].real.toLowerCase()})${built && !canPlace ? ' - in town' : ''}`}
                  onPress={() => {
                    setSelected(k);
                    setNote(`Now tap the glowing empty lot between the Kitchen and the Storeroom.`);
                  }}
                />
              );
            })}
          </View>
          {selected === 'cache' && slot && <Btn testID="place-here" small tone="good" label="Place on the empty lot" onPress={place} />}
          {note !== '' && <Txt style={{ fontSize: 14, color: C.sub }} testID="note" accessibilityLiveRegion="polite">{note}</Txt>}
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Btn testID="run" label="Run rush hour" tone="good" onPress={runIt} style={{ flex: 1, minWidth: 160 }} />
            {hasCache && <Btn testID="undo" small tone="sand" label="Take the shelf away" onPress={undo} />}
            {beat.hints.length > 0 && <Btn testID="hint-btn" small tone="sand" label="Hint" onPress={() => setHint((h) => (h + 1) % beat.hints.length)} />}
          </View>
        </View>
      )}

      {phase === 'running' && (
        <View style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Txt style={{ fontWeight: '700' }}>Rush hour is running</Txt>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: C.line, overflow: 'hidden' }}>
              <View style={{ width: `${Math.round(f.progress * 100)}%`, height: 8, backgroundColor: C.primary }} />
            </View>
          </View>
          <Btn testID="skip" small tone="sand" label="Skip" onPress={skip} />
        </View>
      )}

      {phase === 'result' && run && (
        <View style={{ maxHeight: Platform.OS === 'web' ? 340 : 300, backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line }} testID="result-panel">
          <ScrollView contentContainerStyle={{ padding: 14, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Txt style={{ fontSize: 20, fontWeight: '800', color: run.evaluation.passed ? C.goodDark : C.badDark }} testID="result-title">
                {run.evaluation.passed ? 'Rush hour handled' : 'Rush hour got the better of the town'}
              </Txt>
              <StarRow stars={run.evaluation.stars} size={26} testID="stars" />
            </View>
            {run.evaluation.results.map((r, i) => {
              const g = describeGoal(r);
              return (
                <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }} testID={`goal-${i}`}>
                  <Txt style={{ fontWeight: '800', width: 44, color: g.passed ? C.goodDark : C.badDark }}>{g.passed ? 'Pass' : 'Fail'}</Txt>
                  <Txt style={{ flex: 1, fontSize: 14 }}>{`${g.label}. Result: ${g.actual}`}</Txt>
                </View>
              );
            })}
            <Txt style={{ fontSize: 12, fontWeight: '700', color: C.sub, marginTop: 4 }}>WHAT HAPPENED</Txt>
            {run.lines.map((l, i) => (
              <Txt key={i} style={{ fontSize: 14, lineHeight: 20 }} testID="explain-line">{l}</Txt>
            ))}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
              {run.evaluation.passed ? (
                <Btn testID="continue" tone="good" label="Continue" onPress={onAdvance} />
              ) : (
                <Btn testID="try-again" label="Try again" onPress={tryAgain} />
              )}
              {run.evaluation.passed && <Btn small tone="sand" testID="run-again" label="Adjust and run again" onPress={tryAgain} />}
            </View>
          </ScrollView>
        </View>
      )}
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.88)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
      <View style={{ width: 16, height: 6, borderRadius: 3, backgroundColor: color }} />
      <Txt style={{ fontSize: 12 }}>{label}</Txt>
    </View>
  );
}
