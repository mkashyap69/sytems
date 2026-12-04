// The Town as flat tiles: the fallback for low-tier phones and reduced motion, and a way to browse that needs no 3D.
// Same data as the 3D scene. Every state has a word, not just a color.
import { Pressable, StyleSheet, View } from 'react-native';
import { Mono, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import type { TownBuilding, TownLayout } from './layout';
import { t } from '../i18n';

export function statusWord(b: TownBuilding): string {
  if (b.status === 'tested-out') return 'Tested out';
  if (b.lit) return 'Lit';
  if (b.current) return 'Next';
  return b.open ? 'Ready' : 'Locked';
}

export function TownMap({ town, onSelect }: { town: TownLayout; onSelect: (levelId: string) => void }) {
  return (
    <View style={{ gap: 20 }} testID="town-map">
      {town.districts.map((d) => (
        <View key={d.id} style={{ gap: 10 }} testID={`district-${d.id}`}>
          <View style={[styles.head, !d.open && { opacity: 0.7 }]}>
            <Txt style={{ fontWeight: '600', fontSize: 17, letterSpacing: -0.2, flex: 1 }}>{d.title}</Txt>
            <Mono testID={`district-progress-${d.id}`} style={{ color: C.muted, fontSize: 13 }}>{t('town.townMap.ofLit', { done: d.done, total: d.total })}</Mono>
          </View>
          {d.chapters.map((c) => (
            <View key={c.id} style={styles.chapter}>
              <Txt style={{ fontSize: 12, color: C.muted }}>{c.title}</Txt>
              <View style={styles.tiles}>
                {town.buildings
                  .filter((b) => b.worldId === d.id && b.chapterId === c.id)
                  .map((b) => (
                    <Pressable
                      key={b.levelId}
                      testID={`town-level-${b.levelId}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${b.title}, ${statusWord(b)}`}
                      accessibilityState={{ disabled: !b.open }}
                      onPress={() => onSelect(b.levelId)}
                      style={[styles.tile, b.current && styles.current, !b.open && styles.locked]}
                    >
                      <View style={styles.stack}>
                        {Array.from({ length: b.floors }, (_, i) => (
                          <View key={i} style={[styles.floor, { backgroundColor: b.lit ? C.amber : b.current ? C.ink : C.borderStrong }, !b.open && { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.inactive, borderStyle: 'dashed' }]} />
                        ))}
                      </View>
                      <Txt numberOfLines={2} style={{ fontSize: 13, fontWeight: '500', textAlign: 'center', color: b.open ? C.ink : C.muted }}>{b.title}</Txt>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        {b.lit && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.amber }} />}
                        <Txt testID={`town-status-${b.levelId}`} style={{ fontSize: 11, color: C.muted }}>{statusWord(b)}</Txt>
                      </View>
                    </Pressable>
                  ))}
              </View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: C.line },
  chapter: { gap: 8 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: 104, minHeight: 112, borderRadius: 14, padding: 8, alignItems: 'center', gap: 6, backgroundColor: C.card, borderWidth: 1, borderColor: C.border },
  current: { borderColor: C.ink, borderWidth: 1.5 },
  locked: { backgroundColor: 'transparent', borderStyle: 'dashed', borderColor: C.borderStrong },
  stack: { flexDirection: 'column-reverse', gap: 2, alignItems: 'center', minHeight: 40, justifyContent: 'flex-start' },
  floor: { width: 36, height: 6, borderRadius: 3 },
});
