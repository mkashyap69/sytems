// The Town as flat tiles: the fallback for low-tier phones and reduced motion, and a way to browse that needs no 3D.
// Same data as the 3D scene. Every state has a word, not just a color.
import { Pressable, StyleSheet, View } from 'react-native';
import { Txt } from '../ui/kit';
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
    <View style={{ gap: 14 }} testID="town-map">
      {town.districts.map((d) => (
        <View key={d.id} style={{ gap: 8 }} testID={`district-${d.id}`}>
          <View style={[styles.head, !d.open && { opacity: 0.6 }]}>
            <Txt style={{ color: '#fff', fontWeight: '800', fontSize: 17 }}>{d.title}</Txt>
            <Txt testID={`district-progress-${d.id}`} style={{ color: '#fff', fontSize: 13 }}>{t('town.townMap.ofLit', { done: d.done, total: d.total })}</Txt>
          </View>
          {d.chapters.map((c) => (
            <View key={c.id} style={styles.chapter}>
              <Txt style={{ fontSize: 13, fontWeight: '700', color: C.sub }}>{c.title}</Txt>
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
                      style={[styles.tile, b.lit && styles.lit, b.current && styles.current, !b.open && styles.locked]}
                    >
                      <View style={styles.stack}>
                        {Array.from({ length: b.floors }, (_, i) => (
                          <View key={i} style={[styles.floor, { backgroundColor: b.lit ? '#FFD166' : b.current ? '#F5B700' : C.sandDark }, !b.open && { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.sub, borderStyle: 'dashed' }]} />
                        ))}
                      </View>
                      <Txt numberOfLines={2} style={{ fontSize: 13, fontWeight: '700', textAlign: 'center' }}>{b.title}</Txt>
                      <Txt testID={`town-status-${b.levelId}`} style={{ fontSize: 12, color: C.sub }}>{statusWord(b)}</Txt>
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
  head: { backgroundColor: C.teal, borderBottomWidth: 5, borderBottomColor: C.tealDark, borderRadius: 16, padding: 12, gap: 2 },
  chapter: { gap: 6 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: 104, minHeight: 112, borderRadius: 12, padding: 8, alignItems: 'center', gap: 4, backgroundColor: C.card, borderWidth: 2, borderColor: C.line },
  lit: { backgroundColor: '#FFF6D8', borderColor: '#F2C94C' },
  current: { borderColor: C.primary, borderWidth: 3 },
  locked: { opacity: 0.55, borderStyle: 'dashed' },
  stack: { flexDirection: 'column-reverse', gap: 2, alignItems: 'center', minHeight: 40, justifyContent: 'flex-start' },
  floor: { width: 36, height: 7, borderRadius: 3 },
});
