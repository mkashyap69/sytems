import type { Evaluation, Graph, GraphSpec, SimResult } from '@stackopolis/sim-engine';
import { useEngine, type Engine } from '../engine/load';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import type { PipMood } from '../characters/pipFaces';
import { LazyCityScene as CityScene } from '../city/LazyCityScene';
import { kindDef } from './kinds';
import { ListBuilder } from './ListBuilder';
import {
  MAX_PER_KIND, addNode, canRedo, canUndo, connect, createSeeded, disconnect, graphOf, isAddedEdge, isAddedNode, nodeById, redo, removeNode, undo,
  type CanvasState, type EditResult,
} from './model';
import { layoutGraph, mapViewBox } from '../city/layout';
import { LazyMapView as MapView } from '../city/LazyMapView';
import { answerMapBanner, useMapBanner } from '../city/graphics';
import { isPinchOut, touchDistance } from '../city/pinch';
import { IDLE_FRAME } from '../city/playback';
import { usePlayback } from '../city/usePlayback';
import { Diagram } from '../city/Diagram';
import { Btn, Stat, StarRow, Txt } from '../ui/kit';
import { Legend } from '../ui/MiniDiagram';
import { C } from '../ui/theme';
import { describeGoal } from '../level/goals';
import { t } from '../i18n';
import '../../generated/i18n/ns/canvas';

/** One finished run of the town. `graph` is the engine graph that was simulated (what a Daily Incident submits). */
export interface BuildRun {
  graph: Graph;
  result: SimResult;
  evaluation: Evaluation;
  lines: string[];
  /** Hard Mode was on when this run started. */
  hard: boolean;
}
type Run = BuildRun;

type Phase = 'build' | 'running' | 'result';

export interface BuildCanvasProps {
  starter: GraphSpec;
  palette: readonly string[];
  prompt: string;
  hints?: readonly string[];
  /** Simulates and scores the player's graph with the loaded engine. The only thing that differs between a level and a Daily Incident. */
  execute: (engine: Engine, spec: GraphSpec, hard: boolean) => Omit<BuildRun, 'hard'>;
  /** Plain-words "what is missing" lines; the button is hidden when not given. */
  missing?: (engine: Engine, spec: GraphSpec) => string[];
  /** Offer Hard Mode (no hints, no missing list). Default true. */
  allowHard?: boolean;
  /** Open on an existing design (a saved or shared blueprint). What the starter lacks is editable. */
  seed?: GraphSpec;
  /** Called once playback of a run finishes. */
  onResult?: (run: BuildRun) => void;
  /** Buttons under the result (Continue, Try again, Submit...). */
  renderResultActions: (run: BuildRun, tryAgain: () => void) => ReactNode;
}

const whyOk = (c: CanvasState, a: string, b: string) => connect(c, a, b).ok;

/** city: the Studio dot-grid diagram (default). map: the metro map. 3d: the Block Town scene. list: edit as lists. */
type ViewKind = 'city' | 'map' | '3d' | 'list';
const VIEWS = ['city', 'map', '3d', 'list'] as const;

export function BuildCanvas({ starter, palette, prompt, hints = [], execute, missing: missingFor, allowHard = true, seed, onResult, renderResultActions }: BuildCanvasProps) {
  const engine = useEngine();
  const win = useWindowDimensions();
  // Many parts, or a narrow screen: the palette is one scrolling strip so the town keeps room.
  const compactPalette = palette.length > 5 || (win.width < 500 && palette.length > 3);
  const minViewH = Math.round(win.height * 0.4);
  const [canvas, setCanvas] = useState<CanvasState>(() => createSeeded(starter, palette, seed));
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
  const showBanner = useMapBanner() && view === '3d';

  const runRef = useRef<Run | null>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const finish = useCallback(() => {
    setPhase('result');
    const r = runRef.current;
    if (r) onResultRef.current?.(r);
  }, []);
  const { frameRef, frame, skip } = usePlayback(run?.result ?? null, finish);

  const editable = phase === 'build';
  const spec = useMemo(() => graphOf(canvas), [canvas]);
  const lotKinds = useMemo(
    () => (editable ? palette.filter((k) => spec.nodes.filter((n) => n.kind === k).length < MAX_PER_KIND) : []),
    [editable, palette, spec],
  );
  const layout = useMemo(() => layoutGraph(spec, { lotKinds }), [spec, lotKinds]);
  const missing = useMemo(
    () => (engine && missingFor ? missingFor(engine, spec) : []),
    [engine, spec, missingFor],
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
    const next: Run = { ...execute(engine, spec, hard), hard };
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
    const mapBox = mapViewBox(layout);
  const sceneW = Math.max(200, Math.min(box.w, (box.h - 20) * (100 / mapBox.h)));
  const activeKind = editable ? selected : null;
  const pickedIsMine = pickedNode !== null && isAddedNode(canvas, pickedNode);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, gap: 6, flexShrink: 0 }}>
        <Txt style={{ fontSize: 15, lineHeight: 21 }} testID="build-prompt">{prompt}</Txt>
        {!hard && hint >= 0 && hints[hint] !== undefined && <Txt style={{ fontSize: 14, color: C.sub }} testID="hint">{t('canvas.buildCanvas.hint', { v1: hints[hint] })}</Txt>}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>
        <View style={{ flexDirection: 'row', gap: 6, flexShrink: 1 }} accessibilityRole="tablist">
          {VIEWS.map((v) => (
            <Btn
              key={v}
              testID={`view-${v}`}
              small
              style={{ minHeight: 32, paddingVertical: 4, paddingHorizontal: 10 }}
              label={v === 'city' ? t('canvas.buildCanvas.city') : v === 'map' ? t('canvas.buildCanvas.map') : v === '3d' ? t('canvas.buildCanvas.view3d') : t('canvas.buildCanvas.list')}
              tone={view === v ? 'primary' : 'secondary'}
              selected={view === v}
              onPress={() => setView(v)}
            />
          ))}
        </View>
        {view !== 'list' && (
          <View style={{ gap: 3, alignItems: 'flex-end' }}>
            <Legend color={C.read} label={t('canvas.buildCanvas.readsRed')} />
            <Legend color={C.write} label={t('canvas.buildCanvas.writesBlue')} />
          </View>
        )}
      </View>

      <View
        style={{ flex: 1, flexShrink: 0, minHeight: minViewH, marginHorizontal: view === 'city' || view === 'list' ? 16 : 0, borderRadius: 16, backgroundColor: view === '3d' ? C.card : C.bg, overflow: 'hidden' }}
        onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        onTouchStart={(e) => {
          if (Platform.OS !== 'web') return; // native: CityScene owns the touch camera and the pinch to Map
          pinchStart.current = touchDistance(e.nativeEvent.touches);
        }}
        onTouchMove={(e) => {
          if (Platform.OS !== 'web') return;
          // Web touch: spread fingers on the 3D view to open the Map. OrbitControls handles the camera.
          if (view === '3d' && isPinchOut(pinchStart.current, touchDistance(e.nativeEvent.touches))) {
            pinchStart.current = null;
            setView('map');
          }
        }}
        onTouchEnd={() => {
          pinchStart.current = null;
        }}
      >
        {view === 'city' ? (
          <Diagram layout={layout} frame={f} activeKind={activeKind} onLot={onLot} onNode={onNode} marks={marks} />
        ) : view === '3d' ? (
          <CityScene layout={layout} frameRef={frameRef} activeKind={activeKind} onLot={onLot} onNode={onNode} marks={marks} onOpenMap={() => setView('map')} mood={mood} />
        ) : view === 'map' ? (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <MapView layout={layout} frame={f} activeKind={activeKind} onLot={onLot} onNode={onNode} marks={marks} width={sceneW} />
          </View>
        ) : (
          <ListBuilder
            nodes={spec.nodes}
            edges={spec.edges}
            palette={palette}
            lockedNodes={lockedNodes}
            lockedEdges={lockedEdges}
            editable={editable}
            onAdd={doAdd}
            onRemove={doRemove}
            onConnect={doConnect}
            onCut={doCut}
          />
        )}

        {showBanner && (
          <View testID="map-banner" style={{ position: 'absolute', bottom: 10, left: 10, right: 10, backgroundColor: C.card, borderRadius: 14, padding: 10, gap: 8, borderWidth: 1, borderColor: C.border }}>
            <Txt style={{ fontSize: 14, fontWeight: '600' }}>{t('canvas.buildCanvas.thisPhoneWorksBestIn')}</Txt>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn testID="banner-switch" small tone="primary" label={t('canvas.buildCanvas.switch')} onPress={() => { answerMapBanner(); setView('map'); }} />
              <Btn testID="banner-keep" small tone="secondary" label={t('canvas.buildCanvas.keepCity')} onPress={answerMapBanner} />
            </View>
          </View>
        )}
      </View>

      {view !== 'list' && phase !== 'result' && (
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 10 }}>
          <Stat
            testID="chip-p99"
            label={t('canvas.buildCanvas.slowest1In100P99')}
            value={phase === 'build' ? '--' : String(Math.round(f.p99))}
            unit="ms"
            status={phase === 'build' ? t('canvas.buildCanvas.runToSee') : f.p99 > 200 ? t('canvas.buildCanvas.overTarget') : t('canvas.buildCanvas.underTarget')}
            good={phase !== 'build' && f.p99 <= 200}
            bad={phase !== 'build' && f.p99 > 200}
          />
          <Stat
            testID="chip-errors"
            label={t('canvas.buildCanvas.failedOrders')}
            value={phase === 'build' ? '--' : (f.errorRate * 100).toFixed(1)}
            unit="%"
            status={phase === 'build' ? t('canvas.buildCanvas.runToSee') : f.errorRate > 0.01 ? t('canvas.buildCanvas.overTarget') : t('canvas.buildCanvas.underTarget')}
            good={phase !== 'build' && f.errorRate <= 0.01}
            bad={phase !== 'build' && f.errorRate > 0.01}
          />
          <Stat testID="chip-pips" label={t('canvas.buildCanvas.pipsOnTheRoad')} value={phase === 'build' ? '--' : String(f.pipCount)} />
        </View>
      )}

      {phase === 'build' && (
        <View style={{ padding: 16, paddingTop: 12, gap: compactPalette ? 8 : 10 }}>
          {view !== 'list' && (
            <>
              <Txt style={{ fontSize: 12, color: C.muted }}>{t('canvas.buildCanvas.palette')}</Txt>
              <ScrollView
                horizontal={compactPalette}
                testID="palette-strip"
                showsHorizontalScrollIndicator={false}
                style={compactPalette ? { flexGrow: 0 } : undefined}
                contentContainerStyle={compactPalette ? { gap: 8, paddingRight: 8 } : { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
              >
                {palette.map((k) => {
                  const d = kindDef(k);
                  const full = spec.nodes.filter((n) => n.kind === k).length >= MAX_PER_KIND;
                  return (
                    <Pressable
                      key={k}
                      testID={`palette-${k}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${d.plain} (${d.real.toLowerCase()})`}
                      accessibilityState={{ selected: selected === k, disabled: full }}
                      disabled={full}
                      style={{ height: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: selected === k ? 1.5 : 1, borderColor: selected === k ? C.ink : C.borderStrong, backgroundColor: C.raised, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: full ? 0.45 : 1 }}
                      onPress={() => {
                        setSelected((cur) => (cur === k ? null : k));
                        setConnecting(false);
                        setFrom(null);
                        setNote(hard || selected === k ? '' : `${d.plain} picked. Tap its glowing free lot, or press Place.`);
                      }}
                    >
                      <Txt style={{ fontSize: 13, fontWeight: '500' }}>{d.plain}</Txt>
                      <Txt style={{ fontSize: 13, color: C.muted }}>{d.real.toLowerCase()}</Txt>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {selected && <Btn testID="place-here" small tone="good" label={t('canvas.buildCanvas.place', { plain: kindDef(selected).plain })} onPress={place} />}
                <Btn
                  testID="connect-toggle"
                  small
                  tone={connecting ? 'primary' : 'sand'}
                  selected={connecting}
                  label={connecting ? t('canvas.buildCanvas.doneConnecting') : t('canvas.buildCanvas.connect')}
                  accessibilityHint={t('canvas.buildCanvas.tapTheBuildingARoad')}
                  onPress={() => {
                    setConnecting((c) => !c);
                    setSelected(null);
                    setFrom(null);
                    setPickedNode(null);
                    setNote(!connecting && !hard ? 'Tap the building the road starts from, then the one it ends at. Tap a road you built again to cut it.' : '');
                  }}
                />
                {pickedNode && pickedIsMine && <Btn testID="remove-selected" small tone="sand" label={t('canvas.buildCanvas.remove', { v1: nodeById(canvas, pickedNode)?.plainName ?? 'building' })} onPress={() => doRemove(pickedNode)} />}
              </View>
            </>
          )}
          {note !== '' && <Txt style={{ fontSize: 14, color: C.sub }} testID="note" accessibilityLiveRegion="polite">{note}</Txt>}
          {!hard && showMissing && (
            <View testID="missing-list" style={{ gap: 2 }}>
              {missing.length === 0 ? (
                <Txt style={{ fontSize: 14, color: C.sub }}>{t('canvas.buildCanvas.nothingObviousIsMissingRun')}</Txt>
              ) : (
                missing.map((m, i) => (
                  <Txt key={i} style={{ fontSize: 14, color: C.sub }}>{`- ${m}`}</Txt>
                ))
              )}
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Btn testID="run" label={t('canvas.buildCanvas.runRushHour')} tone="primary" disabled={!engine} onPress={runIt} style={{ flex: 1, minWidth: 160, minHeight: 50 }} />
            <Btn testID="undo" small tone="sand" disabled={!canUndo(canvas)} label={t('canvas.buildCanvas.undo')} onPress={doUndo} />
            <Btn testID="redo" small tone="sand" disabled={!canRedo(canvas)} label={t('canvas.buildCanvas.redo')} onPress={doRedo} />
            {!hard && missingFor && <Btn testID="missing-btn" small tone="sand" selected={showMissing} label={showMissing ? t('canvas.buildCanvas.hideWhatIsMissing') : t('canvas.buildCanvas.whatIsMissing')} onPress={() => setShowMissing((v) => !v)} />}
            {!hard && hints.length > 0 && <Btn testID="hint-btn" small tone="sand" label={t('canvas.buildCanvas.hint2')} onPress={() => setHint((h) => (h + 1) % hints.length)} />}
            {allowHard && <Btn testID="hard-toggle" small tone={hard ? 'primary' : 'sand'} selected={hard} label={hard ? t('canvas.buildCanvas.hardModeOn') : t('canvas.buildCanvas.hardModeOff')} accessibilityHint={t('canvas.buildCanvas.hidesHintsAndTheMissing')} onPress={() => setHard((h) => !h)} />}
          </View>
        </View>
      )}

      {phase === 'running' && (
        <View style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Txt style={{ fontWeight: '700' }}>{t('canvas.buildCanvas.rushHourIsRunning')}</Txt>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: C.line, overflow: 'hidden' }}>
              <View style={{ width: `${Math.round(f.progress * 100)}%`, height: 8, backgroundColor: C.primary }} />
            </View>
          </View>
          <Btn testID="skip" small tone="sand" label={t('canvas.buildCanvas.skip')} onPress={skip} />
        </View>
      )}

      {phase === 'result' && run && (
        <View style={{ flexShrink: 1, maxHeight: Platform.OS === 'web' ? 340 : 300, marginTop: 10, backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.border }} testID="result-panel">
          <ScrollView contentContainerStyle={{ padding: 14, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Txt style={{ fontSize: 20, fontWeight: '800', color: run.evaluation.passed ? C.goodDark : C.badDark }} testID="result-title">
                {run.evaluation.passed ? t('canvas.buildCanvas.rushHourHandled') : t('canvas.buildCanvas.rushHourGotTheBetter')}
              </Txt>
              <StarRow stars={run.evaluation.stars} size={26} testID="stars" />
            </View>
            {hard && run.evaluation.passed && <Txt testID="hard-badge" style={{ fontSize: 14, fontWeight: '800', color: C.goodDark }}>{t('canvas.buildCanvas.hardModeBadgeEarnedNo')}</Txt>}
            {run.evaluation.results.map((r, i) => {
              const g = describeGoal(r);
              return (
                <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }} testID={`goal-${i}`}>
                  <Txt style={{ fontWeight: '800', width: 44, color: g.passed ? C.goodDark : C.badDark }}>{g.passed ? t('canvas.buildCanvas.pass') : t('canvas.buildCanvas.fail')}</Txt>
                  <Txt style={{ flex: 1, fontSize: 14 }}>{t('canvas.buildCanvas.result', { label: g.label, actual: g.actual })}</Txt>
                </View>
              );
            })}
            <Txt style={{ fontSize: 12, fontWeight: '700', color: C.sub, marginTop: 4 }}>{t('canvas.buildCanvas.whatHappened')}</Txt>
            {run.lines.map((l, i) => (
              <Txt key={i} style={{ fontSize: 14, lineHeight: 20 }} testID="explain-line">{l}</Txt>
            ))}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
              {renderResultActions(run, tryAgain)}
            </View>
          </ScrollView>
        </View>
      )}
    </View>
  );
}
