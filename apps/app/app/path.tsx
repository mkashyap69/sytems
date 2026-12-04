import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { contentIndex, getLevelTitle, getWorld } from '../features/level/content';
import { indexGates } from '../features/gates/gates';
import { curriculum, neverTestedOut, usePlayer } from '../features/progress';
import { pathView, type PathLevel } from '../features/progress/viewModels';
import { Btn, Card, Mono, StarRow, Txt } from '../features/ui/kit';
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
        <View key={w.id} style={{ gap: 12 }} testID={`world-${w.id}`}>
          <View style={[styles.worldHead, !w.open && { opacity: 0.75 }]}>
            <Mono style={{ fontSize: 12, color: C.muted }}>{w.id.toUpperCase()}</Mono>
            <Txt style={{ fontSize: 19, fontWeight: '600', letterSpacing: -0.3 }}>{w.title}</Txt>
            {!w.open && <Txt style={{ color: C.sub, fontSize: 13 }}>{t('path.finishTheWorldBeforeThis')}</Txt>}
            {w.testedOut && <Txt testID={`tested-out-${w.id}`} style={{ color: C.goodText, fontSize: 13, fontWeight: '600' }}>{t('path.testedOutYouShowedYou')}</Txt>}
          </View>
          {w.gateId && !w.testedOut && w.open && (
            <Btn testID={`testout-world-${w.id}`} small tone="sand" label={t('path.testOutOf', { title: w.title })} accessibilityHint={t('path.takesAShortQuizThat')} onPress={() => router.push(`/gate/${w.gateId}`)} />
          )}
          {w.chapters.map((ch) => (
            <Card key={ch.id} style={{ gap: 8 }}>
              <View style={styles.between}>
                <Txt style={{ fontWeight: '600' }}>{ch.title}</Txt>
                <Mono style={{ fontSize: 12, color: C.muted }}>{ch.testedOut ? t('path.testedOutOf', { done: ch.done, total: ch.total }) : `${ch.done} of ${ch.total}`}</Mono>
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
      style={[styles.level, !playable && styles.levelLocked, level.status === 'unlocked' && { borderColor: C.ink, borderWidth: 1.5 }]}
    >
      <View style={[styles.mark, done ? { borderColor: C.goodText } : level.status === 'unlocked' ? { borderColor: C.ink, backgroundColor: C.ink } : null]}>
        <Mono style={{ color: done ? C.goodText : level.status === 'unlocked' ? C.primaryFg : C.muted, fontWeight: '600', fontSize: 12 }}>{done ? t('path.ok') : level.status === 'locked' ? '--' : t('path.go')}</Mono>
      </View>
      <View style={{ flex: 1 }}>
        <Txt style={{ fontWeight: '500', color: playable ? C.ink : C.muted }}>{level.title}</Txt>
        <Txt testID={`status-${level.id}`} style={{ fontSize: 13, color: C.muted }}>{STATUS_LABEL[level.status]}</Txt>
      </View>
      {level.status === 'completed' && <StarRow stars={level.stars} size={20} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 28, fontWeight: '600', letterSpacing: -0.5 },
  worldHead: { gap: 2, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  level: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line },
  levelLocked: { backgroundColor: 'transparent', borderStyle: 'dashed', borderColor: C.borderStrong },
  mark: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.borderStrong, alignItems: 'center', justifyContent: 'center' },
});
