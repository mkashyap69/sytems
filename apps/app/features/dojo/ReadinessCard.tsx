// Profile's interview readiness card. Lives in the practice chunk (with the Dojo) so the readiness maths and Seven Doors
// labels are not shared between two chunks and hoisted into the first-paint bundle.
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { BAND_LABELS } from '@stackopolis/dojo/sevenDoors';
import { contentIndex } from '../level/content';
import { usePlayer } from '../progress';
import { Btn, Card, Txt } from '../ui/kit';
import { ProgressBar } from '../ui/ProgressBar';
import { C } from '../ui/theme';
import { pct, readinessView } from './readiness';
import { t } from '../i18n';

const CONCEPT_IDS = contentIndex.conceptIds;
const DRILLS = Object.values(contentIndex.drill ?? {});

export function ReadinessCard() {
  const router = useRouter();
  const { state, events } = usePlayer();
  const ready = readinessView(state, events, CONCEPT_IDS, DRILLS);
  return (
    <Card testID="profile-readiness">
      <Txt style={{ fontWeight: '800' }}>{t('practice.readinessCard.interviewReadiness')}</Txt>
      <Txt testID="readiness-overall" style={{ fontSize: 26, fontWeight: '800' }}>{`${pct(ready.overall.readiness)}: ${BAND_LABELS[ready.overall.band]}`}</Txt>
      <ProgressBar fraction={ready.overall.readiness} color={C.primary} label={t('practice.readinessCard.overallInterviewReadiness')} />
      <Txt style={{ fontSize: 14, color: C.sub }}>{t('practice.readinessCard.whatYouKnowHowYour')}</Txt>
      {ready.systems.map((r) => (
        <View key={r.id} testID={`readiness-${r.id}`} style={{ gap: 4 }}>
          <Txt style={{ fontWeight: '700' }}>{t('practice.readinessCard.ready', { name: r.name, v2: pct(r.readiness.readiness) })}</Txt>
          <ProgressBar fraction={r.readiness.readiness} color={C.teal} label={t('practice.readinessCard.readiness', { name: r.name })} />
        </View>
      ))}
      <Btn testID="open-sprint-profile" small tone="sand" label={t('practice.readinessCard.sprint')} onPress={() => router.push('/sprint')} />
      <Btn testID="open-dojo-profile" small tone="sand" label={t('practice.readinessCard.practiceInTheInterviewDojo')} onPress={() => router.push('/dojo')} />
    </Card>
  );
}
