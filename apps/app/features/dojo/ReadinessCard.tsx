// Profile's interview readiness card. Lives in the practice chunk (with the Dojo) so the readiness maths and Seven Doors
// labels are not shared between two chunks and hoisted into the first-paint bundle.
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { BAND_LABELS } from '@stackopolis/dojo/sevenDoors';
import { contentIndex } from '../level/content';
import { usePlayer } from '../progress';
import { Btn, Card, Mono, Txt } from '../ui/kit';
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
    <Card testID="profile-readiness" style={{ gap: 12, padding: 16, borderRadius: 16 }}>
      <Txt style={{ fontSize: 13, color: C.muted }}>{t('practice.readinessCard.interviewReadiness')}</Txt>
      <Mono testID="readiness-overall" style={{ fontSize: 44, letterSpacing: -1.3, lineHeight: 48 }}>
        {pct(ready.overall.readiness)}
        <Txt style={{ fontSize: 16, color: C.sub }}>{`: ${BAND_LABELS[ready.overall.band]}`}</Txt>
      </Mono>
      <ProgressBar fraction={ready.overall.readiness} color={C.ink} label={t('practice.readinessCard.overallInterviewReadiness')} />
      <Txt style={{ fontSize: 13, color: C.muted }}>{t('practice.readinessCard.whatYouKnowHowYour')}</Txt>
      <View style={{ gap: 10 }}>
        {ready.systems.map((r) => (
          <View key={r.id} testID={`readiness-${r.id}`} style={{ gap: 5 }}>
            <Txt style={{ fontSize: 13 }}>{t('practice.readinessCard.ready', { name: r.name, v2: pct(r.readiness.readiness) })}</Txt>
            <ProgressBar fraction={r.readiness.readiness} color={r.readiness.readiness >= 0.6 ? C.ink : C.muted} label={t('practice.readinessCard.readiness', { name: r.name })} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Btn testID="open-sprint-profile" small tone="sand" label={t('practice.readinessCard.sprint')} onPress={() => router.push('/sprint')} />
        <Btn testID="open-dojo-profile" small tone="sand" label={t('practice.readinessCard.practiceInTheInterviewDojo')} onPress={() => router.push('/dojo')} />
      </View>
    </Card>
  );
}
