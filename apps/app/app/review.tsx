import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { morningRounds, XP_PER_REVIEW, type CardState } from '@stackopolis/game-core';
import { contentIndex, getConcept, useContent } from '../features/level/content';
import { built, progress, record, usePlayer } from '../features/progress';
import { buildQuestion, gradeAnswer, siblingsFor, type Question } from '../features/review/question';
import { syncSoon } from '../features/services/loader';
import { telemetry } from '../features/telemetry';
import { Btn, Card, Txt } from '../features/ui/kit';
import { ProgressBar } from '../features/ui/ProgressBar';
import { TabScreen } from '../features/ui/TabScreen';
import { C } from '../features/ui/theme';

const ALL_CONCEPT_IDS = Object.keys(contentIndex.concept).sort();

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
    <TabScreen active="review" testID="review">
      <Txt style={styles.h1}>Morning Rounds</Txt>
      {!round ? null : round.cards.length === 0 ? (
        <Card testID="review-empty">
          <Txt style={{ fontWeight: '700' }}>Nothing to review. Come back tomorrow.</Txt>
          <Txt style={styles.sub}>Cards from the levels you finish come back after a day, then after longer gaps.</Txt>
        </Card>
      ) : (
        <Rounds roundId={round.id} cards={round.cards} />
      )}
    </TabScreen>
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
        <Txt style={{ fontSize: 20, fontWeight: '800' }}>Rounds done</Txt>
        <Txt style={styles.sub}>{`${cards.length} ${cards.length === 1 ? 'card' : 'cards'} reviewed, +${cards.length * XP_PER_REVIEW} XP`}</Txt>
        <Btn testID="review-home" label="Back home" tone="good" onPress={() => router.replace('/')} />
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
    <View style={{ gap: 12 }} testID="review-card" accessibilityLabel={`Card ${index + 1} of ${cards.length}`}>
      <ProgressBar fraction={index / cards.length} label="Round progress" />
      <Txt testID="review-count" style={styles.sub}>{`Card ${index + 1} of ${cards.length}`}</Txt>
      <Card>
        <Txt style={styles.sub}>{q.mode === 'choice' ? 'Which idea is this?' : 'Do you remember the real term for this?'}</Txt>
        <Txt testID="review-prompt" style={{ fontSize: 19, lineHeight: 27, fontWeight: '600' }}>{q.prompt}</Txt>
      </Card>

      {q.mode === 'choice' &&
        q.options.map((o, i) => {
          const isAnswer = i === q.answerIndex;
          const tone = !answer ? 'sand' : isAnswer ? 'good' : answer.picked === i ? 'dark' : 'sand';
          return (
            <Btn
              key={o}
              testID={`review-option-${i}`}
              label={o}
              tone={tone}
              disabled={!!answer}
              onPress={() => grade(i === q.answerIndex, i)}
            />
          );
        })}

      {q.mode === 'recall' && !answer && !revealed && (
        <Btn
          testID="review-reveal"
          label="Show the real term"
          onPress={() => {
            responseMs.current = Date.now() - shownAt.current;
            setRevealed(true);
          }}
        />
      )}
      {q.mode === 'recall' && revealed && !answer && (
        <View style={{ gap: 10 }}>
          <Card style={{ backgroundColor: '#EEF3FF' }}>
            <Txt style={styles.sub}>The real term</Txt>
            <Txt testID="review-term" style={{ fontSize: 20, fontWeight: '800' }}>{q.term}</Txt>
          </Card>
          <Txt style={styles.sub}>Did you have it?</Txt>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn testID="review-recall" label="Recall" tone="good" style={{ flex: 1 }} onPress={() => grade(true, null)} />
            <Btn testID="review-forgot" label="Forgot" tone="sand" style={{ flex: 1 }} onPress={() => grade(false, null)} />
          </View>
        </View>
      )}

      {answer && (
        <View style={{ gap: 10 }}>
          <Card style={{ backgroundColor: answer.correct ? '#E6F6EC' : '#FDE4E1' }}>
            <Txt testID="review-feedback" style={{ fontWeight: '800' }}>{answer.correct ? 'Right' : 'Not this time'}</Txt>
            <Txt testID="review-reveal-term">{`The real term: ${q.term}`}</Txt>
          </Card>
          <Btn testID="review-next" label={index + 1 >= cards.length ? 'Finish' : 'Next card'} onPress={next} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 30, fontWeight: '800' },
  sub: { fontSize: 14, color: C.sub },
});
