// The Interview Dojo tab: readiness, the Sprint, the Seven Doors drills, the Estimation Gym and mock interviews with Wren.
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { BAND_LABELS } from '@stackopolis/dojo/sevenDoors';
import { contentIndex, useContent } from '../level/content';
import { curriculum, usePlayer } from '../progress';
import { Btn, Mono, Panel, Txt } from '../ui/kit';
import { TabScreen } from '../ui/TabScreen';
import { bestScore, pct, readinessView } from './readiness';
import { capstoneOfDrill, DOOR_NAMES } from './interviewFlow';
import { Tag } from './ui';
import { dojoLock, expeditionRows, regularDrills, type ExpeditionRow } from './unlock';
import { worldNames } from './ExpeditionGuard';
import { useExpeditionAccess } from './useExpeditionAccess';
import { t } from '../i18n';
import { C } from '../ui/theme';

const CONCEPT_IDS = contentIndex.conceptIds;
const DRILLS = Object.values(contentIndex.drill ?? {});

export function DojoHome() {
  const router = useRouter();
  const full = useContent();
  const { state, events } = usePlayer();
  const ready = readinessView(state, events, CONCEPT_IDS, DRILLS);
  const drills = full ? regularDrills(Object.values(full.dojoDrill)) : [];
  const expeditions = expeditionRows(DRILLS, curriculum, state);
  const access = useExpeditionAccess(expeditions.some((e) => e.unlocked));
  const lock = dojoLock(curriculum, state);
  const gyms = full ? Object.values(full.estimationDrill) : [];
  if (!lock.open) {
    const after = contentIndex.world[lock.worldId]?.title ?? lock.worldId.toUpperCase();
    return (
      <TabScreen active="dojo" testID="dojo-home">
        <View style={{ gap: 4 }}>
          <Txt accessibilityRole="header" style={{ fontSize: 28, fontWeight: '600', letterSpacing: -0.5 }}>{t('practice.dojoHome.interviewDojo')}</Txt>
        </View>
        <Panel title={t('practice.dojoLock.title')} testID="dojo-locked">
          <Txt style={{ fontSize: 20, fontWeight: '600', letterSpacing: -0.3 }}>{t('practice.dojoLock.opensAfter', { world: after })}</Txt>
          <Txt style={{ fontSize: 14, color: C.sub, lineHeight: 21 }}>{t('practice.dojoLock.body')}</Txt>
          <Mono testID="dojo-locked-progress" style={{ fontSize: 13, color: C.muted }}>{t('practice.dojoLock.progress', { done: lock.done, total: lock.total })}</Mono>
          <Btn testID="dojo-locked-path" label={t('practice.dojoLock.goToPath')} onPress={() => router.push('/path')} style={{ alignSelf: 'flex-start' }} />
        </Panel>
      </TabScreen>
    );
  }
  return (
    <TabScreen active="dojo" testID="dojo-home">
      <View style={{ gap: 4 }}>
        <Txt accessibilityRole="header" style={{ fontSize: 28, fontWeight: '600', letterSpacing: -0.5 }}>{t('practice.dojoHome.interviewDojo')}</Txt>
        <Txt style={{ color: C.sub, fontSize: 14, lineHeight: 21 }}>{t('practice.dojoHome.aRealInterviewHappensOn')}</Txt>
      </View>

      <Panel title={t('practice.dojoHome.yourReadiness')} testID="dojo-readiness">
        <Mono testID="dojo-readiness-overall" style={{ fontSize: 15, color: C.sub }}>
          <Mono style={{ fontSize: 34, color: C.ink, letterSpacing: -1 }}>{pct(ready.overall.readiness)}</Mono>
          {`: ${BAND_LABELS[ready.overall.band]}`}
        </Mono>
        <Txt style={{ fontSize: 14, color: C.sub }}>{t('practice.dojoHome.countsWhatYouKnowYour')}</Txt>
      </Panel>

      <Panel title={t('practice.dojoHome.sprint')} testID="dojo-sprint-card">
        <Txt style={{ fontSize: 14, color: C.sub, lineHeight: 21 }}>{t('practice.dojoHome.sprintHelp')}</Txt>
        <Btn testID="dojo-sprint" tone="secondary" small label={t('practice.dojoHome.sprint')} onPress={() => router.push('/sprint')} style={{ alignSelf: 'flex-start' }} />
      </Panel>

      <Panel title={t('practice.dojoHome.theSevenDoors')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {DOOR_NAMES.map((d, i) => (
            <Tag key={d} label={`${i + 1}. ${d}`} />
          ))}
        </View>
        <Txt style={{ fontSize: 14, color: C.sub, lineHeight: 21 }}>{t('practice.dojoHome.everySystemDesignInterviewWalk')}</Txt>
      </Panel>

      {!full && <Txt testID="dojo-loading" style={{ color: C.sub }}>{t('practice.dojoHome.settingUpTheBoard')}</Txt>}

      {drills.length > 0 && <Txt style={{ fontWeight: '600', fontSize: 18, letterSpacing: -0.3 }}>{t('practice.dojoHome.sevenDoorsDrills')}</Txt>}
      {drills.map((d) => {
        const score = readyOf(ready, d.id);
        const drillBest = bestScore(events, 'drill', d.id);
        const aiBest = bestScore(events, 'ai', capstoneOfDrill(d.id));
        return (
          <Panel key={d.id} title={t('practice.dojoHome.drill')} testID={`dojo-drill-card-${d.id}`}>
            <Txt style={{ fontWeight: '600', fontSize: 18 }}>{d.system}</Txt>
            <Txt style={{ fontSize: 14, color: C.sub }}>{d.plainSystem}</Txt>
            <Txt testID={`dojo-best-${d.id}`} style={{ fontSize: 13, color: C.muted }}>
              {[drillBest !== null ? `Best drill: ${pct(drillBest)}.` : null, aiBest !== null ? `Best mock interview: ${pct(aiBest)}.` : null].filter(Boolean).join(' ') || t('practice.dojoHome.notTriedYet')}
            </Txt>
            {score !== null && <Txt style={{ fontSize: 13, color: C.muted }}>{t('practice.dojoHome.yourReadinessOnThisSystem', { v1: pct(score) })}</Txt>}
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <Btn testID={`dojo-drill-${d.id}`} small label={t('practice.dojoHome.startTheDrill')} onPress={() => router.push(`/dojo/drill/${d.id}`)} />
              <Btn testID={`dojo-ai-${capstoneOfDrill(d.id)}`} small tone="secondary" label={t('practice.dojoHome.mockInterviewWithWren')} onPress={() => router.push(`/dojo/interview/${capstoneOfDrill(d.id)}`)} />
            </View>
          </Panel>
        );
      })}

      {expeditions.length > 0 && (
        <View testID="dojo-expeditions" style={{ gap: 16 }}>
          <Txt style={{ fontWeight: '600', fontSize: 18, letterSpacing: -0.3 }}>{t('practice.expedition.sectionTitle')}</Txt>
          <Txt style={{ fontSize: 14, color: C.sub, lineHeight: 21 }}>{t('practice.expedition.sectionHelp')}</Txt>
          {expeditions.map((e) => (
            <ExpeditionCard key={e.id} row={e} access={access} onStart={() => router.push(`/dojo/drill/${e.id}`)} onPlans={() => router.push(access === 'sign-in' ? '/profile' : '/plans')} />
          ))}
        </View>
      )}

      {gyms.length > 0 && <Txt style={{ fontWeight: '600', fontSize: 18, letterSpacing: -0.3 }}>{t('practice.dojoHome.estimationGym')}</Txt>}
      {gyms.map((g) => (
        <Panel key={g.id} title={t('practice.dojoHome.gym')} testID={`dojo-gym-card-${g.id}`}>
          <Txt style={{ fontWeight: '600', fontSize: 18 }}>{g.title}</Txt>
          <Txt style={{ fontSize: 14, color: C.sub }}>{t('practice.dojoHome.quickSumsGradedOnOrder', { plainTitle: g.plainTitle, length: g.items.length })}</Txt>
          <Btn testID={`dojo-gym-${g.id}`} small tone="secondary" label={t('practice.dojoHome.openTheGym')} onPress={() => router.push(`/dojo/gym/${g.id}`)} style={{ alignSelf: 'flex-start' }} />
        </Panel>
      ))}
    </TabScreen>
  );
}

const readyOf = (r: ReturnType<typeof readinessView>, id: string): number | null => {
  const s = r.systems.find((x) => x.id === id);
  return s && (s.readiness.parts.interviews !== undefined || s.readiness.parts.drills !== undefined) ? s.readiness.readiness : null;
};

function ExpeditionCard({ row, access, onStart, onPlans }: { row: ExpeditionRow; access: ReturnType<typeof useExpeditionAccess>; onStart: () => void; onPlans: () => void }) {
  const finale = row.number === 21;
  return (
    <Panel title={finale ? t('practice.expedition.launchDay') : t('practice.expedition.number', { n: row.number })} testID={`dojo-expedition-${row.id}`}>
      <Txt style={{ fontWeight: '600', fontSize: 18 }}>{row.title}</Txt>
      {!row.unlocked ? (
        <>
          <Txt testID={`dojo-expedition-lock-${row.id}`} style={{ fontSize: 14, color: C.sub }}>{t('practice.expedition.opensAfter', { worlds: worldNames(row.missing) })}</Txt>
          <Btn testID={`dojo-expedition-start-${row.id}`} small tone="secondary" disabled label={t('practice.expedition.locked')} onPress={onStart} style={{ alignSelf: 'flex-start' }} />
        </>
      ) : access === 'allowed' ? (
        <Btn testID={`dojo-expedition-start-${row.id}`} small label={t('practice.expedition.start')} onPress={onStart} style={{ alignSelf: 'flex-start' }} />
      ) : (
        <>
          <Txt testID={`dojo-expedition-pro-${row.id}`} style={{ fontSize: 14, color: C.sub }}>{access === 'checking' ? t('practice.expedition.checking') : access === 'sign-in' ? t('practice.expedition.signIn') : access === 'offline' ? t('practice.expedition.offline') : t('practice.expedition.proBody')}</Txt>
          {access !== 'checking' && access !== 'offline' && <Btn testID={`dojo-expedition-plans-${row.id}`} small tone="secondary" label={access === 'sign-in' ? t('sprint.goToProfile') : t('sprint.seePlans')} onPress={onPlans} style={{ alignSelf: 'flex-start' }} />}
        </>
      )}
    </Panel>
  );
}
