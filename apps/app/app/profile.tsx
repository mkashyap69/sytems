import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { goalXp, levelProgress, streakInfo, type MasteryState } from '@stackopolis/game-core/core';
import { LazyReadinessCard } from '../features/practice/lazy';
import { contentIndex, useContent } from '../features/level/content';
import { curriculum, record, usePlayer } from '../features/progress';
import { GOAL_CHOICES, MASTERY_LABEL, masteryCounts, masteryRows } from '../features/progress/viewModels';
import { AccountSection, RestoringBanner } from '../features/services/lazy';
import { setShareUsage, useShareUsage } from '../features/telemetry/consent';
import { Btn, Card, Txt } from '../features/ui/kit';
import { ProgressBar } from '../features/ui/ProgressBar';
import { TabScreen } from '../features/ui/TabScreen';
import { C } from '../features/ui/theme';
import { t } from '../features/i18n';
import { LanguageCard } from '../features/i18n/LanguageCard';
import '../generated/i18n/ns/profile';

const MASTERY_COLOR: Record<MasteryState, string> = {
  new: C.sandDark,
  learning: C.amber,
  practiced: C.teal,
  mastered: C.good,
  'interview-ready': C.primary,
};


export default function Profile() {
  const router = useRouter();
  const { state, now } = usePlayer();
  const share = useShareUsage();
  const info = streakInfo(state, now);
  const lp = levelProgress(state.xp);
  const full = useContent();
  const rows = masteryRows(state, contentIndex.conceptIds.map((id) => ({ id, title: full?.concept[id]?.title ?? id })));
  const counts = masteryCounts(rows);
  const levelsDone = Object.keys(state.levels).length;
  const totalLevels = curriculum.reduce((n, w) => n + w.chapters.reduce((m, c) => m + c.levels.length, 0), 0);
  return (
    <TabScreen active="profile" testID="profile">
      <Txt style={styles.h1}>{t('profile.profile')}</Txt>
      <RestoringBanner />
      <Card>
        <Txt testID="profile-level" style={styles.big}>{t('profile.level', { level: lp.level })}</Txt>
        <Txt testID="profile-xp" style={styles.sub}>{t('profile.xpInTotal', { xp: state.xp })}</Txt>
        <ProgressBar fraction={lp.xpForNext === 0 ? 0 : lp.xpIntoLevel / lp.xpForNext} color={C.primary} label={t('profile.progressToTheNextLevel')} />
        <Txt style={styles.sub}>{t('profile.ofXpToLevel', { xpIntoLevel: lp.xpIntoLevel, xpForNext: lp.xpForNext, v3: lp.level + 1 })}</Txt>
      </Card>

      <LazyReadinessCard />

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card style={{ flex: 1 }}>
          <Txt testID="profile-longest" style={styles.big}>{String(info.longest)}</Txt>
          <Txt style={styles.sub}>{t('profile.longestStreakDays')}</Txt>
        </Card>
        <Card style={{ flex: 1 }}>
          <Txt testID="profile-freezes" style={styles.big}>{String(state.freezes)}</Txt>
          <Txt style={styles.sub}>{t('profile.streakFreezesMax2')}</Txt>
        </Card>
        <Card style={{ flex: 1 }}>
          <Txt testID="profile-levels" style={styles.big}>{`${levelsDone}/${totalLevels}`}</Txt>
          <Txt style={styles.sub}>{t('profile.levelsDone')}</Txt>
        </Card>
      </View>

      <Card testID="profile-engagement">
        <Txt style={{ fontWeight: '800' }}>{t('profile.rewards')}</Txt>
        <Txt testID="profile-bytes" style={styles.sub}>{t('profile.bytesToSpend', { bytes: state.bytes })}</Txt>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn testID="open-achievements" small label={t('profile.achievements')} onPress={() => router.push('/achievements')} />
          <Btn testID="open-shop" small tone="sand" label={t('profile.shop')} onPress={() => router.push('/shop')} />
        </View>
      </Card>

      <Card testID="profile-community">
        <Txt style={{ fontWeight: '800' }}>{t('profile.communityAndAccount')}</Txt>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn testID="open-community-profile" small label={t('profile.community')} onPress={() => router.push('/community')} />
          <Btn testID="open-plans" small tone="sand" label={t('profile.plans')} onPress={() => router.push('/plans')} />
          <Btn testID="open-your-data" small tone="sand" label={t('profile.yourData')} onPress={() => router.push('/your-data')} />
        </View>
      </Card>

      <Card>
        <Txt style={{ fontWeight: '800' }}>{t('profile.dailyGoal')}</Txt>
        <Txt testID="goal-current" style={styles.sub}>
          {t('profile.goalSummary', { label: GOAL_CHOICES.find((g) => g.minutes === state.settings.dailyGoalMinutes)?.label ?? t('profile.custom'), minutes: state.settings.dailyGoalMinutes, xp: goalXp(state.settings.dailyGoalMinutes) })}
        </Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {GOAL_CHOICES.map((g) => (
            <Btn
              key={g.minutes}
              testID={`goal-${g.minutes}`}
              small
              label={`${g.label} ${g.detail}`}
              tone={state.settings.dailyGoalMinutes === g.minutes ? 'primary' : 'sand'}
              selected={state.settings.dailyGoalMinutes === g.minutes}
              onPress={() => {
                if (state.settings.dailyGoalMinutes !== g.minutes) record({ type: 'DailyGoalChanged', dailyGoalMinutes: g.minutes });
              }}
            />
          ))}
        </View>
      </Card>

      <AccountSection />

      <LanguageCard />

      <Card>
        <Txt style={{ fontWeight: '800' }}>{t('profile.privacy')}</Txt>
        <Txt style={styles.sub}>{t('profile.anonymousUsageDataTellsUs')}</Txt>
        <Btn
          testID="analytics-toggle"
          small
          tone={share ? 'good' : 'sand'}
          label={share ? t('profile.shareUsageOn') : t('profile.shareUsageOff')}
          selected={share}
          onPress={() => setShareUsage(!share)}
          accessibilityHint={t('profile.turnsAnonymousUsageDataOn')}
        />
      </Card>

      <Card>
        <Txt style={{ fontWeight: '800' }}>{t('profile.whatYouKnow')}</Txt>
        <Txt testID="mastery-summary" style={styles.sub}>
          {t('profile.masterySummary', { learning: counts.learning, practiced: counts.practiced, mastered: counts.mastered, ready: counts['interview-ready'], new: counts.new })}
        </Txt>
        {rows.map((r) => (
          <View key={r.conceptId} style={styles.mrow} testID={`mastery-${r.conceptId}`}>
            <View style={[styles.dot, { backgroundColor: MASTERY_COLOR[r.state] }]} />
            <Txt style={{ flex: 1 }}>{r.title}</Txt>
            <Txt style={{ fontSize: 13, fontWeight: '700', color: C.sub }}>{MASTERY_LABEL[r.state]}</Txt>
          </View>
        ))}
      </Card>
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 30, fontWeight: '800' },
  big: { fontSize: 26, fontWeight: '800' },
  sub: { fontSize: 14, color: C.sub },
  mrow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  dot: { width: 14, height: 14, borderRadius: 4 },
});
