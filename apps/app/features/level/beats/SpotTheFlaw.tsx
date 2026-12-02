// Spot the Flaw: tap what looks wrong in Vex's design, then reveal. Each flaw reads plain first, then the real term, then the fix.
import type { SpotTheFlawBeat } from '@stackopolis/content-schema';
import { useMemo, useState } from 'react';
import { ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { layoutGraph } from '../../city/layout';
import { LazyMapView as MapView } from '../../city/LazyMapView';
import { IDLE_FRAME } from '../../city/playback';
import { BlockFace, Btn, Card, Txt } from '../../ui/kit';
import { C } from '../../ui/theme';
import { gradePicks, scoredAnswers, suspectsOf, targetKey, toggle } from './spotFlaw';
import { t } from '../../i18n';

interface Props {
  beat: SpotTheFlawBeat;
  onAdvance: () => void;
  onAnswer?: (correct: boolean) => void;
}

export function SpotTheFlaw({ beat, onAdvance, onAnswer }: Props) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [revealed, setRevealed] = useState(false);
  const [width, setWidth] = useState(340);
  const suspects = useMemo(() => suspectsOf(beat), [beat]);
  const layout = useMemo(() => (beat.graph ? layoutGraph(beat.graph) : null), [beat.graph]);
  const grade = useMemo(() => gradePicks(beat, picked), [beat, picked]);
  const flawKeys = useMemo(() => new Set(beat.flaws.map((f) => targetKey(f.target))), [beat.flaws]);

  const marks = useMemo(() => {
    const m: Record<string, 'selected' | 'source'> = {};
    for (const key of picked) if (key.startsWith('node:')) m[key.slice(5)] = 'selected';
    if (revealed) for (const key of flawKeys) if (key.startsWith('node:')) m[key.slice(5)] = 'source';
    return m;
  }, [picked, revealed, flawKeys]);

  const tap = (key: string) => {
    if (!revealed) setPicked((p) => toggle(p, key));
  };
  const reveal = () => {
    setRevealed(true);
    for (const ok of scoredAnswers(grade)) onAnswer?.(ok);
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Txt style={{ fontSize: 20, fontWeight: '700', lineHeight: 28 }}>{beat.prompt}</Txt>
        {beat.vexSays && (
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <BlockFace name="Vex" size={44} />
            <Card style={{ flex: 1, padding: 12 }}>
              <Txt testID="sf-vex" style={{ fontStyle: 'italic', lineHeight: 22 }}>{t('level.spotTheFlaw.vex', { vexSays: beat.vexSays })}</Txt>
            </Card>
          </View>
        )}
        {layout && (
          <View onLayout={(e: LayoutChangeEvent) => setWidth(Math.max(240, Math.min(560, e.nativeEvent.layout.width)))} style={{ alignItems: 'center' }} testID="sf-diagram">
            <MapView layout={layout} frame={IDLE_FRAME} width={width} marks={marks} onNode={revealed ? undefined : (id) => tap(`node:${id}`)} />
          </View>
        )}
        {!revealed && <Txt style={{ color: C.sub }}>{t('level.spotTheFlaw.tapAnythingThatLooksWrong')}</Txt>}
        <View style={{ gap: 8 }}>
          {suspects.map((s) => {
            const on = picked.has(s.key);
            return (
              <Btn
                key={s.key}
                testID={`sf-suspect-${s.key}`}
                small
                tone={on ? 'dark' : 'sand'}
                selected={on}
                disabled={revealed}
                label={`${on ? 'Suspect: ' : ''}${s.label}`}
                onPress={() => tap(s.key)}
              />
            );
          })}
        </View>
        {!revealed && <Btn testID="sf-reveal" label={t('level.spotTheFlaw.revealTheFlawsPicked', { size: picked.size })} disabled={picked.size === 0} onPress={reveal} />}

        {revealed && (
          <View style={{ gap: 12 }} testID="sf-results">
            <Txt testID="sf-score" style={{ fontWeight: '800', fontSize: 18 }}>{t('level.spotTheFlaw.youFoundOfFlaws', { length: grade.found.length, length2: beat.flaws.length, v3: grade.wrongPicks.length ? `, and ${grade.wrongPicks.length} ${grade.wrongPicks.length === 1 ? 'pick was not a flaw' : 'picks were not flaws'}` : '' })}</Txt>
            {beat.flaws.map((f) => {
              const got = grade.found.includes(f.id);
              return (
                <Card key={f.id} testID={`sf-flaw-${f.id}`} style={{ borderBottomColor: got ? C.good : C.bad }}>
                  <Txt style={{ fontWeight: '800', color: got ? C.goodDark : C.badDark }}>{got ? t('level.spotTheFlaw.found') : t('level.spotTheFlaw.missed')}</Txt>
                  <Txt style={{ fontSize: 17, fontWeight: '700' }}>{f.plain}</Txt>
                  <Txt style={{ color: C.sub }}>{t('level.spotTheFlaw.realTerm', { real: f.real })}</Txt>
                  <Txt style={{ lineHeight: 22 }}>{f.explanation}</Txt>
                  <Txt style={{ fontWeight: '700', color: C.goodDark, lineHeight: 22 }}>{t('level.spotTheFlaw.fix', { fix: f.fix })}</Txt>
                </Card>
              );
            })}
            {grade.wrongPicks.map((w) => (
              <Card key={w.key} testID={`sf-wrong-${w.key}`} style={{ backgroundColor: '#FFF1C2' }}>
                <Txt style={{ fontWeight: '800', color: C.amberInk }}>{t('level.spotTheFlaw.notAFlaw', { v1: suspects.find((s) => s.key === w.key)?.label ?? w.key })}</Txt>
                <Txt style={{ lineHeight: 22 }}>{w.explanation}</Txt>
              </Card>
            ))}
          </View>
        )}
      </ScrollView>
      <View style={{ padding: 16, alignItems: 'center' }}>{revealed && <Btn testID="advance" label={t('level.spotTheFlaw.continue')} onPress={onAdvance} />}</View>
    </View>
  );
}
