// Speed Round: rapid-fire true/false and pick-one items against a clock. Accuracy decides the pass; time left adds a bonus.
import type { SpeedRoundBeat } from '@stackopolis/content-schema';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Btn, Card, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';
import { answer, formatClock, initRound, resultOf, scoredItems, startRound, tick, timeLeftSec } from './speedRoundView';

interface Props {
  beat: SpeedRoundBeat;
  onAdvance: () => void;
  onAnswer?: (correct: boolean, conceptId?: string) => void;
}

export function SpeedRound({ beat, onAdvance, onAnswer }: Props) {
  const [state, setState] = useState(initRound);
  const [now, setNow] = useState(() => Date.now());
  const reported = useRef(false);
  const running = state.phase === 'running';

  useEffect(() => {
    if (!running) return;
    const h = setInterval(() => {
      const t = Date.now();
      setNow(t);
      setState((s) => tick(beat, s, t));
    }, 200);
    return () => clearInterval(h);
  }, [running, beat]);

  const score = state.phase === 'done' ? resultOf(beat, state) : null;
  useEffect(() => {
    if (!score || reported.current) return;
    reported.current = true;
    for (const it of scoredItems(beat, score)) onAnswer?.(it.correct, it.concept);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [score]);

  const item = beat.items[state.index]!;
  const left = timeLeftSec(beat, state, now);
  const respond = (v: boolean | number) => {
    const t = Date.now();
    setNow(t);
    setState((s) => answer(beat, s, v, t));
  };

  if (state.phase === 'ready') {
    return (
      <View style={{ flex: 1, padding: 20, gap: 14, justifyContent: 'center' }}>
        <Txt style={{ fontSize: 13, fontWeight: '800', color: C.sub }}>SPEED ROUND</Txt>
        <Txt style={{ fontSize: 22, fontWeight: '800' }}>{beat.prompt ?? 'Answer as many as you can.'}</Txt>
        <Txt testID="sr-rules" style={{ color: C.sub, lineHeight: 22 }}>{`${beat.items.length} quick questions, ${beat.timeLimitSec} seconds. Every right answer scores 100 points, and time left adds a bonus if you stay accurate. 80% right passes.`}</Txt>
        <Btn testID="sr-start" label="Start the clock" onPress={() => { const t = Date.now(); setNow(t); setState((s) => startRound(s, t)); }} />
      </View>
    );
  }

  if (state.phase === 'running') {
    return (
      <View style={{ flex: 1, padding: 20, gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Txt testID="sr-count" style={{ fontWeight: '700', color: C.sub }}>{`Item ${state.index + 1} of ${beat.items.length}`}</Txt>
          <Txt testID="sr-clock" style={{ fontWeight: '800', color: left <= 10 ? C.badDark : C.ink }}>{`Time left ${formatClock(left)}`}</Txt>
        </View>
        <View style={{ height: 10, borderRadius: 5, backgroundColor: C.sand, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityLabel="Time left" accessibilityValue={{ min: 0, max: beat.timeLimitSec, now: Math.round(left) }}>
          <View style={{ width: `${Math.round((left / beat.timeLimitSec) * 100)}%`, height: 10, backgroundColor: left <= 10 ? C.bad : C.primary }} />
        </View>
        {item.kind === 'trueFalse' ? (
          <>
            <Txt testID="sr-prompt" style={{ fontSize: 21, fontWeight: '700', lineHeight: 30 }}>{item.statement}</Txt>
            <Btn testID="sr-true" tone="sand" label="True" onPress={() => respond(true)} />
            <Btn testID="sr-false" tone="sand" label="False" onPress={() => respond(false)} />
          </>
        ) : (
          <>
            <Txt testID="sr-prompt" style={{ fontSize: 21, fontWeight: '700', lineHeight: 30 }}>{item.question}</Txt>
            {item.choices.map((c, i) => (
              <Btn key={i} testID={`sr-choice-${i}`} tone="sand" label={c} onPress={() => respond(i)} />
            ))}
          </>
        )}
      </View>
    );
  }

  const r = score!;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Txt style={{ fontSize: 13, fontWeight: '800', color: C.sub }}>SPEED ROUND RESULT</Txt>
        <Card testID="sr-result" style={{ borderBottomColor: r.passed ? C.good : C.bad }}>
          <Txt style={{ fontSize: 26, fontWeight: '800', color: r.passed ? C.goodDark : C.badDark }}>{r.passed ? 'Passed' : 'Not yet'}</Txt>
          <Txt testID="sr-score" style={{ fontSize: 18, fontWeight: '700' }}>{`${r.correct} of ${r.total} right (${Math.round(r.accuracy * 100)}%)`}</Txt>
          <Txt testID="sr-points" style={{ lineHeight: 22 }}>{`${r.points} points: ${r.correct * 100} for answers + ${r.timeBonusPoints} time bonus.`}</Txt>
          {state.timedOut && <Txt style={{ color: C.amberInk }}>Time ran out before the last answer.</Txt>}
        </Card>
        {beat.items.map((it) => {
          const ok = r.correctIds.includes(it.id);
          return (
            <Card key={it.id} testID={`sr-review-${it.id}`}>
              <Txt style={{ fontWeight: '800', color: ok ? C.goodDark : C.badDark }}>{ok ? 'Right' : 'Missed'}</Txt>
              <Txt style={{ fontWeight: '700' }}>{it.kind === 'trueFalse' ? it.statement : it.question}</Txt>
              <Txt style={{ color: C.sub }}>{`Answer: ${it.kind === 'trueFalse' ? (it.answer ? 'True' : 'False') : it.choices[it.answerIndex]}. ${it.explanation}`}</Txt>
            </Card>
          );
        })}
      </ScrollView>
      <View style={{ padding: 16, alignItems: 'center', gap: 8 }}>
        <Btn testID="advance" tone="good" label="Continue" onPress={onAdvance} />
        {!r.passed && <Btn testID="sr-retry" small tone="sand" label="Try the round again" onPress={() => { reported.current = false; setState(initRound()); }} />}
      </View>
    </View>
  );
}
