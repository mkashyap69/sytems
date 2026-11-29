import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { getLevelTitle, getWorld } from '../features/level/content';
import { curriculum, usePlayer } from '../features/progress';
import { pathView, type PathLevel } from '../features/progress/viewModels';
import { Card, StarRow, Txt } from '../features/ui/kit';
import { TabScreen } from '../features/ui/TabScreen';
import { C } from '../features/ui/theme';
import { Pressable } from 'react-native';

const STATUS_LABEL = { locked: 'Locked', unlocked: 'Ready', completed: 'Completed', 'tested-out': 'Tested out' } as const;

export default function Path() {
  const { state } = usePlayer();
  const worlds = pathView(curriculum, state, {
    world: (id) => getWorld(id)?.title ?? id,
    chapter: (w, id) => getWorld(w)?.chapters.find((c) => c.id === id)?.title ?? id,
    level: (id) => getLevelTitle(id) ?? id,
  });
  return (
    <TabScreen active="path" testID="path">
      <Txt style={styles.h1}>Path</Txt>
      {worlds.map((w) => (
        <View key={w.id} style={{ gap: 10 }} testID={`world-${w.id}`}>
          <View style={[styles.worldHead, !w.open && { opacity: 0.6 }]}>
            <Txt style={{ fontSize: 13, fontWeight: '700', color: '#fff' }}>{w.id.toUpperCase()}</Txt>
            <Txt style={{ fontSize: 19, fontWeight: '800', color: '#fff' }}>{w.title}</Txt>
            {!w.open && <Txt style={{ color: '#fff', fontSize: 13 }}>Finish the world before this one to open it</Txt>}
          </View>
          {w.chapters.map((ch) => (
            <Card key={ch.id} style={{ gap: 8 }}>
              <View style={styles.between}>
                <Txt style={{ fontWeight: '800' }}>{ch.title}</Txt>
                <Txt style={{ fontSize: 13, color: C.sub }}>{`${ch.done} of ${ch.total}`}</Txt>
              </View>
              {ch.levels.map((l) => (
                <LevelRow key={l.id} level={l} />
              ))}
            </Card>
          ))}
        </View>
      ))}
    </TabScreen>
  );
}

function LevelRow({ level }: { level: PathLevel }) {
  const router = useRouter();
  const playable = level.status !== 'locked';
  const done = level.status === 'completed' || level.status === 'tested-out';
  return (
    <Pressable
      testID={`level-${level.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${level.title}, ${STATUS_LABEL[level.status]}`}
      accessibilityState={{ disabled: !playable }}
      disabled={!playable}
      onPress={() => router.push(`/level/${level.id}`)}
      style={[styles.level, !playable && { opacity: 0.5 }, level.status === 'unlocked' && { borderColor: C.primary, borderWidth: 2 }]}
    >
      <View style={[styles.mark, { backgroundColor: done ? C.good : level.status === 'unlocked' ? C.primary : C.sandDark }]}>
        <Txt style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>{done ? 'OK' : level.status === 'locked' ? '--' : 'Go'}</Txt>
      </View>
      <View style={{ flex: 1 }}>
        <Txt style={{ fontWeight: '700' }}>{level.title}</Txt>
        <Txt testID={`status-${level.id}`} style={{ fontSize: 13, color: C.sub }}>{STATUS_LABEL[level.status]}</Txt>
      </View>
      {level.status === 'completed' && <StarRow stars={level.stars} size={20} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 30, fontWeight: '800' },
  worldHead: { backgroundColor: C.teal, borderBottomWidth: 5, borderBottomColor: C.tealDark, borderRadius: 16, padding: 14, gap: 2 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  level: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: C.bg },
  mark: { width: 36, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
});
