import type { Beat } from '@stackopolis/content-schema';
import { useMemo, useState } from 'react';
import { gradeQuiz, gradeSequence, gradeSort, shuffledOrder } from '../scoring';
import { Pressable, ScrollView, View } from 'react-native';
import { Btn, Card, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';
import { t } from '../../i18n';

type Of<T extends Beat['type']> = Extract<Beat, { type: T }>;
interface Props<T extends Beat['type']> {
  beat: Of<T>;
  onAdvance: () => void;
  /** Reports each scored answer (quiz, sortIt, sequenceIt). */
  onAnswer?: (correct: boolean) => void;
}

const Shell = ({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) => (
  <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>{children}</ScrollView>
    <View style={{ padding: 16, alignItems: 'center' }}>{footer}</View>
  </View>
);

function Feedback({ ok, text }: { ok: boolean; text: string }) {
  return (
    <Card style={{ backgroundColor: ok ? C.goodBg : C.badBg }}>
      <Txt style={{ fontWeight: '800', color: ok ? C.goodDark : C.badDark }}>{ok ? t('level.quizzes.right') : t('level.quizzes.notQuite')}</Txt>
      <Txt style={{ lineHeight: 23 }}>{text}</Txt>
    </Card>
  );
}

/** Gremlin attack: a town problem, pick the cause. */
export function Gremlin({ beat, onAdvance }: Props<'gremlinAttack'>) {
  const [picked, setPicked] = useState<number | null>(null);
  const ok = picked !== null && beat.options[picked]!.correct;
  return (
    <Shell footer={picked !== null && <Btn testID="advance" label={t('level.quizzes.continue')} onPress={onAdvance} />}>
      <Card style={{ borderColor: C.bad }}>
        <Txt style={{ fontWeight: '800', color: C.badDark, fontSize: 13 }}>{t('level.quizzes.gremlinAttack')}</Txt>
        <Txt style={{ fontSize: 18, lineHeight: 26 }}>{beat.event}</Txt>
      </Card>
      <Txt style={{ fontSize: 20, fontWeight: '700' }}>{beat.question}</Txt>
      {beat.options.map((o, i) => (
        <Btn
          key={i}
          testID={`option-${i}`}
          label={o.text}
          tone="secondary"
          {...(picked === i ? { verdict: o.correct ? ('right' as const) : ('wrong' as const) } : {})}
          disabled={picked !== null}
          onPress={() => setPicked(i)}
        />
      ))}
      {picked !== null && <Feedback ok={ok} text={beat.explanation} />}
    </Shell>
  );
}

/** Tradeoff duel: two options with pros and cons. */
export function Tradeoff({ beat, onAdvance }: Props<'tradeoffDuel'>) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <Shell footer={picked !== null && <Btn testID="advance" label={t('level.quizzes.continue')} onPress={onAdvance} />}>
      <Txt style={{ fontSize: 20, fontWeight: '700', lineHeight: 28 }}>{beat.prompt}</Txt>
      {beat.options.map((o, i) => (
        <Card key={i} style={picked === i ? { borderColor: C.primary } : undefined}>
          <Txt style={{ fontSize: 18, fontWeight: '800' }}>{o.label}</Txt>
          {o.pros.map((p, j) => (
            <Txt key={`p${j}`} style={{ color: C.goodDark }}>{t('level.quizzes.pro', { p })}</Txt>
          ))}
          {o.cons.map((p, j) => (
            <Txt key={`c${j}`} style={{ color: C.badDark }}>{t('level.quizzes.con', { p })}</Txt>
          ))}
          <Btn testID={`duel-${i}`} small label={picked === i ? t('level.quizzes.chosen') : t('level.quizzes.chooseThis')} tone={picked === i ? 'primary' : 'sand'} disabled={picked !== null} onPress={() => setPicked(i)} />
        </Card>
      ))}
      {picked !== null && <Feedback ok={picked === beat.bestOption} text={t('level.quizzes.bestHere', { label: beat.options[beat.bestOption]!.label, explanation: beat.explanation })} />}
    </Shell>
  );
}

const LETTERS = 'ABCDEFGH';

/** Single choice. A wrong pick greys that choice out and offers a retry; the explanation shows after every answer. */
export function Quiz({ beat, onAdvance, onAnswer }: Props<'quiz'>) {
  const [picked, setPicked] = useState<number | null>(null);
  const [ruledOut, setRuledOut] = useState<number[]>([]);
  const answered = picked !== null;
  const ok = answered && gradeQuiz(picked, beat.answerIndex);
  const pick = (i: number) => {
    const correct = gradeQuiz(i, beat.answerIndex);
    setPicked(i);
    if (!correct) setRuledOut((r) => [...r, i]);
    onAnswer?.(correct);
  };
  const footer = !answered ? null : ok ? (
    <Btn testID="advance" label={t('level.quizzes.continue')} onPress={onAdvance} />
  ) : (
    <Btn testID="retry" label={t('level.quizzes.tryAgain')} tone="dark" onPress={() => setPicked(null)} />
  );
  return (
    <Shell footer={footer}>
      <Txt style={{ fontSize: 13, fontWeight: '800', color: C.sub }}>{t('level.quizzes.quickQuestion')}</Txt>
      <Txt testID="quiz-question" style={{ fontSize: 20, fontWeight: '700', lineHeight: 28 }}>{beat.question}</Txt>
      {beat.choices.map((c, i) => {
        const isRight = ok && i === beat.answerIndex;
        const isWrong = ruledOut.includes(i);
        return (
          <Btn
            key={i}
            testID={`quiz-choice-${i}`}
            label={`${LETTERS[i] ?? i + 1}. ${c}${isRight ? '  (right)' : isWrong ? '  (not this one)' : ''}`}
            tone="secondary"
            {...(isRight ? { verdict: 'right' as const } : isWrong ? { verdict: 'wrong' as const } : {})}
            disabled={answered || isWrong}
            onPress={() => pick(i)}
          />
        );
      })}
      {answered && (
        <View testID="quiz-feedback">
          <Feedback ok={ok} text={ok ? beat.explanation : t('level.quizzes.thatOneIsNotIt', { explanation: beat.explanation })} />
        </View>
      )}
    </Shell>
  );
}

const chip = (bg: string, border: string) => ({ backgroundColor: bg, borderColor: border, borderWidth: 2, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12 }) as const;

/**
 * Sort It: tap an item, then tap the bucket it belongs in (works the same on web and phones). Tap a placed item
 * (with nothing picked) to take it back. Check grades every item; wrong ones return to the pool for another go.
 */
export function SortIt({ beat, onAdvance, onAnswer }: Props<'sortIt'>) {
  const [placed, setPlaced] = useState<(string | undefined)[]>(() => beat.items.map(() => undefined));
  const [selected, setSelected] = useState<number | null>(null);
  const [result, setResult] = useState<boolean[] | null>(null);
  const [locked, setLocked] = useState<boolean[]>(() => beat.items.map(() => false));
  const done = placed.every((p) => p !== undefined);
  const solved = result?.every(Boolean) ?? false;
  const inPool = beat.items.map((_, i) => i).filter((i) => placed[i] === undefined);

  const place = (bucket: string) => {
    if (selected === null || result) return;
    setPlaced((p) => p.map((b, i) => (i === selected ? bucket : b)));
    setSelected(null);
  };
  const takeBack = (i: number) => {
    if (result || locked[i]) return;
    setPlaced((p) => p.map((b, j) => (j === i ? undefined : b)));
  };
  const check = () => {
    const g = gradeSort(beat.items, placed);
    setResult(g.right);
    onAnswer?.(g.allRight);
  };
  const retry = () => {
    if (!result) return;
    setLocked(result);
    setPlaced((p) => p.map((b, i) => (result[i] ? b : undefined)));
    setResult(null);
  };
  const rightCount = result?.filter(Boolean).length ?? 0;
  const footer = solved ? (
    <Btn testID="advance" label={t('level.quizzes.continue')} onPress={onAdvance} />
  ) : result ? (
    <Btn testID="retry" label={t('level.quizzes.tryAgain')} tone="dark" onPress={retry} />
  ) : (
    <Btn testID="check" label={t('level.quizzes.check')} disabled={!done} onPress={check} />
  );

  return (
    <Shell footer={footer}>
      <Txt style={{ fontSize: 13, fontWeight: '800', color: C.sub }}>{t('level.quizzes.sortIt')}</Txt>
      <Txt style={{ fontSize: 20, fontWeight: '700', lineHeight: 28 }}>{beat.prompt}</Txt>
      {!result && <Txt style={{ color: C.sub }}>{selected === null ? t('level.quizzes.tapAnItemThenTap') : t('level.quizzes.nowTapABucket')}</Txt>}

      {inPool.length > 0 && (
        <View testID="sort-pool" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {inPool.map((i) => (
            <Pressable
              key={i}
              testID={`sort-item-${i}`}
              accessibilityRole="button"
              accessibilityLabel={`${beat.items[i]!.text}${selected === i ? ', picked' : ''}`}
              accessibilityState={{ selected: selected === i }}
              onPress={() => setSelected(selected === i ? null : i)}
              style={selected === i ? chip(C.selBg, C.primary) : chip(C.card, C.line)}
            >
              <Txt style={{ fontWeight: '700' }}>{beat.items[i]!.text}</Txt>
            </Pressable>
          ))}
        </View>
      )}

      <View style={{ gap: 10 }}>
        {beat.buckets.map((b, bi) => (
          <Pressable
            key={b}
            testID={`sort-bucket-${bi}`}
            accessibilityRole="button"
            accessibilityLabel={t('level.quizzes.bucket', { b })}
            onPress={() => place(b)}
            style={{
              borderRadius: 16,
              borderWidth: 2,
              borderStyle: 'dashed',
              borderColor: selected !== null && !result ? C.primary : C.sandDark,
              backgroundColor: selected !== null && !result ? C.selBg : C.raised,
              padding: 12,
              gap: 8,
              minHeight: 64,
            }}
          >
            <Txt style={{ fontWeight: '800' }}>{b}</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {beat.items.map((it, i) => {
                if (placed[i] !== b) return null;
                const verdict = result ? (result[i] ? 'right' : 'wrong') : locked[i] ? 'right' : null;
                return (
                  <Pressable
                    key={i}
                    testID={`sort-placed-${i}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${it.text}, in ${b}${verdict === 'right' ? ', right' : verdict === 'wrong' ? ', not right' : ''}`}
                    onPress={() => (selected !== null ? place(b) : takeBack(i))}
                    style={verdict === 'right' ? chip(C.goodBg, C.good) : verdict === 'wrong' ? chip(C.badBg, C.bad) : chip(C.card, C.line)}
                  >
                    <Txt style={{ fontWeight: '600' }}>{`${verdict === 'right' ? 'Right: ' : verdict === 'wrong' ? 'Not here: ' : ''}${it.text}`}</Txt>
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        ))}
      </View>

      {result && (
        <View testID="sort-feedback">
          <Feedback
            ok={solved}
            text={
              solved
                ? t('level.quizzes.everyItemIsInThe', { v1: beat.items.map((it) => `${it.text}: ${it.bucket}`).join('. ') })
                : t('level.quizzes.ofAreRightTheOnes', { rightCount, length: beat.items.length })
            }
          />
        </View>
      )}
    </Shell>
  );
}

/** Sequence It: tap the steps in order. Undo takes the last one back. Check grades; a wrong order keeps the correct start. */
export function SequenceIt({ beat, onAdvance, onAnswer }: Props<'sequenceIt'>) {
  const pool = useMemo(() => shuffledOrder(beat.steps.length), [beat.steps.length]);
  const [order, setOrder] = useState<number[]>([]);
  const [result, setResult] = useState<boolean[] | null>(null);
  const full = order.length === beat.steps.length;
  const solved = result?.every(Boolean) ?? false;

  const take = (i: number) => {
    if (result || order.includes(i)) return;
    setOrder((o) => [...o, i]);
  };
  const check = () => {
    const g = gradeSequence(order);
    setResult(g.right);
    onAnswer?.(g.allRight);
  };
  const retry = () => {
    const firstWrong = result ? result.findIndex((r) => !r) : 0;
    setOrder((o) => o.slice(0, Math.max(0, firstWrong)));
    setResult(null);
  };
  const footer = solved ? (
    <Btn testID="advance" label={t('level.quizzes.continue')} onPress={onAdvance} />
  ) : result ? (
    <Btn testID="retry" label={t('level.quizzes.tryAgain')} tone="dark" onPress={retry} />
  ) : (
    <Btn testID="check" label={t('level.quizzes.check')} disabled={!full} onPress={check} />
  );

  return (
    <Shell footer={footer}>
      <Txt style={{ fontSize: 13, fontWeight: '800', color: C.sub }}>{t('level.quizzes.sequenceIt')}</Txt>
      <Txt style={{ fontSize: 20, fontWeight: '700', lineHeight: 28 }}>{beat.prompt}</Txt>
      {!result && <Txt style={{ color: C.sub }}>{t('level.quizzes.tapTheStepsInThe')}</Txt>}

      <Card testID="sequence-order" style={{ gap: 8, minHeight: 64 }}>
        <Txt style={{ fontWeight: '800' }}>{t('level.quizzes.yourOrder')}</Txt>
        {order.length === 0 && <Txt style={{ color: C.sub }}>{t('level.quizzes.nothingYet')}</Txt>}
        {order.map((step, pos) => {
          const verdict = result ? (result[pos] ? 'right' : 'wrong') : null;
          return (
            <View
              key={step}
              testID={`placed-${pos}`}
              style={[chip(verdict === 'right' ? C.goodBg : verdict === 'wrong' ? C.badBg : C.bg, verdict === 'right' ? C.good : verdict === 'wrong' ? C.bad : C.line), { flexDirection: 'row', gap: 8 }]}
            >
              <Txt style={{ fontWeight: '800' }}>{`${pos + 1}.`}</Txt>
              <Txt style={{ flex: 1 }}>{beat.steps[step]}</Txt>
              {verdict && <Txt style={{ fontWeight: '800', color: verdict === 'right' ? C.goodDark : C.badDark }}>{verdict === 'right' ? t('level.quizzes.right') : t('level.quizzes.notHere')}</Txt>}
            </View>
          );
        })}
        {!result && order.length > 0 && <Btn testID="undo" small tone="sand" label={t('level.quizzes.undo')} onPress={() => setOrder((o) => o.slice(0, -1))} />}
      </Card>

      {!solved && (
        <View style={{ gap: 8 }}>
          {pool
            .filter((i) => !order.includes(i))
            .map((i) => (
              <Btn key={i} testID={`step-${i}`} label={beat.steps[i]!} tone="sand" disabled={!!result} onPress={() => take(i)} />
            ))}
        </View>
      )}

      {result && (
        <View testID="sequence-feedback">
          <Feedback
            ok={solved}
            text={solved ? t('level.quizzes.rightThatIsTheOrder') : t('level.quizzes.someStepsAreInThe')}
          />
        </View>
      )}
    </Shell>
  );
}
