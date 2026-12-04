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
import { t } from '../features/i18n';
import '../generated/i18n/ns/town';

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
      <Txt style={styles.h1}>{t('town.town')}</Txt>
      <Txt testID="town-summary" style={styles.sub}>{t('town.ofBuildingsLitLitWindows', { lit, length: town.buildings.length })}</Txt>

      {flat ? (
        <TownMap town={town} onSelect={select} />
      ) : (
        <View testID="town-3d" style={styles.canvas} accessibilityLabel={t('town.blockTown3dViewUse')}>
          <LazyTownScene town={town} onSelect={select} />
        </View>
      )}

      {note && <Txt testID="town-note" accessibilityLiveRegion="polite" style={styles.note}>{note}</Txt>}

      <Card>
        {next ? (
          <>
            <Txt testID="town-next" style={{ fontWeight: '700' }}>{t('town.pipIsHeadingTo', { title: next.title })}</Txt>
            <Btn testID="town-go-next" small label={t('town.goToThatLevel')} onPress={() => select(next.levelId)} />
          </>
        ) : (
          <Txt testID="town-next" style={{ fontWeight: '700' }}>{t('town.everyBuildingIsLitPick')}</Txt>
        )}
      </Card>

      {!flat && (
        <View testID="town-districts" style={{ gap: 6 }}>
          {town.districts.map((d) => (
            <Txt key={d.id} style={styles.sub}>{t('town.ofLit', { title: d.title, done: d.done, total: d.total, v4: d.open ? '' : ' (not open yet)' })}</Txt>
          ))}
        </View>
      )}

      <Btn testID="town-view-toggle" tone="sand" small label={flat ? t('town.show3dView') : t('town.showMapView')} onPress={() => setChoice(flat ? '3d' : 'map')} />
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 28, fontWeight: '600', letterSpacing: -0.5 },
  sub: { fontSize: 14, color: C.sub },
  canvas: { height: 380, borderRadius: 16, overflow: 'hidden', backgroundColor: C.card },
  note: { fontSize: 14, fontWeight: '700', color: C.amberInk, backgroundColor: C.warnBg, padding: 8, borderRadius: 8 },
});
