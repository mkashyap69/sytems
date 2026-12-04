// A Seven Doors drill on the whiteboard. Per door: write notes, then tick what the notes covered (honest self-assessment).
// At the end: a score per door (0 to 3), readiness, and the model answer outline next to the notes.
import type { DojoDrill } from '@stackopolis/content-schema';
import { RUBRIC_LABELS, BAND_LABELS } from '@stackopolis/dojo/sevenDoors';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { randomUuid } from '../../platform/uuid';
import { useContent } from '../level/content';
import { record } from '../progress';
import { BOARD, BoardBtn, BoardCard, BoardScreen, Marker, MARKER_FONT, PEN } from '../ui/board';
import { drillEvent, flowProgress, flowReducer, initFlow, scoreFlow } from './flow';
import { pct } from './readiness';
import { C } from '../ui/theme';
import { t } from '../i18n';

export function DrillScreen({ id }: { id: string }) {
  const full = useContent();
  const drill = full?.dojoDrill[id];
  if (!full) return <BoardScreen testID="drill-loading"><Marker style={{ padding: 20 }}>{t('practice.drillScreen.settingUpTheBoard')}</Marker></BoardScreen>;
  if (!drill) return <Missing id={id} />;
  return <Drill drill={drill} />;
}

function Missing({ id }: { id: string }) {
  const router = useRouter();
  return (
    <BoardScreen testID="drill-missing">
      <View style={{ padding: 20, gap: 12 }}>
        <Marker>{t('practice.drillScreen.thereIsNoDrillCalled', { id })}</Marker>
        <BoardBtn label={t('practice.drillScreen.backToTheDojo')} onPress={() => router.dismissTo('/dojo')} />
      </View>
    </BoardScreen>
  );
}

function Drill({ drill }: { drill: DojoDrill }) {
  const router = useRouter();
  const [flow, dispatch] = useReducer((s: ReturnType<typeof initFlow>, a: Parameters<typeof flowReducer>[2]) => flowReducer(drill, s, a), undefined, initFlow);
  const [attempt] = useState(() => randomUuid());
  const recorded = useRef(false);
  const door = drill.doors[flow.door]!;
  const score = useMemo(() => (flow.stage === 'summary' ? scoreFlow(drill, flow) : null), [drill, flow]);

  // The scorecard is recorded once, when the drill ends.
  useEffect(() => {
    if (!score || recorded.current) return;
    recorded.current = true;
    record({ id: `dr:${attempt}`, ...drillEvent(drill, score) });
  }, [score, drill, attempt]);

  const progress = flowProgress(drill, flow);
  const header = (
    <View style={{ gap: 8, paddingHorizontal: 18, paddingTop: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Marker style={{ fontWeight: '800', fontSize: 15, color: BOARD.faint }}>{t('practice.drillScreen.drill', { v1: drill.system.toUpperCase() })}</Marker>
        <BoardBtn testID="drill-exit" small pen="ink" label={t('practice.drillScreen.leaveTheDrill')} onPress={() => router.dismissTo('/dojo')} />
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }} accessibilityLabel={t('practice.drillScreen.drillProgress')} testID="drill-progress">
        {drill.doors.map((d, i) => {
          const done = flow.stage === 'summary' || i < flow.door;
          const here = flow.stage !== 'summary' && i === flow.door;
          return (
            <View key={d.door} style={{ flex: 1, height: 10, borderRadius: 5, borderWidth: 2, borderColor: here ? PEN.write : PEN.ink, backgroundColor: done ? PEN.queue : here ? PEN.write : BOARD.paper }} />
          );
        })}
      </View>
    </View>
  );

  if (flow.stage === 'summary' && score) {
    return (
      <BoardScreen testID="drill-summary">
        <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
          <Marker style={{ fontSize: 28, fontWeight: '800', lineHeight: 36 }}>{t('practice.drillScreen.yourScorecard')}</Marker>
          <BoardCard pen="write" title={t('practice.drillScreen.readiness')}>
            <Marker testID="drill-readiness" style={{ fontSize: 26, fontWeight: '800' }}>{`${pct(score.readiness)}: ${BAND_LABELS[score.band]}`}</Marker>
            <Marker style={{ fontSize: 14, color: BOARD.faint }}>{t('practice.drillScreen.sevenDoorsScored0To')}</Marker>
          </BoardCard>
          {score.doors.map((d) => {
            const src = drill.doors[d.door - 1]!;
            return (
              <BoardCard key={d.door} pen={d.rubric >= 2 ? 'queue' : d.rubric === 1 ? 'alert' : 'read'} title={t('practice.drillScreen.door', { door: d.door, v2: d.name.toUpperCase() })} testID={`drill-door-${d.door}`}>
                <Marker testID={`drill-door-${d.door}-score`} style={{ fontWeight: '800' }}>{`${d.rubric} of 3: ${RUBRIC_LABELS[d.rubric]}`}</Marker>
                <Marker style={{ fontSize: 15 }}>{d.feedback}</Marker>
                <Marker style={{ fontWeight: '700', marginTop: 4 }}>{t('practice.drillScreen.yourNotes')}</Marker>
                <Marker style={{ fontSize: 15, color: BOARD.faint }}>{flow.notes[d.door]?.trim() ? flow.notes[d.door] : t('practice.drillScreen.youWroteNothingForThis')}</Marker>
                <Marker testID={`drill-model-${d.door}`} style={{ fontWeight: '700', marginTop: 4 }}>{t('practice.drillScreen.modelAnswerOutline')}</Marker>
                {src.modelAnswer.map((line, i) => (
                  <Marker key={i} style={{ fontSize: 15 }}>{`- ${line}`}</Marker>
                ))}
              </BoardCard>
            );
          })}
          {score.improvements.length > 0 && (
            <BoardCard pen="alert" title={t('practice.drillScreen.workOnNext')}>
              {score.improvements.map((m, i) => (
                <Marker key={i} style={{ fontSize: 15 }}>{t('practice.drillScreen.door2', { door: m.door, name: m.name, text: m.text })}</Marker>
              ))}
            </BoardCard>
          )}
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <BoardBtn testID="drill-again" pen="read" label={t('practice.drillScreen.runTheDrillAgain')} onPress={() => { recorded.current = false; dispatch({ type: 'restart' }); }} />
            <BoardBtn testID="drill-done" pen="queue" filled label={t('practice.drillScreen.backToTheDojo')} onPress={() => router.dismissTo('/dojo')} />
          </View>
        </ScrollView>
      </BoardScreen>
    );
  }

  const checked = flow.checked[door.door] ?? [];
  return (
    <BoardScreen testID="drill">
      {header}
      <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Marker testID="drill-door-title" style={{ fontWeight: '800', fontSize: 14, color: BOARD.faint }}>{t('practice.drillScreen.doorOf7', { door: door.door, v2: door.name.toUpperCase(), v3: door.timeBoxMin ? `  (about ${door.timeBoxMin} min in a real interview)` : '' })}</Marker>
        <Marker testID="drill-prompt" style={{ fontSize: 22, fontWeight: '800', lineHeight: 30 }}>{door.prompt}</Marker>
        <Marker testID="drill-plain" style={{ color: BOARD.faint }}>{door.plainPrompt}</Marker>

        {flow.stage === 'write' && (
          <>
            <TextInput
              testID="drill-notes"
              accessibilityLabel={t('practice.drillScreen.yourNotesForTheDoor', { name: door.name })}
              multiline
              value={flow.notes[door.door] ?? ''}
              onChangeText={(text) => dispatch({ type: 'notes', text })}
              placeholder={t('practice.drillScreen.writeYourAnswerTheWay')}
              placeholderTextColor={C.muted}
              style={{ minHeight: 160, borderWidth: 2.5, borderColor: PEN.ink, borderRadius: 12, padding: 12, fontSize: 18, lineHeight: 26, fontFamily: MARKER_FONT, color: PEN.write, backgroundColor: BOARD.paper, textAlignVertical: 'top' }}
            />
            <BoardBtn testID="drill-done-writing" pen="write" filled label={t('practice.drillScreen.doneWritingCheckMyAnswer')} onPress={() => dispatch({ type: 'next' })} />
          </>
        )}

        {flow.stage === 'assess' && (
          <>
            <BoardCard pen="ink" title={t('practice.drillScreen.yourNotes2')}>
              <Marker testID="drill-notes-recap" style={{ color: PEN.write, fontSize: 16 }}>{flow.notes[door.door]?.trim() ? flow.notes[door.door] : t('practice.drillScreen.nothingWritten')}</Marker>
            </BoardCard>
            <Marker style={{ fontWeight: '800' }}>{t('practice.drillScreen.tickWhatYourNotesReally')}</Marker>
            {door.checklist.map((c) => {
              const on = checked.includes(c.id);
              return (
                <BoardBtn
                  key={c.id}
                  testID={`drill-check-${c.id}`}
                  pen={on ? 'queue' : 'ink'}
                  selected={on}
                  label={`${on ? 'Covered: ' : 'Not covered: '}${c.text}${c.mustHave ? ' (must-have)' : ''}`}
                  onPress={() => dispatch({ type: 'toggle', id: c.id })}
                />
              );
            })}
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <BoardBtn testID="drill-back" pen="ink" label={t('practice.drillScreen.backToMyNotes')} onPress={() => dispatch({ type: 'back' })} />
              <BoardBtn testID="drill-next" pen="write" filled label={flow.door + 1 >= drill.doors.length ? t('practice.drillScreen.seeMyScorecard') : t('practice.drillScreen.nextDoor', { name: drill.doors[flow.door + 1]!.name })} onPress={() => dispatch({ type: 'next' })} />
            </View>
          </>
        )}
      </ScrollView>
    </BoardScreen>
  );
}
