import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { goalXp, levelProgress, streakInfo, type MasteryState } from '@stackopolis/game-core';
import { BAND_LABELS } from '@stackopolis/dojo/sevenDoors';
import { pct, readinessView } from '../features/dojo/readiness';
import { contentIndex } from '../features/level/content';
import { curriculum, record, usePlayer } from '../features/progress';
import { GOAL_CHOICES, MASTERY_LABEL, masteryCounts, masteryRows } from '../features/progress/viewModels';
import { AccountSection, RestoringBanner } from '../features/services/lazy';
import { setShareUsage, useShareUsage } from '../features/telemetry/consent';
import { Btn, Card, Txt } from '../features/ui/kit';
import { ProgressBar } from '../features/ui/ProgressBar';
import { TabScreen } from '../features/ui/TabScreen';
import { C } from '../features/ui/theme';

const MASTERY_COLOR: Record<MasteryState, string> = {
  new: C.sandDark,
  learning: C.amber,
  practiced: C.teal,
  mastered: C.good,
  'interview-ready': C.primary,
};

const CONCEPTS = Object.values(contentIndex.concept).map((c) => ({ id: c.id, title: c.title }));
const CONCEPT_IDS = CONCEPTS.map((c) => c.id);
const DRILLS = Object.values(contentIndex.drill ?? {});

export default function Profile() {
  const router = useRouter();
  const { state, now, events } = usePlayer();
  const share = useShareUsage();
  const info = streakInfo(state, now);
  const lp = levelProgress(state.xp);
  const rows = masteryRows(state, CONCEPTS);
  const ready = readinessView(state, events, CONCEPT_IDS, DRILLS);
  const counts = masteryCounts(rows);
  const levelsDone = Object.keys(state.levels).length;
  const totalLevels = curriculum.reduce((n, w) => n + w.chapters.reduce((m, c) => m + c.levels.length, 0), 0);
  return (
    <TabScreen active="profile" testID="profile">
      <Txt style={styles.h1}>Profile</Txt>
      <RestoringBanner />
      <Card>
        <Txt testID="profile-level" style={styles.big}>{`Level ${lp.level}`}</Txt>
        <Txt testID="profile-xp" style={styles.sub}>{`${state.xp} XP in total`}</Txt>
        <ProgressBar fraction={lp.xpForNext === 0 ? 0 : lp.xpIntoLevel / lp.xpForNext} color={C.primary} label="Progress to the next level" />
        <Txt style={styles.sub}>{`${lp.xpIntoLevel} of ${lp.xpForNext} XP to level ${lp.level + 1}`}</Txt>
      </Card>

      <Card testID="profile-readiness">
        <Txt style={{ fontWeight: '800' }}>Interview readiness</Txt>
        <Txt testID="readiness-overall" style={styles.big}>{`${pct(ready.overall.readiness)}: ${BAND_LABELS[ready.overall.band]}`}</Txt>
        <ProgressBar fraction={ready.overall.readiness} color={C.primary} label="Overall interview readiness" />
        <Txt style={styles.sub}>What you know, how your interviews went, and how you drill. Interview-ready starts at 80%.</Txt>
        {ready.systems.map((r) => (
          <View key={r.id} testID={`readiness-${r.id}`} style={{ gap: 4 }}>
            <Txt style={{ fontWeight: '700' }}>{`${r.name}: ${pct(r.readiness.readiness)} ready`}</Txt>
            <ProgressBar fraction={r.readiness.readiness} color={C.teal} label={`${r.name} readiness`} />
          </View>
        ))}
        <Btn testID="open-dojo-profile" small tone="sand" label="Practice in the Interview Dojo" onPress={() => router.push('/dojo')} />
      </Card>

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card style={{ flex: 1 }}>
          <Txt testID="profile-longest" style={styles.big}>{String(info.longest)}</Txt>
          <Txt style={styles.sub}>longest streak (days)</Txt>
        </Card>
        <Card style={{ flex: 1 }}>
          <Txt testID="profile-freezes" style={styles.big}>{String(state.freezes)}</Txt>
          <Txt style={styles.sub}>streak freezes (max 2)</Txt>
        </Card>
        <Card style={{ flex: 1 }}>
          <Txt testID="profile-levels" style={styles.big}>{`${levelsDone}/${totalLevels}`}</Txt>
          <Txt style={styles.sub}>levels done</Txt>
        </Card>
      </View>

      <Card testID="profile-engagement">
        <Txt style={{ fontWeight: '800' }}>Rewards</Txt>
        <Txt testID="profile-bytes" style={styles.sub}>{`${state.bytes} Bytes to spend`}</Txt>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn testID="open-achievements" small label="Achievements" onPress={() => router.push('/achievements')} />
          <Btn testID="open-shop" small tone="sand" label="Shop" onPress={() => router.push('/shop')} />
        </View>
      </Card>

      <Card testID="profile-community">
        <Txt style={{ fontWeight: '800' }}>Community and account</Txt>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn testID="open-community-profile" small label="Community" onPress={() => router.push('/community')} />
          <Btn testID="open-plans" small tone="sand" label="Plans" onPress={() => router.push('/plans')} />
          <Btn testID="open-your-data" small tone="sand" label="Your data" onPress={() => router.push('/your-data')} />
        </View>
      </Card>

      <Card>
        <Txt style={{ fontWeight: '800' }}>Daily goal</Txt>
        <Txt testID="goal-current" style={styles.sub}>
          {`${GOAL_CHOICES.find((g) => g.minutes === state.settings.dailyGoalMinutes)?.label ?? 'Custom'}: ${state.settings.dailyGoalMinutes} minutes, ${goalXp(state.settings.dailyGoalMinutes)} XP a day`}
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

      <Card>
        <Txt style={{ fontWeight: '800' }}>Privacy</Txt>
        <Txt style={styles.sub}>Anonymous usage data tells us which steps are confusing. It never includes your email or anything you type.</Txt>
        <Btn
          testID="analytics-toggle"
          small
          tone={share ? 'good' : 'sand'}
          label={`Share anonymous usage data: ${share ? 'On' : 'Off'}`}
          selected={share}
          onPress={() => setShareUsage(!share)}
          accessibilityHint="Turns anonymous usage data on or off"
        />
      </Card>

      <Card>
        <Txt style={{ fontWeight: '800' }}>What you know</Txt>
        <Txt testID="mastery-summary" style={styles.sub}>
          {(['learning', 'practiced', 'mastered', 'interview-ready'] as const).map((m) => `${counts[m]} ${MASTERY_LABEL[m].toLowerCase()}`).join(', ')}
          {`, ${counts.new} new`}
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
