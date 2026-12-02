// Speed Round: rapid-fire true/false and pick-one items against a clock. Accuracy decides the pass; time left adds a bonus.
import type { SpeedRoundBeat } from '@stackopolis/content-schema';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Btn, Card, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';
import { answer, formatClock, initRound, resultOf, scoredItems, startRound, tick, timeLeftSec } from './speedRoundView';
import { t } from '../../i18n';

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
        <Txt style={{ fontSize: 13, fontWeight: '800', color: C.sub }}>{t('level.speedRound.speedRound')}</Txt>
        <Txt style={{ fontSize: 22, fontWeight: '800' }}>{beat.prompt ?? t('level.speedRound.answerAsManyAsYou')}</Txt>
        <Txt testID="sr-rules" style={{ color: C.sub, lineHeight: 22 }}>{t('level.speedRound.quickQuestionsSecondsEveryRigh', { length: beat.items.length, timeLimitSec: beat.timeLimitSec })}</Txt>
        <Btn testID="sr-start" label={t('level.speedRound.startTheClock')} onPress={() => { const t = Date.now(); setNow(t); setState((s) => startRound(s, t)); }} />
      </View>
    );
  }

  if (state.phase === 'running') {
    return (
      <View style={{ flex: 1, padding: 20, gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Txt testID="sr-count" style={{ fontWeight: '700', color: C.sub }}>{t('level.speedRound.itemOf', { v1: state.index + 1, length: beat.items.length })}</Txt>
          <Txt testID="sr-clock" style={{ fontWeight: '800', color: left <= 10 ? C.badDark : C.ink }}>{t('level.speedRound.timeLeft', { v1: formatClock(left) })}</Txt>
        </View>
        <View style={{ height: 10, borderRadius: 5, backgroundColor: C.sand, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityLabel={t('level.speedRound.timeLeft2')} accessibilityValue={{ min: 0, max: beat.timeLimitSec, now: Math.round(left) }}>
          <View style={{ width: `${Math.round((left / beat.timeLimitSec) * 100)}%`, height: 10, backgroundColor: left <= 10 ? C.bad : C.primary }} />
        </View>
        {item.kind === 'trueFalse' ? (
          <>
            <Txt testID="sr-prompt" style={{ fontSize: 21, fontWeight: '700', lineHeight: 30 }}>{item.statement}</Txt>
            <Btn testID="sr-true" tone="sand" label={t('level.speedRound.true')} onPress={() => respond(true)} />
            <Btn testID="sr-false" tone="sand" label={t('level.speedRound.false')} onPress={() => respond(false)} />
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
        <Txt style={{ fontSize: 13, fontWeight: '800', color: C.sub }}>{t('level.speedRound.speedRoundResult')}</Txt>
        <Card testID="sr-result" style={{ borderBottomColor: r.passed ? C.good : C.bad }}>
          <Txt style={{ fontSize: 26, fontWeight: '800', color: r.passed ? C.goodDark : C.badDark }}>{r.passed ? t('level.speedRound.passed') : t('level.speedRound.notYet')}</Txt>
          <Txt testID="sr-score" style={{ fontSize: 18, fontWeight: '700' }}>{t('level.speedRound.ofRight', { correct: r.correct, total: r.total, v3: Math.round(r.accuracy * 100) })}</Txt>
          <Txt testID="sr-points" style={{ lineHeight: 22 }}>{t('level.speedRound.pointsForAnswersTimeBonus', { points: r.points, v2: r.correct * 100, timeBonusPoints: r.timeBonusPoints })}</Txt>
          {state.timedOut && <Txt style={{ color: C.amberInk }}>{t('level.speedRound.timeRanOutBeforeThe')}</Txt>}
        </Card>
        {beat.items.map((it) => {
          const ok = r.correctIds.includes(it.id);
          return (
            <Card key={it.id} testID={`sr-review-${it.id}`}>
              <Txt style={{ fontWeight: '800', color: ok ? C.goodDark : C.badDark }}>{ok ? t('level.speedRound.right') : t('level.speedRound.missed')}</Txt>
              <Txt style={{ fontWeight: '700' }}>{it.kind === 'trueFalse' ? it.statement : it.question}</Txt>
              <Txt style={{ color: C.sub }}>{t('level.speedRound.answer', { v1: it.kind === 'trueFalse' ? (it.answer ? 'True' : 'False') : it.choices[it.answerIndex], explanation: it.explanation })}</Txt>
            </Card>
          );
        })}
      </ScrollView>
      <View style={{ padding: 16, alignItems: 'center', gap: 8 }}>
        <Btn testID="advance" tone="good" label={t('level.speedRound.continue')} onPress={onAdvance} />
        {!r.passed && <Btn testID="sr-retry" small tone="sand" label={t('level.speedRound.tryTheRoundAgain')} onPress={() => { reported.current = false; setState(initRound()); }} />}
      </View>
    </View>
  );
}
