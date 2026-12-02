// A Fast-Track Gate: a short quiz that can test you out of a chapter or a whole world. Pass and the chapters are marked
// tested out (capstones stay open to play); miss and only the ideas you missed are sent back to review.
import type { Gate } from '@stackopolis/content-schema';
import { evaluateGate, type GateAnswer } from '@stackopolis/dojo/gate';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { randomUuid } from '../../platform/uuid';
import { getWorld, useContent } from '../level/content';
import { built, curriculum, record } from '../progress';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { GateQuestionView } from './GateQuestion';
import { chaptersCovered, testOutEvents } from './gates';
import { t } from '../i18n';

const LEVEL_CONCEPTS = Object.fromEntries(Object.entries(built.levelInfo).map(([id, l]) => [id, l.concepts]));

export function GateScreen({ id }: { id: string }) {
  const full = useContent();
  const router = useRouter();
  if (!full) return <SafeAreaView style={{ flex: 1 }} testID="gate-loading" />;
  const gate = full.gate[id];
  if (!gate)
    return (
      <SafeAreaView style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }} testID="gate-missing">
        <Txt>{t('practice.gateScreen.thereIsNoGateCalled', { id })}</Txt>
        <Btn label={t('practice.gateScreen.backToThePath')} onPress={() => router.dismissTo('/path')} />
      </SafeAreaView>
    );
  return <Gate gate={gate} concepts={(c) => full.concept[c]?.title ?? c} />;
}

function Gate({ gate, concepts }: { gate: Gate; concepts: (id: string) => string }) {
  const router = useRouter();
  const [answers, setAnswers] = useState<Record<string, GateAnswer>>({});
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(() => randomUuid());
  const recorded = useRef<string | null>(null);
  const done = index >= gate.questions.length;
  const result = useMemo(() => (done ? evaluateGate(gate, answers) : null), [done, gate, answers]);
  const chapters = chaptersCovered(curriculum, gate);
  const worldTitle = getWorld(gate.world)?.title ?? gate.world;

  useEffect(() => {
    if (!result?.passed || recorded.current === attempt) return;
    recorded.current = attempt;
    for (const e of testOutEvents(curriculum, gate, LEVEL_CONCEPTS, true)) record({ id: `to:${attempt}:${e.chapterId}`, ...e });
  }, [result, gate, attempt]);

  const again = () => {
    setAnswers({});
    setIndex(0);
    setAttempt(randomUuid());
  };

  if (result) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} testID="gate-result">
        <ScrollView contentContainerStyle={{ padding: 20, gap: 14, alignItems: 'center' }}>
          <View style={{ width: '100%', maxWidth: 560, gap: 14 }}>
            <Txt testID="gate-verdict" style={{ fontSize: 28, fontWeight: '800', color: result.passed ? C.goodDark : C.badDark }}>{result.passed ? t('practice.gateScreen.testedOut') : t('practice.gateScreen.notThisTime')}</Txt>
            <Txt testID="gate-feedback" style={{ lineHeight: 24 }}>{result.feedback}</Txt>
            {result.passed && (
              <Card testID="gate-chapters">
                <Txt style={{ fontWeight: '800' }}>{t('practice.gateScreen.markedAsTestedOut')}</Txt>
                {chapters.map((c) => (
                  <Txt key={c.chapterId}>{getWorld(c.worldId)?.chapters.find((x) => x.id === c.chapterId)?.title ?? c.chapterId}</Txt>
                ))}
                <Txt style={{ color: C.sub, fontSize: 14 }}>{t('practice.gateScreen.capstoneLevelsStillNeedTo')}</Txt>
              </Card>
            )}
            {result.reviewConceptIds.length > 0 && (
              <Card testID="gate-review">
                <Txt style={{ fontWeight: '800' }}>{result.passed ? t('practice.gateScreen.ideasToLookAtAgain') : t('practice.gateScreen.ideasToLearnFirst')}</Txt>
                {result.reviewConceptIds.map((c) => (
                  <Txt key={c}>{concepts(c)}</Txt>
                ))}
              </Card>
            )}
            {gate.questions
              .filter((q) => result.missedIds.includes(q.id))
              .map((q) => (
                <Card key={q.id} testID={`gate-missed-${q.id}`}>
                  <Txt style={{ fontWeight: '700' }}>{q.kind === 'trueFalse' ? q.statement : q.prompt}</Txt>
                  <Txt style={{ color: C.sub, lineHeight: 22 }}>{q.explanation}</Txt>
                </Card>
              ))}
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <Btn testID="gate-done" tone={result.passed ? 'good' : 'primary'} label={t('practice.gateScreen.backToThePath')} onPress={() => router.dismissTo('/path')} />
              {!result.passed && <Btn testID="gate-again" tone="sand" label={t('practice.gateScreen.tryAgain')} onPress={again} />}
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const q = gate.questions[index]!;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} testID="gate">
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14, alignItems: 'center' }}>
        <View style={{ width: '100%', maxWidth: 560, gap: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Txt style={{ fontSize: 13, fontWeight: '800', color: C.sub }}>{t('practice.gateScreen.fastTrackGate')}</Txt>
            <Btn testID="gate-exit" small tone="sand" label={t('practice.gateScreen.leave')} onPress={() => router.dismissTo('/path')} />
          </View>
          <Txt style={{ fontSize: 24, fontWeight: '800' }}>{gate.title}</Txt>
          <Txt style={{ color: C.sub }}>{t('practice.gateScreen.passMarkPassingSkipsExcept', { plainTitle: gate.plainTitle, passMark: Math.round(gate.passMark * 100), scope: chapters.length === 1 ? 'one' : 'world', world: worldTitle })}</Txt>
          <Txt testID="gate-progress" style={{ fontSize: 13, fontWeight: '700', color: C.sub }}>{t('practice.gateScreen.questionOf', { v1: index + 1, length: gate.questions.length })}</Txt>
          <GateQuestionView
            key={`${attempt}:${q.id}`}
            q={q}
            onAnswer={(a) => {
              setAnswers((cur) => ({ ...cur, [q.id]: a }));
              setIndex((i) => i + 1);
            }}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
