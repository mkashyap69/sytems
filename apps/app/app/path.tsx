import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { contentIndex, getLevelTitle, getWorld } from '../features/level/content';
import { indexGates } from '../features/gates/gates';
import { curriculum, neverTestedOut, usePlayer } from '../features/progress';
import { pathView, type PathLevel } from '../features/progress/viewModels';
import { Btn, Card, StarRow, Txt } from '../features/ui/kit';
import { TabScreen } from '../features/ui/TabScreen';
import { C } from '../features/ui/theme';
import { Pressable } from 'react-native';
import { t } from '../features/i18n';
import '../generated/i18n/ns/path';

const STATUS_LABEL = { locked: 'Locked', unlocked: 'Ready', completed: 'Completed', 'tested-out': 'Tested out' } as const;

const GATES = indexGates(Object.values(contentIndex.gate ?? {}));

export default function Path() {
  const { state } = usePlayer();
  const router = useRouter();
  const worlds = pathView(
    curriculum,
    state,
    {
      world: (id) => getWorld(id)?.title ?? id,
      chapter: (w, id) => getWorld(w)?.chapters.find((c) => c.id === id)?.title ?? id,
      level: (id) => getLevelTitle(id) ?? id,
    },
    { never: neverTestedOut, gates: GATES },
  );
  return (
    <TabScreen active="path" testID="path">
      <Txt style={styles.h1}>{t('path.path')}</Txt>
      {worlds.map((w) => (
        <View key={w.id} style={{ gap: 10 }} testID={`world-${w.id}`}>
          <View style={[styles.worldHead, !w.open && { opacity: 0.6 }]}>
            <Txt style={{ fontSize: 13, fontWeight: '700', color: '#fff' }}>{w.id.toUpperCase()}</Txt>
            <Txt style={{ fontSize: 19, fontWeight: '800', color: '#fff' }}>{w.title}</Txt>
            {!w.open && <Txt style={{ color: '#fff', fontSize: 13 }}>{t('path.finishTheWorldBeforeThis')}</Txt>}
            {w.testedOut && <Txt testID={`tested-out-${w.id}`} style={{ color: '#fff', fontSize: 13, fontWeight: '800' }}>{t('path.testedOutYouShowedYou')}</Txt>}
          </View>
          {w.gateId && !w.testedOut && w.open && (
            <Btn testID={`testout-world-${w.id}`} small tone="sand" label={t('path.testOutOf', { title: w.title })} accessibilityHint={t('path.takesAShortQuizThat')} onPress={() => router.push(`/gate/${w.gateId}`)} />
          )}
          {w.chapters.map((ch) => (
            <Card key={ch.id} style={{ gap: 8 }}>
              <View style={styles.between}>
                <Txt style={{ fontWeight: '800' }}>{ch.title}</Txt>
                <Txt style={{ fontSize: 13, color: C.sub }}>{ch.testedOut ? t('path.testedOutOf', { done: ch.done, total: ch.total }) : `${ch.done} of ${ch.total}`}</Txt>
              </View>
              {ch.gateId && !ch.testedOut && ch.done < ch.total && (
                <Btn testID={`testout-${ch.id}`} small tone="sand" label={t('path.testOutOfThisChapter')} onPress={() => router.push(`/gate/${ch.gateId}`)} />
              )}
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
        <Txt style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>{done ? t('path.ok') : level.status === 'locked' ? '--' : t('path.go')}</Txt>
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
