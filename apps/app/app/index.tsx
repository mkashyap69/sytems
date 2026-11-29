import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export default function Home() {
  const router = useRouter();
  return (
    <View style={styles.root}>
      <Text style={styles.title}>Stackopolis</Text>
      <Text style={styles.sub}>Learn system design by running a city.</Text>
      <View style={styles.row}>
        <Pressable style={[styles.btn, styles.primary]} accessibilityRole="button" onPress={() => router.push('/play')}>
          <Text style={styles.btnText}>Play</Text>
        </Pressable>
        <Pressable style={[styles.btn, styles.secondary]} accessibilityRole="button" onPress={() => router.push('/map')}>
          <Text style={[styles.btnText, { color: '#2B2A33' }]}>Map</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 48, fontWeight: '800', color: '#2B2A33' },
  sub: { fontSize: 16, color: '#5B5963', marginBottom: 20 },
  row: { flexDirection: 'row', gap: 12 },
  btn: { paddingHorizontal: 32, paddingVertical: 14, borderRadius: 14 },
  primary: { backgroundColor: '#2563EB' },
  secondary: { backgroundColor: '#E3DCCD' },
  btnText: { color: '#fff', fontSize: 18, fontWeight: '700' },
});
