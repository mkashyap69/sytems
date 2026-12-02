// Follow Pip: ride one request hop by hop on a Map-style diagram. Pick the next building, then the latency so far.
import type { FollowPipBeat } from '@stackopolis/content-schema';
import { useMemo, useState } from 'react';
import { ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { layoutGraph } from '../../city/layout';
import { LazyMapView as MapView } from '../../city/LazyMapView';
import { IDLE_FRAME } from '../../city/playback';
import { Btn, Card, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';
import { initFollow, isLastHop, nextHop, pickLatency, pickNext, summary, visited, type FollowState } from './followPip';
import { t } from '../../i18n';

interface Props {
  beat: FollowPipBeat;
  onAdvance: () => void;
  onAnswer?: (correct: boolean) => void;
}

const REQUEST_COLOR = { read: '#E8473B', write: '#2563EB' } as const;

export function FollowPip({ beat, onAdvance, onAnswer }: Props) {
  const [state, setState] = useState<FollowState>(() => initFollow(beat));
  const [width, setWidth] = useState(340);
  const layout = useMemo(() => layoutGraph(beat.graph), [beat.graph]);
  const nameOf = (id: string) => beat.graph.nodes.find((n) => n.id === id);
  const hop = beat.hops[state.hop]!;
  const check = state.checks[state.hop];
  const last = isLastHop(beat, state);
  const marks = useMemo(() => {
    const m: Record<string, 'selected' | 'source'> = {};
    for (const id of visited(beat, state)) m[id] = 'selected';
    m[hop.at] = 'source';
    return m;
  }, [beat, state, hop.at]);

  const apply = (step: { state: FollowState; scored: boolean[] }) => {
    setState(step.state);
    for (const ok of step.scored) onAnswer?.(ok);
  };
  const reqColor = REQUEST_COLOR[beat.request.kind];
  const total = summary(beat, state);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Txt style={{ fontSize: 20, fontWeight: '700', lineHeight: 28 }}>{beat.prompt}</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ borderColor: reqColor, borderWidth: 2, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>
            <Txt testID="fp-request" style={{ fontWeight: '800', color: reqColor, fontSize: 13 }}>{beat.request.kind === 'read' ? t('level.followPip.readRequest') : t('level.followPip.writeRequest')}</Txt>
          </View>
          <Txt style={{ color: C.sub, flex: 1 }}>{beat.request.plain}</Txt>
        </View>
        <View onLayout={(e: LayoutChangeEvent) => setWidth(Math.max(240, Math.min(560, e.nativeEvent.layout.width)))} style={{ alignItems: 'center' }} testID="fp-diagram">
          <MapView layout={layout} frame={IDLE_FRAME} width={width} marks={marks} onNode={state.stage === 'pickNext' ? (id) => apply(pickNext(beat, state, id)) : undefined} />
        </View>
        <Txt testID="fp-progress" style={{ fontSize: 13, fontWeight: '700', color: C.sub }}>{t('level.followPip.stopOf', { v1: state.hop + 1, length: beat.hops.length, v3: nameOf(hop.at)?.plainName ?? hop.at })}</Txt>
        <Txt testID="fp-question" style={{ fontSize: 18, fontWeight: '700', lineHeight: 26 }}>{hop.question}</Txt>

        {state.stage === 'pickNext' &&
          hop.options!.map((id) => (
            <Btn key={id} testID={`fp-option-${id}`} tone="sand" label={`${nameOf(id)?.plainName ?? id} (${nameOf(id)?.realName.toLowerCase() ?? ''})`} onPress={() => apply(pickNext(beat, state, id))} />
          ))}

        {state.stage === 'pickLatency' && (
          <>
            <Txt style={{ fontWeight: '700' }}>{t('level.followPip.aboutHowMuchTimeHas')}</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {hop.latencyChoices!.map((ms) => (
                <Btn key={ms} testID={`fp-latency-${ms}`} tone="sand" label={`${ms} ms`} onPress={() => apply(pickLatency(beat, state, ms))} />
              ))}
            </View>
          </>
        )}

        {state.stage === 'feedback' && check && (
          <Card testID="fp-feedback" style={{ backgroundColor: check.nextCorrect === false || check.latencyCorrect === false ? '#FDE4E1' : '#E6F6EC' }}>
            {check.nextCorrect !== undefined && (
              <Txt testID="fp-next-result" style={{ fontWeight: '800', color: check.nextCorrect ? C.goodDark : C.badDark }}>
                {check.nextCorrect ? t('level.followPip.rightThatIsTheNext') : t('level.followPip.notQuiteTheNextStop', { v1: nameOf(beat.path[state.hop + 1]!)?.plainName ?? beat.path[state.hop + 1] })}
              </Txt>
            )}
            {check.latencyCorrect !== undefined && (
              <Txt testID="fp-latency-result" style={{ fontWeight: '800', color: check.latencyCorrect ? C.goodDark : C.badDark }}>
                {check.latencyCorrect ? t('level.followPip.rightAboutMsSoFar', { latencySoFarMs: hop.latencySoFarMs }) : t('level.followPip.notQuiteItIsAbout', { latencySoFarMs: hop.latencySoFarMs })}
              </Txt>
            )}
            <Txt style={{ lineHeight: 23 }}>{check.explanation}</Txt>
          </Card>
        )}
        {last && state.stage === 'feedback' && (
          <Txt testID="fp-summary" style={{ color: C.sub }}>{t('level.followPip.youGotOfRightOn', { correct: total.correct, total: total.total })}</Txt>
        )}
      </ScrollView>
      <View style={{ padding: 16, alignItems: 'center' }}>
        {state.stage === 'feedback' &&
          (last ? <Btn testID="advance" label={t('level.followPip.continue')} onPress={onAdvance} /> : <Btn testID="fp-next-hop" label={t('level.followPip.nextStop')} onPress={() => setState(nextHop(beat, state))} />)}
      </View>
    </View>
  );
}
