import { Redirect, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { cyclePref, useGraphicsState } from '../features/city/graphics';
import { FIRST_LEVEL_ID, getLevelTitle, loadContent } from '../features/level/content';
import { curriculum, neverTestedOut, usePlayer } from '../features/progress';
import { homeSummary } from '../features/progress/viewModels';
import { SESSION_SECONDS, formatTimer, useSessionRemaining } from '../features/session/session';
import { ReminderBanner, RestoringBanner } from '../features/services/lazy';
import { Btn, Card, Chip, ListRow, Mono, PipMark, SectionLabel, Txt } from '../features/ui/kit';
import { MiniDiagram } from '../features/ui/MiniDiagram';
import { ProgressBar } from '../features/ui/ProgressBar';
import { TabScreen } from '../features/ui/TabScreen';
import { Path, Svg } from '../features/ui/svg';
import { C } from '../features/ui/theme';
import { t } from '../features/i18n';
import '../generated/i18n/ns/home';

export default function Home() {
  const router = useRouter();
  const remaining = useSessionRemaining();
  const { pref } = useGraphicsState();
  const { state, now, ready } = usePlayer();
  // After first paint, fetch the level content so Start session opens instantly.
  useEffect(() => {
    void loadContent();
  }, []);
  // Wait for saved progress, then send first-time players to onboarding.
  if (ready && !state.settings.onboarded) return <Redirect href="/onboarding" />;
  const h = homeSummary(curriculum, state, now, neverTestedOut);
  const next = h.nextLevelId;
  const nextTitle = next ? getLevelTitle(next) : undefined;
  return (
    <TabScreen active="home" testID="home">
      <View style={styles.header}>
        <PipMark size={36} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt style={styles.sub}>{t('home.learnSystemDesignByRunning')}</Txt>
          <Txt style={styles.title}>{t('home.stackopolis')}</Txt>
        </View>
      </View>

      <RestoringBanner />
      <ReminderBanner />

      <View style={styles.pills}>
        <View style={[styles.pill, h.repair ? { borderColor: C.amber } : null]}>
          <Svg width={14} height={14} viewBox="0 0 14 14">
            <Path d="M7 1 C9 4 11 5.5 11 8.5 A4 4 0 0 1 3 8.5 C3 6.5 4.5 5.5 5 4 C6 5.5 7 5 7 1 Z" fill={C.amber} />
          </Svg>
          <Mono testID="streak" style={styles.pillText} accessibilityLabel={t('home.streakDays', { streak: h.streak })}>{String(h.streak)}</Mono>
          <Txt style={styles.pillUnit}>{t('home.dayStreak')}</Txt>
        </View>
        <View style={styles.pill}>
          <Mono testID="player-level" style={styles.pillText}>{t('home.level', { level: h.level })}</Mono>
        </View>
        <View style={styles.pill}>
          <Mono testID="xp-total" style={styles.pillText}>{`${h.xp} XP`}</Mono>
        </View>
      </View>
      {h.repair && (
        <Txt testID="streak-at-risk" style={styles.risk}>
          {t('home.atRiskEarnXpToday', { xpNeeded: h.repair.xpNeeded })}
        </Txt>
      )}
      {!h.repair && h.notDoneToday && <Txt testID="streak-nudge" style={styles.small}>{t('home.todayIsNotDoneYet')}</Txt>}
      <ProgressBar fraction={h.xpForNext === 0 ? 0 : h.xpIntoLevel / h.xpForNext} label={t('home.progressToTheNextLevel')} />

      <View style={{ gap: 8 }}>
        <View style={styles.between}>
          <SectionLabel>{t('home.todaySGoal')}</SectionLabel>
          <Mono testID="goal-text" style={{ fontSize: 12 }}>
            {h.todayDone ? t('home.goalMetXpToday', { todayXp: h.todayXp }) : t('home.ofXp', { v1: Math.min(h.todayXp, h.goalXp), goalXp: h.goalXp })}
          </Mono>
        </View>
        <ProgressBar testID="goal-bar" fraction={h.goalFraction} label={t('home.todaySGoal')} />
      </View>

      <View style={styles.continueCard}>
        <MiniDiagram />
        <View style={{ padding: 16, gap: 12 }}>
          <View style={{ gap: 6, alignItems: 'flex-start' }}>
            <Chip testID="session-timer" label={remaining < SESSION_SECONDS ? t('home.sessionTimeLeft') : t('home.tonightSSession')} value={formatTimer(remaining)} />
            <Txt testID="next-level" style={styles.nextTitle}>{next ? t('home.next', { v1: nextTitle ?? next }) : t('home.everyLevelIsDoneReplay')}</Txt>
          </View>
          <Btn testID="start-session" label={t('home.startSession')} disabled={!ready} onPress={() => router.push(`/level/${next ?? FIRST_LEVEL_ID}`)} style={{ minHeight: 46 }} />
        </View>
      </View>

      <View testID="home-engagement">
        <SectionLabel style={{ paddingBottom: 6 }}>{t('home.alsoToday')}</SectionLabel>
        <ListRow
          testID="due-card"
          dot={C.copy}
          label={h.dueCount > 0 ? t('home.morningRoundsDue', { dueCount: h.dueCount }) : t('home.morningRoundsNothingDue')}
          onPress={() => router.replace('/review')}
        />
        <ListRow testID="open-daily" dot={C.alert} label={t('home.dailyIncident')} onPress={() => router.push('/daily')} />
        <ListRow testID="open-leagues" dot={C.queue} label={t('home.leagues')} onPress={() => router.push('/leagues')} />
        <ListRow testID="open-dojo" dot={C.write} label={t('home.interviewDojo')} onPress={() => router.push('/dojo')} />
        <ListRow testID="open-community" dot={C.read} label={t('home.community')} onPress={() => router.push('/community')} last />
      </View>

      <View style={styles.footer}>
        <Btn testID="open-town" label={t('home.town')} tone="secondary" small onPress={() => router.push('/town')} />
        <Btn testID="open-map" label={t('home.map')} tone="secondary" small onPress={() => router.push('/map')} />
        <Btn
          testID="graphics-toggle"
          label={t('home.graphics', { v1: pref === 'auto' ? 'Auto' : pref === 'high' ? 'High' : 'Low' })}
          tone="secondary"
          small
          onPress={cyclePref}
          accessibilityHint={t('home.switchesBetweenAutoHighAnd')}
        />
      </View>
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  sub: { fontSize: 12, color: C.muted },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: C.border },
  pillText: { fontSize: 13 },
  pillUnit: { fontSize: 13, color: C.muted },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  small: { fontSize: 13, color: C.muted },
  risk: { fontSize: 13, color: C.warnText, backgroundColor: C.warnBg, padding: 8, borderRadius: 8, borderWidth: 1, borderColor: C.amber },
  continueCard: { borderWidth: 1, borderColor: C.border, borderRadius: 18, backgroundColor: C.card, overflow: 'hidden' },
  nextTitle: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
});
