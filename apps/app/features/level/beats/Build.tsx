import type { BuildBeat } from '@stackopolis/content-schema';
import type { Evaluation, Goal, SimResult } from '@stackopolis/sim-engine';
import { useEngine } from '../../engine/load';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import type { PipMood } from '../../characters/pipFaces';
import { LazyCityScene as CityScene } from '../../city/LazyCityScene';
import { kindDef } from '../../canvas/kinds';
import { ListBuilder } from '../../canvas/ListBuilder';
import { missingForGoals } from '../../canvas/missing';
import {
  MAX_PER_KIND, addNode, canRedo, canUndo, connect, createCanvas, disconnect, graphOf, isAddedEdge, isAddedNode, nodeById, redo, removeNode, undo,
  type CanvasState, type EditResult,
} from '../../canvas/model';
import { layoutGraph, mapViewBox } from '../../city/layout';
import { LazyMapView as MapView } from '../../city/LazyMapView';
import { answerMapBanner, useMapBanner } from '../../city/graphics';
import { isPinchOut, touchDistance } from '../../city/pinch';
import { IDLE_FRAME } from '../../city/playback';
import { usePlayback } from '../../city/usePlayback';
import { Btn, Card, Chip, StarRow, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';
import { describeGoal } from '../goals';
import type { Stars } from '../reducer';

interface Run {
  result: SimResult;
  evaluation: Evaluation;
  lines: string[];
  /** Hard Mode was on when this run started. */
  hard: boolean;
}

type Phase = 'build' | 'running' | 'result';

interface Props {
  beat: BuildBeat;
  onResult: (passed: boolean, stars: Stars, hard: boolean) => void;
  onAdvance: () => void;
}

const SEED = 7;

const whyOk = (c: CanvasState, a: string, b: string) => connect(c, a, b).ok;

type ViewKind = 'city' | 'map' | 'list';

export function Build({ beat, onResult, onAdvance }: Props) {
  const engine = useEngine();
  const [canvas, setCanvas] = useState<CanvasState>(() => createCanvas(beat.starter, beat.palette));
  const [view, setView] = useState<ViewKind>('city');
  const [selected, setSelected] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [from, setFrom] = useState<string | null>(null);
  const [pickedNode, setPickedNode] = useState<string | null>(null);
  const [hard, setHard] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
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
    if (r) onResultRef.current(r.evaluation.passed, r.evaluation.stars, r.hard);
  }, []);
  const { frameRef, frame, skip } = usePlayback(run?.result ?? null, finish);

  const editable = phase === 'build';
  const spec = useMemo(() => graphOf(canvas), [canvas]);
  const lotKinds = useMemo(
    () => (editable ? beat.palette.filter((k) => spec.nodes.filter((n) => n.kind === k).length < MAX_PER_KIND) : []),
    [editable, beat.palette, spec],
  );
  const layout = useMemo(() => layoutGraph(spec, { lotKinds }), [spec, lotKinds]);
  const missing = useMemo(
    () => (engine ? missingForGoals(engine, spec, beat.goals as Record<string, unknown>[], beat.scenario) : []),
    [engine, spec, beat.goals, beat.scenario],
  );
  const lockedNodes = useMemo(() => new Set(canvas.starter.nodes.map((n) => n.id)), [canvas.starter]);
  const lockedEdges = useMemo(() => new Set(canvas.starter.edges.map((e) => `${e.from}>${e.to}`)), [canvas.starter]);
  const marks = useMemo(() => {
    const m: Record<string, 'selected' | 'source'> = {};
    if (pickedNode) m[pickedNode] = 'selected';
    if (from) m[from] = 'source';
    return m;
  }, [pickedNode, from]);

  // Every edit goes through here: apply the result, or say in plain words why not.
  const apply = (r: EditResult, ok: string): boolean => {
    if (!r.ok) {
      setNote(r.reason);
      return false;
    }
    setCanvas(r.state);
    setNote(ok);
    return true;
  };

  const doAdd = (kind: string) => {
    if (!editable) return;
    const r = addNode(canvas, kind);
    const d = kindDef(kind);
    if (apply(r, hard ? `${d.plain} placed.` : `${d.plain} placed. Now build roads to and from it with Connect.`) && r.ok && r.id) setPickedNode(r.id);
  };
  const doRemove = (id: string) => {
    if (!editable) return;
    const name = nodeById(canvas, id)?.plainName ?? 'Building';
    if (apply(removeNode(canvas, id), `${name} removed, with its roads.`)) {
      setPickedNode(null);
      setFrom((f) => (f === id ? null : f));
    }
  };
  const doConnect = (a: string, b: string) => {
    if (!editable) return;
    const na = nodeById(canvas, a)?.plainName ?? a;
    const nb = nodeById(canvas, b)?.plainName ?? b;
    apply(connect(canvas, a, b), `Road built from ${na} to ${nb}.`);
  };
  const doCut = (a: string, b: string) => {
    if (!editable) return;
    const na = nodeById(canvas, a)?.plainName ?? a;
    const nb = nodeById(canvas, b)?.plainName ?? b;
    apply(disconnect(canvas, a, b), `Road from ${na} to ${nb} cut.`);
  };
  const doUndo = () => {
    setCanvas((c) => undo(c));
    setNote('Undone.');
    setPickedNode(null);
    setFrom(null);
  };
  const doRedo = () => {
    setCanvas((c) => redo(c));
    setNote('Redone.');
  };

  const place = () => {
    if (!editable) return;
    if (!selected) {
      setNote('Pick a block from the palette first, then tap its free lot.');
      return;
    }
    doAdd(selected);
  };
  const onLot = (kind: string) => {
    if (!editable) return;
    if (selected === kind) doAdd(kind);
    else {
      setSelected(kind);
      setConnecting(false);
      setNote(hard ? '' : `${kindDef(kind).plain} picked. Tap the lot again, or press Place.`);
    }
  };
  const onNode = (id: string) => {
    if (!editable) return;
    if (connecting) {
      if (!from) {
        setFrom(id);
        setNote(`Road starts at the ${nodeById(canvas, id)?.plainName}. Now tap the building it should deliver to.`);
      } else if (from === id) {
        setFrom(null);
        setNote('Road cancelled.');
      } else if (isAddedEdge(canvas, { from, to: id })) {
        doCut(from, id);
        setFrom(null);
      } else {
        doConnect(from, id);
        // A refused road keeps the start, so the next tap can try another target.
        if (whyOk(canvas, from, id)) setFrom(null);
      }
      return;
    }
    setSelected(null);
    setPickedNode((p) => (p === id ? null : id));
    const n = nodeById(canvas, id);
    setNote(n && !isAddedNode(canvas, id) ? `The ${n.plainName} came with the level, so it stays.` : '');
  };

  const runIt = () => {
    if (!engine) return;
    const { buildGraph, buildScenario, evaluate, explain, simulate, toSimGoal } = engine;
    const graph = buildGraph(spec);
    const goals = beat.goals.map((g) => toSimGoal(g as Record<string, unknown>)).filter((g): g is Goal => g !== undefined);
    const result = simulate(graph, buildScenario(beat.scenario), { seed: SEED });
    const evaluation = evaluate(graph, result, goals);
    const next: Run = { result, evaluation, lines: explain(graph, result, { reliability: goals.some((g) => g.type === 'noSinglePointOfFailure') }), hard };
    runRef.current = next;
    setRun(next);
    setPhase('running');
    setNote('');
    setConnecting(false);
    setFrom(null);
    setSelected(null);
  };

  const tryAgain = () => {
    runRef.current = null;
    setRun(null);
    setPhase('build');
    setNote('');
  };

  const mood: PipMood = phase === 'running' ? 'running' : phase === 'result' && run ? (run.evaluation.passed ? 'pass' : 'fail') : 'idle';
  const f = run ? frame : IDLE_FRAME;
  const showChips = phase !== 'build' && view !== 'list';
  const mapBox = mapViewBox(layout);
  const sceneW = Math.max(200, Math.min(box.w, (box.h - 20) * (100 / mapBox.h)));
  const activeKind = editable ? selected : null;
  const pickedIsMine = pickedNode !== null && isAddedNode(canvas, pickedNode);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6, gap: 6 }}>
        <Txt style={{ fontSize: 15, lineHeight: 21 }} testID="build-prompt">{beat.prompt}</Txt>
        {!hard && hint >= 0 && beat.hints[hint] !== undefined && <Txt style={{ fontSize: 14, color: C.sub }} testID="hint">{`Hint: ${beat.hints[hint]}`}</Txt>}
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
          <CityScene layout={layout} frameRef={frameRef} activeKind={activeKind} onLot={onLot} onNode={onNode} marks={marks} onOpenMap={() => setView('map')} mood={mood} />
        ) : view === 'map' ? (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <MapView layout={layout} frame={f} activeKind={activeKind} onLot={onLot} onNode={onNode} marks={marks} width={sceneW} />
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <View style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 4 }}>
              <View style={{ flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 14, padding: 4, gap: 4 }} accessibilityRole="tablist">
                {(['city', 'map', 'list'] as const).map((v) => (
              <Btn key={v} testID={`view-${v}`} small label={v === 'city' ? 'City' : v === 'map' ? 'Map' : 'List'} tone={view === v ? 'dark' : 'sand'} selected={view === v} onPress={() => setView(v)} />
            ))}
              </View>
            </View>
          <ListBuilder
            nodes={spec.nodes}
            edges={spec.edges}
            palette={beat.palette}
            lockedNodes={lockedNodes}
            lockedEdges={lockedEdges}
            editable={editable}
            onAdd={doAdd}
            onRemove={doRemove}
            onConnect={doConnect}
            onCut={doCut}
          />
          </View>
        )}

        {view !== 'list' && (
          <View style={{ position: 'absolute', top: 10, left: 0, right: 0, alignItems: 'center' }} pointerEvents="box-none">
          <View style={{ flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 14, padding: 4, gap: 4 }} accessibilityRole="tablist">
            {(['city', 'map', 'list'] as const).map((v) => (
              <Btn key={v} testID={`view-${v}`} small label={v === 'city' ? 'City' : v === 'map' ? 'Map' : 'List'} tone={view === v ? 'dark' : 'sand'} selected={view === v} onPress={() => setView(v)} />
            ))}
          </View>
          </View>
        )}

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

        {view !== 'list' && (
        <View style={{ position: 'absolute', top: 58, right: 10, gap: 4, alignItems: 'flex-end' }} pointerEvents="none">
          <Legend color="#E8473B" label="Reads (red)" />
          <Legend color="#2563EB" label="Writes (blue)" />
        </View>
        )}
      </View>

      {phase === 'build' && (
        <View style={{ padding: 12, gap: 8, backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line }}>
          {view !== 'list' && (
            <>
              <Txt style={{ fontSize: 12, fontWeight: '700', color: C.sub }}>PALETTE</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {beat.palette.map((k) => {
                  const d = kindDef(k);
                  const full = spec.nodes.filter((n) => n.kind === k).length >= MAX_PER_KIND;
                  return (
                    <Btn
                      key={k}
                      testID={`palette-${k}`}
                      small
                      tone={selected === k ? 'primary' : 'sand'}
                      selected={selected === k}
                      disabled={full}
                      label={`${d.plain} (${d.real.toLowerCase()})`}
                      onPress={() => {
                        setSelected((cur) => (cur === k ? null : k));
                        setConnecting(false);
                        setFrom(null);
                        setNote(hard || selected === k ? '' : `${d.plain} picked. Tap its glowing free lot, or press Place.`);
                      }}
                    />
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {selected && <Btn testID="place-here" small tone="good" label={`Place ${kindDef(selected).plain}`} onPress={place} />}
                <Btn
                  testID="connect-toggle"
                  small
                  tone={connecting ? 'primary' : 'sand'}
                  selected={connecting}
                  label={connecting ? 'Done connecting' : 'Connect'}
                  accessibilityHint="Tap the building a road starts from, then the building it ends at"
                  onPress={() => {
                    setConnecting((c) => !c);
                    setSelected(null);
                    setFrom(null);
                    setPickedNode(null);
                    setNote(!connecting && !hard ? 'Tap the building the road starts from, then the one it ends at. Tap a road you built again to cut it.' : '');
                  }}
                />
                {pickedNode && pickedIsMine && <Btn testID="remove-selected" small tone="sand" label={`Remove ${nodeById(canvas, pickedNode)?.plainName ?? 'building'}`} onPress={() => doRemove(pickedNode)} />}
              </View>
            </>
          )}
          {note !== '' && <Txt style={{ fontSize: 14, color: C.sub }} testID="note" accessibilityLiveRegion="polite">{note}</Txt>}
          {!hard && showMissing && (
            <View testID="missing-list" style={{ gap: 2 }}>
              {missing.length === 0 ? (
                <Txt style={{ fontSize: 14, color: C.sub }}>Nothing obvious is missing. Run rush hour to find out.</Txt>
              ) : (
                missing.map((m, i) => (
                  <Txt key={i} style={{ fontSize: 14, color: C.sub }}>{`- ${m}`}</Txt>
                ))
              )}
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Btn testID="run" label="Run rush hour" tone="good" disabled={!engine} onPress={runIt} style={{ flex: 1, minWidth: 160 }} />
            <Btn testID="undo" small tone="sand" disabled={!canUndo(canvas)} label="Undo" onPress={doUndo} />
            <Btn testID="redo" small tone="sand" disabled={!canRedo(canvas)} label="Redo" onPress={doRedo} />
            {!hard && <Btn testID="missing-btn" small tone="sand" selected={showMissing} label={showMissing ? 'Hide what is missing' : 'What is missing?'} onPress={() => setShowMissing((v) => !v)} />}
            {!hard && beat.hints.length > 0 && <Btn testID="hint-btn" small tone="sand" label="Hint" onPress={() => setHint((h) => (h + 1) % beat.hints.length)} />}
            <Btn testID="hard-toggle" small tone={hard ? 'dark' : 'sand'} selected={hard} label={hard ? 'Hard Mode: On' : 'Hard Mode: Off'} accessibilityHint="Hides hints and the missing list for a Hard Mode badge" onPress={() => setHard((h) => !h)} />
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
            {hard && run.evaluation.passed && <Txt testID="hard-badge" style={{ fontSize: 14, fontWeight: '800', color: C.goodDark }}>Hard Mode badge earned: no hints, no missing list.</Txt>}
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
