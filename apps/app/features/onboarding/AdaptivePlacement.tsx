// The onboarding placement step: 6 to 10 adaptive questions from the Fast-Track Gates, then a recommended start. Loaded on demand
// (the quiz pieces are not part of the first onboarding screen).
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { PlacementState } from '@stackopolis/dojo/placement';
import { GateQuestionView } from '../gates/GateQuestion';
import { getWorld, useContent } from '../level/content';
import { built, curriculum, record } from '../progress';
import { Btn, Card, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { buildPlan, isDone, nextAsk, respond, startOf } from './adaptive';
import { t } from '../i18n';

const LEVEL_CONCEPTS = Object.fromEntries(Object.entries(built.levelInfo).map(([id, l]) => [id, l.concepts]));
const H = ({ children }: { children: string }) => <Txt style={{ fontSize: 26, fontWeight: '800', lineHeight: 32 }}>{children}</Txt>;
const Page = ({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) => (
  <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>{children}</ScrollView>
    <View style={{ padding: 16, alignItems: 'center' }}>{footer}</View>
  </View>
);

export default function AdaptivePlacement({ onNext }: { onNext: () => void }) {
  const full = useContent();
  const plan = useMemo(() => (full ? buildPlan(curriculum, Object.values(full.gate), LEVEL_CONCEPTS) : null), [full]);
  const [state, setState] = useState<PlacementState | null>(null);
  const s = state ?? plan?.state ?? null;

  if (!full || !plan || !s) {
    return (
      <Page footer={<Btn testID="onb-next" label={t('practice.adaptivePlacement.skip')} tone="sand" onPress={onNext} />}>
        <H>{t('practice.adaptivePlacement.whereShouldYouStart')}</H>
        <Txt testID="placement-loading">{t('practice.adaptivePlacement.gettingTheQuestionsReady')}</Txt>
      </Page>
    );
  }
  if (plan.state.items.length === 0) {
    return (
      <Page footer={<Btn testID="onb-next" label={t('practice.adaptivePlacement.next')} onPress={onNext} />}>
        <H>{t('practice.adaptivePlacement.whereShouldYouStart')}</H>
        <Txt>{t('practice.adaptivePlacement.thereAreNoPlacementQuestions')}</Txt>
      </Page>
    );
  }

  if (isDone(s)) {
    const start = startOf(s)!;
    const world = getWorld(start.worldId);
    const chapter = world?.chapters.find((c) => c.id === start.chapterId);
    return (
      <Page
        footer={
          <Btn
            testID="onb-next"
            label={t('practice.adaptivePlacement.startThere')}
            onPress={() => {
              record({ name: 'onboarding-placement', type: 'PlacementCompleted', worldId: start.worldId, chapterId: start.chapterId });
              onNext();
            }}
          />
        }
      >
        <H>{t('practice.adaptivePlacement.youGotOf', { right: start.right, total: start.total })}</H>
        <Card testID="placement-result">
          <Txt style={{ color: C.sub, fontSize: 13, fontWeight: '700' }}>{t('practice.adaptivePlacement.weSuggestStartingAt')}</Txt>
          <Txt style={{ fontSize: 20, fontWeight: '800' }}>{chapter?.title ?? start.chapterId}</Txt>
          <Txt style={{ color: C.sub }}>{world?.title ?? start.worldId}</Txt>
        </Card>
        <Txt style={{ color: C.sub }}>{t('practice.adaptivePlacement.earlierLessonsStayOpenSo')}</Txt>
      </Page>
    );
  }

  const ask = nextAsk(plan, s);
  if (!ask) return null;
  const n = s.asked.length;
  return (
    <Page footer={null}>
      <Txt testID="placement-progress" style={{ fontSize: 13, fontWeight: '700', color: C.sub }}>{t('practice.adaptivePlacement.questionOfUpTo', { v1: n + 1, maxItems: s.options.maxItems })}</Txt>
      <GateQuestionView key={ask.itemId} q={ask.question} onAnswer={(a) => setState(respond(s, ask, a))} />
      <Btn testID="place-unsure" small tone="dark" label={t('practice.adaptivePlacement.notSure')} onPress={() => setState(respond(s, ask, null))} />
    </Page>
  );
}
