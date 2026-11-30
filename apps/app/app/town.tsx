// Town overview: every world is a district of Block Town, every level a building. Lazy 3D; a flat map for low-tier
// phones and reduced motion (or on request).
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useGraphicsState, useTierSettings } from '../features/city/graphics';
import { LazyTownScene } from '../features/city/LazyTownScene';
import { contentIndex, getLevelTitle, getWorld } from '../features/level/content';
import { built, curriculum, usePlayer } from '../features/progress';
import { TownMap } from '../features/town/TownMap';
import { buildTown } from '../features/town/view';
import { Btn, Card, Txt } from '../features/ui/kit';
import { TabScreen } from '../features/ui/TabScreen';
import { C } from '../features/ui/theme';

export default function Town() {
  const router = useRouter();
  const { state } = usePlayer();
  const { recommendMap } = useTierSettings();
  const { reducedMotion } = useGraphicsState();
  const [choice, setChoice] = useState<'3d' | 'map' | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const flat = (choice ?? (recommendMap || reducedMotion ? 'map' : '3d')) === 'map';

  const town = useMemo(
    () =>
      buildTown({
        curriculum,
        state,
        conceptsOf: (id) => built.levelInfo[id]?.concepts ?? [],
        titles: {
          world: (id) => getWorld(id)?.title ?? id,
          chapter: (w, id) => getWorld(w)?.chapters.find((c) => c.id === id)?.title ?? id,
          level: (id) => getLevelTitle(id) ?? contentIndex.level[id]?.title ?? id,
        },
      }),
    [state],
  );

  const select = (levelId: string) => {
    const b = town.buildings.find((x) => x.levelId === levelId);
    if (!b) return;
    if (!b.open) {
      setNote(`${b.title} is locked. Finish the levels before it to build it.`);
      return;
    }
    setNote(null);
    router.push(`/level/${levelId}`);
  };
  const next = town.buildings.find((b) => b.current);
  const lit = town.buildings.filter((b) => b.lit).length;

  return (
    <TabScreen active="town" testID="town">
      <Txt style={styles.h1}>Town</Txt>
      <Txt testID="town-summary" style={styles.sub}>{`${lit} of ${town.buildings.length} buildings lit. Lit windows mean you have learned it.`}</Txt>

      {flat ? (
        <TownMap town={town} onSelect={select} />
      ) : (
        <View testID="town-3d" style={styles.canvas} accessibilityLabel="Block Town, 3D view. Use the Map view to browse levels as a list.">
          <LazyTownScene town={town} onSelect={select} />
        </View>
      )}

      {note && <Txt testID="town-note" accessibilityLiveRegion="polite" style={styles.note}>{note}</Txt>}

      <Card>
        {next ? (
          <>
            <Txt testID="town-next" style={{ fontWeight: '700' }}>{`Pip is heading to: ${next.title}`}</Txt>
            <Btn testID="town-go-next" small label="Go to that level" onPress={() => select(next.levelId)} />
          </>
        ) : (
          <Txt testID="town-next" style={{ fontWeight: '700' }}>Every building is lit. Pick any one to replay it.</Txt>
        )}
      </Card>

      {!flat && (
        <View testID="town-districts" style={{ gap: 6 }}>
          {town.districts.map((d) => (
            <Txt key={d.id} style={styles.sub}>{`${d.title}: ${d.done} of ${d.total} lit${d.open ? '' : ' (not open yet)'}`}</Txt>
          ))}
        </View>
      )}

      <Btn testID="town-view-toggle" tone="sand" small label={flat ? 'Show 3D view' : 'Show Map view'} onPress={() => setChoice(flat ? '3d' : 'map')} />
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 30, fontWeight: '800' },
  sub: { fontSize: 14, color: C.sub },
  canvas: { height: 380, borderRadius: 16, overflow: 'hidden', backgroundColor: '#DDEBF2' },
  note: { fontSize: 14, fontWeight: '700', color: C.amberInk, backgroundColor: '#FFF1C2', padding: 8, borderRadius: 8 },
});
