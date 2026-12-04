// A Seven Doors drill on the whiteboard. Per door: write notes, then tick what the notes covered (honest self-assessment).
// At the end: a score per door (0 to 3), readiness, and the model answer outline next to the notes.
import type { DojoDrill } from '@stackopolis/content-schema';
import { RUBRIC_LABELS, BAND_LABELS } from '@stackopolis/dojo/sevenDoors';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { randomUuid } from '../../platform/uuid';
import { useContent } from '../level/content';
import { record } from '../progress';
import { Btn, Mono, Panel, Txt } from '../ui/kit';
import { Path, Svg } from '../ui/svg';
import { ExpeditionGuard } from './ExpeditionGuard';
import { ExpeditionIncidents } from './ExpeditionIncidents';
import { incidentScore } from './unlock';
import { Collapsible, DojoHeader, DojoShell, DoorBar, ScoreDots } from './ui';
import { drillEvent, flowProgress, flowReducer, initFlow, scoreFlow } from './flow';
import { pct } from './readiness';
import { C, FONT } from '../ui/theme';
import { t } from '../i18n';

export function DrillScreen({ id }: { id: string }) {
  const full = useContent();
  const drill = full?.dojoDrill[id];
  if (!full) return <DojoShell testID="drill-loading"><Txt style={{ color: C.sub }}>{t('practice.drillScreen.settingUpTheBoard')}</Txt></DojoShell>;
  if (!drill) return <Missing id={id} />;
  if (drill.expedition) return <ExpeditionGuard drill={drill}><Drill drill={drill} /></ExpeditionGuard>;
  return <Drill drill={drill} />;
}

function Missing({ id }: { id: string }) {
  const router = useRouter();
  return (
    <DojoShell testID="drill-missing">
      <Txt>{t('practice.drillScreen.thereIsNoDrillCalled', { id })}</Txt>
      <Btn label={t('practice.drillScreen.backToTheDojo')} onPress={() => router.dismissTo('/dojo')} />
    </DojoShell>
  );
}

const verdictColor = (score: number): string => (score >= 3 ? C.goodText : score === 0 ? C.badText : C.sub);

function CheckRow({ id, text, must, on, onPress }: { id: string; text: string; must: boolean; on: boolean; onPress: () => void }) {
  return (
    <Pressable testID={`drill-check-${id}`} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={must ? `${text} (${t('practice.drillScreen.mustHave')})` : text} onPress={onPress} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: on ? C.ink : C.border, backgroundColor: on ? C.selBg : C.card }}>
      <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: on ? C.ink : C.inactive, backgroundColor: on ? C.ink : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {on ? (
          <Svg width={12} height={12} viewBox="0 0 12 12">
            <Path d="M2.5 6.5 L5 9 L9.5 3.5" stroke={C.primaryFg} strokeWidth={1.8} fill="none" />
          </Svg>
        ) : null}
      </View>
      <Txt style={{ flex: 1, fontSize: 15, lineHeight: 22 }}>{text}</Txt>
      {must ? <Mono style={{ fontSize: 11, color: C.muted }}>{t('practice.drillScreen.mustHave')}</Mono> : null}
    </Pressable>
  );
}

function Drill({ drill }: { drill: DojoDrill }) {
  const router = useRouter();
  const [flow, dispatch] = useReducer((s: ReturnType<typeof initFlow>, a: Parameters<typeof flowReducer>[2]) => flowReducer(drill, s, a), undefined, initFlow);
  const [attempt] = useState(() => randomUuid());
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const recorded = useRef(false);
  // Expedition drills: the incidents come after the last door, before the scorecard. null until they are answered.
  const [picks, setPicks] = useState<Record<string, number> | null>(null);
  const needIncidents = flow.stage === 'summary' && !!drill.expedition && picks === null;
  const door = drill.doors[flow.door]!;
  const score = useMemo(() => (flow.stage === 'summary' ? scoreFlow(drill, flow) : null), [drill, flow]);
  const toggle = (key: string) => setOpen((o) => ({ ...o, [key]: !o[key] }));

  // The scorecard is recorded once, when the drill ends.
  useEffect(() => {
    if (!score || needIncidents || recorded.current) return;
    recorded.current = true;
    record({ id: `dr:${attempt}`, ...drillEvent(drill, score) });
  }, [score, needIncidents, drill, attempt]);

  const progress = flowProgress(drill, flow);
  const leave = () => router.dismissTo('/dojo');
  const header = (
    <DojoHeader title={drill.system} subtitle={t('practice.drillScreen.sevenDoorsDrill')} onClose={leave} closeTestID="drill-exit" closeLabel={t('practice.drillScreen.leaveTheDrill')}>
      <View testID="drill-progress" accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }} accessibilityLabel={t('practice.drillScreen.drillProgress')}>
        <DoorBar
          total={drill.doors.length}
          done={flow.stage === 'summary' ? drill.doors.length : flow.door}
          here={flow.stage === 'summary' ? null : flow.door}
          label={t('practice.drillScreen.drillProgress')}
          lineTestID="drill-door-title"
          line={flow.stage === 'summary' ? t('practice.drillScreen.allDoors') : t('practice.drillScreen.doorOf7', { door: door.door, v2: door.name, v3: door.timeBoxMin ? t('practice.drillScreen.timeBox', { min: door.timeBoxMin }) : '' })}
          trailing={flow.stage === 'write' ? t('practice.drillScreen.stageWrite') : flow.stage === 'assess' ? t('practice.drillScreen.stageCheck') : ''}
        />
      </View>
    </DojoHeader>
  );

  if (needIncidents && drill.expedition)
    return (
      <DojoShell testID="drill-incidents" header={header}>
        <ExpeditionIncidents expedition={drill.expedition} onDone={setPicks} />
      </DojoShell>
    );

  if (flow.stage === 'summary' && score) {
    return (
      <DojoShell testID="drill-summary" header={header}>
        <Txt accessibilityRole="header" style={{ fontSize: 24, fontWeight: '600', letterSpacing: -0.4 }}>{t('practice.drillScreen.yourScorecard')}</Txt>
        <Panel title={t('practice.drillScreen.readiness')} style={{ padding: 18 }}>
          <Mono testID="drill-readiness" style={{ fontSize: 15, color: C.sub }}>
            <Mono style={{ fontSize: 44, color: C.ink, letterSpacing: -1.5 }}>{pct(score.readiness)}</Mono>
            {`: ${BAND_LABELS[score.band]}`}
          </Mono>
          <Txt style={{ fontSize: 13, color: C.muted, lineHeight: 20 }}>{t('practice.drillScreen.sevenDoorsScored0To')}</Txt>
        </Panel>
        {drill.expedition && picks && (
          <Panel title={t('practice.expedition.incidents')} testID="drill-incident-score">
            <Mono style={{ fontSize: 15, color: C.sub }}>
              {t('practice.expedition.incidentsRight', { right: incidentScore(drill.expedition.incidents, picks).right, total: drill.expedition.incidents.length })}
            </Mono>
          </Panel>
        )}
        {score.doors.map((d) => {
          const src = drill.doors[d.door - 1]!;
          return (
            <Panel key={d.door} testID={`drill-door-${d.door}`} title={t('practice.drillScreen.door', { door: d.door, v2: d.name })}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <ScoreDots score={d.rubric} />
                <Mono testID={`drill-door-${d.door}-score`} style={{ fontSize: 13, color: verdictColor(d.rubric) }}>{`${d.rubric} of 3: ${RUBRIC_LABELS[d.rubric]}`}</Mono>
              </View>
              <Txt style={{ fontSize: 14, lineHeight: 21, color: C.sub }}>{d.feedback}</Txt>
              <Collapsible title={t('practice.drillScreen.yourNotes')} open={!!open[`n${d.door}`]} onToggle={() => toggle(`n${d.door}`)}>
                <Txt style={{ fontSize: 14, lineHeight: 21, color: C.sub }}>{flow.notes[d.door]?.trim() ? flow.notes[d.door] : t('practice.drillScreen.youWroteNothingForThis')}</Txt>
              </Collapsible>
              <Collapsible testID={`drill-model-${d.door}`} toggleTestID={`drill-model-${d.door}-toggle`} title={t('practice.drillScreen.modelAnswerOutline')} open={!!open[`m${d.door}`]} onToggle={() => toggle(`m${d.door}`)}>
                {src.modelAnswer.map((line, i) => (
                  <Txt key={i} style={{ fontSize: 14, lineHeight: 21 }}>{`- ${line}`}</Txt>
                ))}
              </Collapsible>
            </Panel>
          );
        })}
        {score.improvements.length > 0 && (
          <Panel title={t('practice.drillScreen.workOnNext')}>
            {score.improvements.map((m, i) => (
              <Txt key={i} style={{ fontSize: 14, lineHeight: 21 }}>{t('practice.drillScreen.door2', { door: m.door, name: m.name, text: m.text })}</Txt>
            ))}
          </Panel>
        )}
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn testID="drill-done" label={t('practice.drillScreen.backToTheDojo')} onPress={leave} />
          <Btn testID="drill-again" tone="secondary" label={t('practice.drillScreen.runTheDrillAgain')} onPress={() => { recorded.current = false; setPicks(null); dispatch({ type: 'restart' }); }} />
        </View>
      </DojoShell>
    );
  }

  const checked = flow.checked[door.door] ?? [];
  return (
    <DojoShell testID="drill" header={header}>
      <Txt testID="drill-prompt" style={{ fontSize: 20, fontWeight: '600', lineHeight: 28, letterSpacing: -0.2 }}>{door.prompt}</Txt>
      <Txt testID="drill-plain" style={{ color: C.sub, lineHeight: 22 }}>{door.plainPrompt}</Txt>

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
            style={{ minHeight: 180, borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 14, fontSize: 15, lineHeight: 23, fontFamily: FONT, color: C.ink, backgroundColor: C.card, textAlignVertical: 'top' }}
          />
          <Btn testID="drill-done-writing" label={t('practice.drillScreen.doneWritingCheckMyAnswer')} onPress={() => dispatch({ type: 'next' })} />
        </>
      )}

      {flow.stage === 'assess' && (
        <>
          <Panel title={t('practice.drillScreen.yourNotes2')}>
            <Txt testID="drill-notes-recap" style={{ fontSize: 15, lineHeight: 22 }}>{flow.notes[door.door]?.trim() ? flow.notes[door.door] : t('practice.drillScreen.nothingWritten')}</Txt>
          </Panel>
          <Txt style={{ color: C.sub, lineHeight: 22 }}>{t('practice.drillScreen.tickWhatYourNotesReally')}</Txt>
          <View style={{ gap: 8 }}>
            {door.checklist.map((c) => (
              <CheckRow key={c.id} id={c.id} text={c.text} must={!!c.mustHave} on={checked.includes(c.id)} onPress={() => dispatch({ type: 'toggle', id: c.id })} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Btn testID="drill-next" label={flow.door + 1 >= drill.doors.length ? t('practice.drillScreen.seeMyScorecard') : t('practice.drillScreen.nextDoor', { name: drill.doors[flow.door + 1]!.name })} onPress={() => dispatch({ type: 'next' })} />
            <Btn testID="drill-back" tone="secondary" label={t('practice.drillScreen.backToMyNotes')} onPress={() => dispatch({ type: 'back' })} />
          </View>
        </>
      )}
    </DojoShell>
  );
}
