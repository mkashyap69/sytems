// A Fast-Track Gate: a short quiz that can test you out of a chapter or a whole world. Pass and the chapters are marked
// tested out (capstones stay open to play); miss and only the ideas you missed are sent back to review.
import type { Gate } from '@stackopolis/content-schema';
import { evaluateGate, type GateAnswer } from '@stackopolis/dojo/gate';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { randomUuid } from '../../platform/uuid';
import { getWorld, useContent } from '../level/content';
import { built, curriculum, record } from '../progress';
import { Btn, Panel, Txt } from '../ui/kit';
import { DojoHeader, DojoShell, DoorBar } from '../dojo/ui';
import { C } from '../ui/theme';
import { GateQuestionView } from './GateQuestion';
import { chaptersCovered, testOutEvents } from './gates';
import { t } from '../i18n';

const LEVEL_CONCEPTS = Object.fromEntries(Object.entries(built.levelInfo).map(([id, l]) => [id, l.concepts]));

export function GateScreen({ id }: { id: string }) {
  const full = useContent();
  const router = useRouter();
  if (!full) return <DojoShell testID="gate-loading"><View /></DojoShell>;
  const gate = full.gate[id];
  if (!gate)
    return (
      <DojoShell testID="gate-missing">
        <Txt>{t('practice.gateScreen.thereIsNoGateCalled', { id })}</Txt>
        <Btn label={t('practice.gateScreen.backToThePath')} onPress={() => router.dismissTo('/path')} />
      </DojoShell>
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

  const leave = () => router.dismissTo('/path');
  if (result) {
    return (
      <DojoShell testID="gate-result" header={<DojoHeader title={gate.title} subtitle={t('practice.gateScreen.fastTrackGate')} onClose={leave} closeTestID="gate-close" closeLabel={t('practice.gateScreen.leave')} />}>
        <Txt testID="gate-verdict" accessibilityRole="header" style={{ fontSize: 28, fontWeight: '600', letterSpacing: -0.5, color: result.passed ? C.goodText : C.badText }}>{result.passed ? t('practice.gateScreen.testedOut') : t('practice.gateScreen.notThisTime')}</Txt>
        <Txt testID="gate-feedback" style={{ lineHeight: 24, color: C.sub }}>{result.feedback}</Txt>
        {result.passed && (
          <Panel testID="gate-chapters" title={t('practice.gateScreen.markedAsTestedOut')}>
            {chapters.map((c) => (
              <Txt key={c.chapterId}>{getWorld(c.worldId)?.chapters.find((x) => x.id === c.chapterId)?.title ?? c.chapterId}</Txt>
            ))}
            <Txt style={{ color: C.muted, fontSize: 13, lineHeight: 20 }}>{t('practice.gateScreen.capstoneLevelsStillNeedTo')}</Txt>
          </Panel>
        )}
        {result.reviewConceptIds.length > 0 && (
          <Panel testID="gate-review" title={result.passed ? t('practice.gateScreen.ideasToLookAtAgain') : t('practice.gateScreen.ideasToLearnFirst')}>
            {result.reviewConceptIds.map((c) => (
              <Txt key={c}>{concepts(c)}</Txt>
            ))}
          </Panel>
        )}
        {gate.questions
          .filter((q) => result.missedIds.includes(q.id))
          .map((q) => (
            <Panel key={q.id} testID={`gate-missed-${q.id}`}>
              <Txt style={{ fontWeight: '600' }}>{q.kind === 'trueFalse' ? q.statement : q.prompt}</Txt>
              <Txt style={{ color: C.sub, lineHeight: 22, fontSize: 14 }}>{q.explanation}</Txt>
            </Panel>
          ))}
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn testID="gate-done" label={t('practice.gateScreen.backToThePath')} onPress={leave} />
          {!result.passed && <Btn testID="gate-again" tone="secondary" label={t('practice.gateScreen.tryAgain')} onPress={again} />}
        </View>
      </DojoShell>
    );
  }

  const q = gate.questions[index]!;
  const header = (
    <DojoHeader title={gate.title} subtitle={t('practice.gateScreen.fastTrackGate')} onClose={leave} closeTestID="gate-exit" closeLabel={t('practice.gateScreen.leave')}>
      <DoorBar total={gate.questions.length} done={index} here={index} label={t('practice.gateScreen.gateProgress')} lineTestID="gate-progress" line={t('practice.gateScreen.questionOf', { v1: index + 1, length: gate.questions.length })} />
    </DojoHeader>
  );
  return (
    <DojoShell testID="gate" header={header}>
      <Txt style={{ color: C.sub, fontSize: 14, lineHeight: 21 }}>{t('practice.gateScreen.passMarkPassingSkipsExcept', { plainTitle: gate.plainTitle, passMark: Math.round(gate.passMark * 100), scope: chapters.length === 1 ? 'one' : 'world', world: worldTitle })}</Txt>
      <GateQuestionView
        key={`${attempt}:${q.id}`}
        q={q}
        onAnswer={(a) => {
          setAnswers((cur) => ({ ...cur, [q.id]: a }));
          setIndex((i) => i + 1);
        }}
      />
    </DojoShell>
  );
}
