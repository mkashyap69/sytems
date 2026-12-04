import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { goalXp, levelProgress, streakInfo, type MasteryState } from '@stackopolis/game-core/core';
import { LazyReadinessCard } from '../features/practice/lazy';
import { contentIndex, useContent } from '../features/level/content';
import { curriculum, record, usePlayer } from '../features/progress';
import { GOAL_CHOICES, MASTERY_LABEL, masteryCounts, masteryRows } from '../features/progress/viewModels';
import { AccountSection, RestoringBanner } from '../features/services/lazy';
import { setShareUsage, useShareUsage } from '../features/telemetry/consent';
import { Btn, Card, Mono, PipMark, Stat, Txt } from '../features/ui/kit';
import { ProgressBar } from '../features/ui/ProgressBar';
import { TabScreen } from '../features/ui/TabScreen';
import { C } from '../features/ui/theme';
import { t } from '../features/i18n';
import { LanguageCard } from '../features/i18n/LanguageCard';
import '../generated/i18n/ns/profile';

const MASTERY_COLOR: Record<MasteryState, string> = {
  new: C.inactive,
  learning: C.amber,
  practiced: C.write,
  mastered: C.goodText,
  'interview-ready': C.ink,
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
      <View style={styles.head}>
        <PipMark size={52} />
        <View style={{ flex: 1, gap: 3 }}>
          <Txt style={styles.h1}>{t('profile.profile')}</Txt>
          <Txt testID="profile-xp" style={styles.meta}>{t('profile.xpInTotal', { xp: state.xp })}</Txt>
        </View>
      </View>
      <RestoringBanner />

      <LazyReadinessCard />

      <Card>
        <View style={styles.between}>
          <Txt testID="profile-level" style={styles.big}>{t('profile.level', { level: lp.level })}</Txt>
          <Mono style={{ fontSize: 12, color: C.muted }}>{t('profile.ofXpToLevel', { xpIntoLevel: lp.xpIntoLevel, xpForNext: lp.xpForNext, v3: lp.level + 1 })}</Mono>
        </View>
        <ProgressBar fraction={lp.xpForNext === 0 ? 0 : lp.xpIntoLevel / lp.xpForNext} color={C.ink} label={t('profile.progressToTheNextLevel')} />
      </Card>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Stat valueTestID="profile-longest" label={t('profile.longestStreakDays')} value={String(info.longest)} />
        <Stat valueTestID="profile-freezes" label={t('profile.streakFreezesMax2')} value={String(state.freezes)} />
        <Stat valueTestID="profile-levels" label={t('profile.levelsDone')} value={`${levelsDone}/${totalLevels}`} />
      </View>

      <Card testID="profile-engagement">
        <Txt style={{ fontWeight: '600' }}>{t('profile.rewards')}</Txt>
        <Mono testID="profile-bytes" style={styles.sub}>{t('profile.bytesToSpend', { bytes: state.bytes })}</Mono>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn testID="open-achievements" small label={t('profile.achievements')} onPress={() => router.push('/achievements')} />
          <Btn testID="open-shop" small tone="sand" label={t('profile.shop')} onPress={() => router.push('/shop')} />
          <Btn testID="open-leagues-profile" small tone="sand" label={t('profile.leagues')} onPress={() => router.push('/leagues')} />
        </View>
      </Card>

      <Card testID="profile-community">
        <Txt style={{ fontWeight: '600' }}>{t('profile.communityAndAccount')}</Txt>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn testID="open-community-profile" small label={t('profile.community')} onPress={() => router.push('/community')} />
          <Btn testID="open-plans" small tone="sand" label={t('profile.plans')} onPress={() => router.push('/plans')} />
          <Btn testID="open-your-data" small tone="sand" label={t('profile.yourData')} onPress={() => router.push('/your-data')} />
        </View>
      </Card>

      <Card>
        <Txt style={{ fontWeight: '600' }}>{t('profile.dailyGoal')}</Txt>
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
        <Txt style={{ fontWeight: '600' }}>{t('profile.privacy')}</Txt>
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
        <Txt style={{ fontWeight: '600' }}>{t('profile.whatYouKnow')}</Txt>
        <Txt testID="mastery-summary" style={styles.sub}>
          {t('profile.masterySummary', { learning: counts.learning, practiced: counts.practiced, mastered: counts.mastered, ready: counts['interview-ready'], new: counts.new })}
        </Txt>
        {rows.map((r) => (
          <View key={r.conceptId} style={styles.mrow} testID={`mastery-${r.conceptId}`}>
            <View style={[styles.dot, { backgroundColor: MASTERY_COLOR[r.state] }]} />
            <Txt style={{ flex: 1 }}>{r.title}</Txt>
            <Txt style={{ fontSize: 13, color: C.sub }}>{MASTERY_LABEL[r.state]}</Txt>
          </View>
        ))}
      </Card>
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  h1: { fontSize: 20, fontWeight: '600', letterSpacing: -0.4 },
  meta: { fontSize: 13, color: C.muted },
  big: { fontSize: 17, fontWeight: '600' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  sub: { fontSize: 14, color: C.sub },
  mrow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.line },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
