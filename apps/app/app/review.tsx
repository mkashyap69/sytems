import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { morningRounds, XP_PER_REVIEW, type CardState } from '@stackopolis/game-core/core';
import { contentIndex, getConcept, useContent } from '../features/level/content';
import { built, progress, record, usePlayer } from '../features/progress';
import { buildQuestion, gradeAnswer, siblingsFor, type Question } from '../features/review/question';
import { syncSoon } from '../features/services/loader';
import { telemetry } from '../features/telemetry';
import { ScreenFrame } from '../features/engagement/ScreenFrame';
import { Btn, Card, Mono, Panel, Txt } from '../features/ui/kit';
import { ProgressBar } from '../features/ui/ProgressBar';
import { C } from '../features/ui/theme';
import { t } from '../features/i18n';
import '../generated/i18n/ns/review';

const ALL_CONCEPT_IDS = [...contentIndex.conceptIds].sort();

function makeQuestion(card: CardState, index: number): Question | null {
  const concept = getConcept(card.conceptId);
  if (!concept) return null;
  const sibs = siblingsFor(
    concept.id,
    built.levelsOfConcept,
    (l) => built.levelInfo[l]?.concepts ?? [],
    (id) => getConcept(id),
    ALL_CONCEPT_IDS,
  );
  return buildQuestion(concept, sibs, index);
}

export default function Review() {
  const { ready } = usePlayer();
  const full = useContent();
  // The round is picked once, so grading a card does not reshuffle the cards still to come.
  const [round, setRound] = useState<{ id: string; cards: CardState[] } | null>(null);
  useEffect(() => {
    if (!ready || !full || round) return;
    const now = progress.now();
    const worldOf = (c: string) => built.worldOfConcept[c];
    const cards = morningRounds(progress.getSnapshot().state, now, { worldOf }).filter((c) => !!getConcept(c.conceptId));
    setRound({ id: now.toString(36), cards });
  }, [ready, full, round]);

  return (
    <ScreenFrame title={t('review.morningRounds')} testID="review">
      {!round ? null : round.cards.length === 0 ? (
        <Card testID="review-empty">
          <Txt style={{ fontWeight: '600', fontSize: 17 }}>{t('review.nothingToReviewComeBack')}</Txt>
          <Txt style={styles.sub}>{t('review.cardsFromTheLevelsYou')}</Txt>
        </Card>
      ) : (
        <Rounds roundId={round.id} cards={round.cards} />
      )}
    </ScreenFrame>
  );
}

function Rounds({ roundId, cards }: { roundId: string; cards: CardState[] }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const questions = useMemo(() => cards.map((c, i) => makeQuestion(c, i)), [cards]);
  const [answer, setAnswer] = useState<{ picked: number | null; correct: boolean } | null>(null);
  const [revealed, setRevealed] = useState(false);
  const shownAt = useRef(Date.now());
  const responseMs = useRef(0);

  useEffect(() => {
    shownAt.current = Date.now();
    responseMs.current = 0;
  }, [index]);

  const done = index >= cards.length;
  const reported = useRef(false);
  useEffect(() => {
    if (done && cards.length > 0 && !reported.current) {
      reported.current = true;
      telemetry.track('review_session_completed', { cards: cards.length });
      void syncSoon('level');
    }
  }, [done, cards.length]);
  if (done) {
    return (
      <Card testID="review-done">
        <Txt style={{ fontSize: 22, fontWeight: '600', letterSpacing: -0.4 }}>{t('review.roundsDone')}</Txt>
        <Txt style={styles.sub}>{t('review.reviewedXp', { count: cards.length, xp: cards.length * XP_PER_REVIEW })}</Txt>
        <Btn testID="review-home" label={t('review.backHome')} onPress={() => router.dismissTo('/')} />
      </Card>
    );
  }
  const card = cards[index]!;
  const q = questions[index]!;

  const grade = (correct: boolean, picked: number | null) => {
    if (answer) return;
    const ms = responseMs.current || Date.now() - shownAt.current;
    record({
      id: `rg:${roundId}:${card.cardId}`,
      type: 'ReviewGraded',
      cardId: card.cardId,
      conceptId: card.conceptId,
      grade: gradeAnswer(correct, ms),
    });
    setAnswer({ picked, correct });
  };
  const next = () => {
    setAnswer(null);
    setRevealed(false);
    setIndex((i) => i + 1);
  };

  return (
    <View style={{ gap: 12 }} testID="review-card" accessibilityLabel={t('review.cardOf', { v1: index + 1, length: cards.length })}>
      <ProgressBar fraction={index / cards.length} label={t('review.roundProgress')} />
      <Mono testID="review-count" style={{ fontSize: 12, color: C.muted }}>{t('review.cardOf', { v1: index + 1, length: cards.length })}</Mono>
      <Panel title={q.mode === 'choice' ? t('review.whichIdeaIsThis') : t('review.doYouRememberTheReal')} style={{ padding: 18, gap: 10 }}>
        <Txt testID="review-prompt" style={{ fontSize: 19, lineHeight: 28, fontWeight: '500' }}>{q.prompt}</Txt>
      </Panel>

      {q.mode === 'choice' &&
        q.options.map((o, i) => {
          const isAnswer = i === q.answerIndex;
          const verdict = !answer ? undefined : isAnswer ? 'right' : answer.picked === i ? 'wrong' : undefined;
          return (
            <Btn
              key={o}
              testID={`review-option-${i}`}
              label={o}
              tone="secondary"
              {...(verdict ? { verdict } : {})}
              disabled={!!answer}
              onPress={() => grade(i === q.answerIndex, i)}
            />
          );
        })}

      {q.mode === 'recall' && !answer && !revealed && (
        <Btn
          testID="review-reveal"
          label={t('review.showTheRealTerm')}
          onPress={() => {
            responseMs.current = Date.now() - shownAt.current;
            setRevealed(true);
          }}
        />
      )}
      {q.mode === 'recall' && revealed && !answer && (
        <View style={{ gap: 10 }}>
          <Panel title={t('review.theRealTerm')}>
            <Txt testID="review-term" style={{ fontSize: 20, fontWeight: '600' }}>{q.term}</Txt>
          </Panel>
          <Txt style={styles.sub}>{t('review.didYouHaveIt')}</Txt>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn testID="review-recall" label={t('review.recall')} style={{ flex: 1 }} onPress={() => grade(true, null)} />
            <Btn testID="review-forgot" label={t('review.forgot')} tone="secondary" style={{ flex: 1 }} onPress={() => grade(false, null)} />
          </View>
        </View>
      )}

      {answer && (
        <View style={{ gap: 10 }}>
          <Panel>
            <Txt testID="review-feedback" style={{ fontWeight: '600', color: answer.correct ? C.goodText : C.badText }}>{answer.correct ? t('review.right') : t('review.notThisTime')}</Txt>
            <Txt testID="review-reveal-term">{t('review.theRealTerm2', { term: q.term })}</Txt>
          </Panel>
          <Btn testID="review-next" label={index + 1 >= cards.length ? t('review.finish') : t('review.nextCard')} onPress={next} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sub: { fontSize: 14, color: C.sub },
});
