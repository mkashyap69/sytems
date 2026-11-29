import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { cyclePref, useGraphicsState } from '../features/city/graphics';
import { FIRST_LEVEL_ID } from '../features/level/content';
import { SESSION_SECONDS, formatTimer, useSessionRemaining } from '../features/session/session';
import { BlockFace, Btn, Chip, Txt } from '../features/ui/kit';
import { C } from '../features/ui/theme';

export default function Home() {
  const router = useRouter();
  const remaining = useSessionRemaining();
  const { pref } = useGraphicsState();
  return (
    <View style={styles.root}>
      <BlockFace name="Wren" size={72} />
      <Txt style={styles.title}>Stackopolis</Txt>
      <Txt style={styles.sub}>Learn system design by running a city.</Txt>
      <Chip testID="session-timer" label={remaining < SESSION_SECONDS ? 'Session time left' : 'Tonight\'s session'} value={formatTimer(remaining)} />
      <Btn testID="start-session" label="Start session" onPress={() => router.push(`/level/${FIRST_LEVEL_ID}`)} style={{ minWidth: 240 }} />
      <Btn
        testID="graphics-toggle"
        label={`Graphics: ${pref === 'auto' ? 'Auto' : pref === 'high' ? 'High' : 'Low'}`}
        tone="sand"
        small
        onPress={cyclePref}
        accessibilityHint="Switches between Auto, High and Low graphics"
      />
      <Btn testID="open-map" label="Map" tone="sand" small onPress={() => router.push('/map')} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14, backgroundColor: C.bg },
  title: { fontSize: 44, fontWeight: '800' },
  sub: { color: C.sub, marginBottom: 6 },
});
