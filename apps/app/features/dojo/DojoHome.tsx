// The Interview Dojo: Seven Doors drills, the Estimation Gym, and mock interviews with Wren, on the whiteboard.
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { BAND_LABELS } from '@stackopolis/dojo/sevenDoors';
import { contentIndex, useContent } from '../level/content';
import { usePlayer } from '../progress';
import { BoardBtn, BoardCard, BoardScreen, Marker } from '../ui/board';
import { bestScore, pct, readinessView } from './readiness';
import { capstoneOfDrill, DOOR_NAMES } from './interviewFlow';
import { t } from '../i18n';
import { C } from '../ui/theme';

const CONCEPT_IDS = contentIndex.conceptIds;
const DRILLS = Object.values(contentIndex.drill ?? {});

export function DojoHome() {
  const router = useRouter();
  const full = useContent();
  const { state, events } = usePlayer();
  const ready = readinessView(state, events, CONCEPT_IDS, DRILLS);
  const drills = full ? Object.values(full.dojoDrill) : [];
  const gyms = full ? Object.values(full.estimationDrill) : [];
  return (
    <BoardScreen testID="dojo-home">
      <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Marker style={{ fontSize: 28, fontWeight: '600', letterSpacing: -0.5, lineHeight: 38 }}>{t('practice.dojoHome.interviewDojo')}</Marker>
          <BoardBtn testID="dojo-back" small pen="ink" label={t('practice.dojoHome.backToTown')} onPress={() => router.dismissTo('/')} />
        </View>
        <Marker style={{ color: C.sub }}>
          {t('practice.dojoHome.aRealInterviewHappensOn')}
        </Marker>
        <BoardCard title={t('practice.dojoHome.yourReadiness')} pen="write" testID="dojo-readiness">
          <Marker testID="dojo-readiness-overall" style={{ fontSize: 22, fontWeight: '800' }}>{`${pct(ready.overall.readiness)}: ${BAND_LABELS[ready.overall.band]}`}</Marker>
          <Marker style={{ fontSize: 14, color: C.sub }}>{t('practice.dojoHome.countsWhatYouKnowYour')}</Marker>
        </BoardCard>

        <BoardCard title={t('practice.dojoHome.sprint')} pen="alert" testID="dojo-sprint-card">
          <Marker style={{ fontSize: 14, color: C.sub }}>{t('practice.dojoHome.sprintHelp')}</Marker>
          <BoardBtn testID="dojo-sprint" pen="alert" label={t('practice.dojoHome.sprint')} onPress={() => router.push('/sprint')} />
        </BoardCard>

        <BoardCard title={t('practice.dojoHome.theSevenDoors')} pen="ink">
          <Marker>{DOOR_NAMES.map((d, i) => `${i + 1}. ${d}`).join('   ')}</Marker>
          <Marker style={{ fontSize: 14, color: C.sub }}>{t('practice.dojoHome.everySystemDesignInterviewWalk')}</Marker>
        </BoardCard>

        {!full && <Marker testID="dojo-loading">{t('practice.dojoHome.settingUpTheBoard')}</Marker>}

        {drills.length > 0 && <Marker style={{ fontWeight: '800', fontSize: 20 }}>{t('practice.dojoHome.sevenDoorsDrills')}</Marker>}
        {drills.map((d) => {
          const score = readyOf(ready, d.id);
          return (
            <BoardCard key={d.id} pen="read" title={t('practice.dojoHome.drill')} testID={`dojo-drill-card-${d.id}`}>
              <Marker style={{ fontWeight: '800', fontSize: 19 }}>{d.system}</Marker>
              <Marker style={{ fontSize: 15 }}>{d.plainSystem}</Marker>
              {(() => {
                const drillBest = bestScore(events, 'drill', d.id);
                const aiBest = bestScore(events, 'ai', capstoneOfDrill(d.id));
                return (
                  <Marker testID={`dojo-best-${d.id}`} style={{ fontSize: 14, color: C.sub }}>
                    {[drillBest !== null ? `Best drill: ${pct(drillBest)}.` : null, aiBest !== null ? `Best mock interview: ${pct(aiBest)}.` : null].filter(Boolean).join(' ') || t('practice.dojoHome.notTriedYet')}
                  </Marker>
                );
              })()}
              {score !== null && <Marker style={{ fontSize: 14, color: C.sub }}>{t('practice.dojoHome.yourReadinessOnThisSystem', { v1: pct(score) })}</Marker>}
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                <BoardBtn testID={`dojo-drill-${d.id}`} pen="read" label={t('practice.dojoHome.startTheDrill')} onPress={() => router.push(`/dojo/drill/${d.id}`)} />
                <BoardBtn testID={`dojo-ai-${capstoneOfDrill(d.id)}`} pen="write" label={t('practice.dojoHome.mockInterviewWithWren')} onPress={() => router.push(`/dojo/interview/${capstoneOfDrill(d.id)}`)} />
              </View>
            </BoardCard>
          );
        })}

        {gyms.length > 0 && <Marker style={{ fontWeight: '800', fontSize: 20 }}>{t('practice.dojoHome.estimationGym')}</Marker>}
        {gyms.map((g) => (
          <BoardCard key={g.id} pen="queue" title={t('practice.dojoHome.gym')} testID={`dojo-gym-card-${g.id}`}>
            <Marker style={{ fontWeight: '800', fontSize: 19 }}>{g.title}</Marker>
            <Marker style={{ fontSize: 15 }}>{t('practice.dojoHome.quickSumsGradedOnOrder', { plainTitle: g.plainTitle, length: g.items.length })}</Marker>
            <BoardBtn testID={`dojo-gym-${g.id}`} pen="queue" label={t('practice.dojoHome.openTheGym')} onPress={() => router.push(`/dojo/gym/${g.id}`)} />
          </BoardCard>
        ))}
      </ScrollView>
    </BoardScreen>
  );
}

const readyOf = (r: ReturnType<typeof readinessView>, id: string): number | null => {
  const s = r.systems.find((x) => x.id === id);
  return s && (s.readiness.parts.interviews !== undefined || s.readiness.parts.drills !== undefined) ? s.readiness.readiness : null;
};
