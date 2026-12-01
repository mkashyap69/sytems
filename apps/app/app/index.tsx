import { Redirect, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { cyclePref, useGraphicsState } from '../features/city/graphics';
import { FIRST_LEVEL_ID, getLevelTitle, loadContent } from '../features/level/content';
import { curriculum, neverTestedOut, usePlayer } from '../features/progress';
import { homeSummary } from '../features/progress/viewModels';
import { SESSION_SECONDS, formatTimer, useSessionRemaining } from '../features/session/session';
import { ReminderBanner, RestoringBanner } from '../features/services/lazy';
import { BlockFace, Btn, Card, Chip, Txt } from '../features/ui/kit';
import { ProgressBar } from '../features/ui/ProgressBar';
import { TabScreen } from '../features/ui/TabScreen';
import { C } from '../features/ui/theme';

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
      <View style={styles.hero}>
        <BlockFace name="Wren" size={72} />
        <Txt style={styles.title}>Stackopolis</Txt>
        <Txt style={styles.sub}>Learn system design by running a city.</Txt>
      </View>

      <RestoringBanner />
      <ReminderBanner />

      <View style={styles.stats}>
        <Card style={styles.stat}>
          <View style={styles.row}>
            <View style={[styles.streakBlock, h.repair ? { backgroundColor: C.amber, borderBottomColor: C.amberInk } : null]} />
            <Txt testID="streak" style={styles.big} accessibilityLabel={`Streak ${h.streak} days`}>{String(h.streak)}</Txt>
          </View>
          <Txt style={styles.small}>day streak</Txt>
          {h.repair && (
            <Txt testID="streak-at-risk" style={styles.risk}>
              {`At risk. Earn ${h.repair.xpNeeded} XP today to repair it.`}
            </Txt>
          )}
          {!h.repair && h.notDoneToday && <Txt testID="streak-nudge" style={styles.small}>Today is not done yet.</Txt>}
        </Card>
        <Card style={styles.stat}>
          <Txt testID="player-level" style={styles.big}>{`Level ${h.level}`}</Txt>
          <Txt testID="xp-total" style={styles.small}>{`${h.xp} XP`}</Txt>
          <ProgressBar fraction={h.xpForNext === 0 ? 0 : h.xpIntoLevel / h.xpForNext} color={C.primary} label="Progress to the next level" />
        </Card>
      </View>

      <Card>
        <Txt style={{ fontWeight: '700' }}>Today's goal</Txt>
        <ProgressBar testID="goal-bar" fraction={h.goalFraction} label="Today's goal" />
        <Txt testID="goal-text" style={styles.small}>
          {h.todayDone ? `Goal met: ${h.todayXp} XP today` : `${Math.min(h.todayXp, h.goalXp)} of ${h.goalXp} XP`}
        </Txt>
      </Card>

      <View style={{ alignItems: 'center', gap: 12 }}>
        <Chip testID="session-timer" label={remaining < SESSION_SECONDS ? 'Session time left' : "Tonight's session"} value={formatTimer(remaining)} />
        <Btn
          testID="start-session"
          label="Start session"
          disabled={!ready}
          onPress={() => router.push(`/level/${next ?? FIRST_LEVEL_ID}`)}
          style={{ minWidth: 240 }}
        />
        <Txt testID="next-level" style={styles.small}>{next ? `Next: ${nextTitle ?? next}` : 'Every level is done. Replay any level from the Path.'}</Txt>
        <Btn
          testID="due-card"
          tone="sand"
          small
          label={h.dueCount > 0 ? `Morning Rounds: ${h.dueCount} due` : 'Morning Rounds: nothing due'}
          onPress={() => router.replace('/review')}
        />
      </View>

      <Card testID="home-engagement">
        <Txt style={{ fontWeight: '700' }}>Tonight in town</Txt>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn testID="open-daily" small label="Daily Incident" onPress={() => router.push('/daily')} />
          <Btn testID="open-leagues" small tone="sand" label="Leagues" onPress={() => router.push('/leagues')} />
          <Btn testID="open-dojo" small tone="dark" label="Interview Dojo" onPress={() => router.push('/dojo')} />
          <Btn testID="open-community" small tone="sand" label="Community" onPress={() => router.push('/community')} />
        </View>
      </Card>

      <View style={{ alignItems: 'center', gap: 10 }}>
        <Btn
          testID="graphics-toggle"
          label={`Graphics: ${pref === 'auto' ? 'Auto' : pref === 'high' ? 'High' : 'Low'}`}
          tone="sand"
          small
          onPress={cyclePref}
          accessibilityHint="Switches between Auto, High and Low graphics"
        />
        <Btn testID="open-town" label="Town" tone="sand" small onPress={() => router.push('/town')} />
        <Btn testID="open-map" label="Map" tone="sand" small onPress={() => router.push('/map')} />
      </View>
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 6 },
  title: { fontSize: 40, fontWeight: '800' },
  sub: { color: C.sub, marginBottom: 6 },
  stats: { flexDirection: 'row', gap: 12 },
  stat: { flex: 1, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  big: { fontSize: 28, fontWeight: '800' },
  small: { fontSize: 14, color: C.sub },
  risk: { fontSize: 14, fontWeight: '700', color: C.amberInk, backgroundColor: '#FFF1C2', padding: 6, borderRadius: 8 },
  streakBlock: { width: 26, height: 26, borderRadius: 6, backgroundColor: C.primary, borderBottomWidth: 5, borderBottomColor: C.primaryDark },
});
