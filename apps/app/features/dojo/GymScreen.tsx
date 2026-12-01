// The Estimation Gym: quick back-of-envelope sums, one at a time, graded on order of magnitude (within 2x is full credit).
import type { EstimationDrill } from '@stackopolis/content-schema';
import { useRouter } from 'expo-router';
import { useEffect, useReducer, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { randomUuid } from '../../platform/uuid';
import { EstimateField } from '../estimate/EstimateField';
import { scaleFor } from '../estimate/logScale';
import { useContent } from '../level/content';
import { record } from '../progress';
import { BOARD, BoardBtn, BoardCard, BoardScreen, Marker, MARKER_FONT, PEN } from '../ui/board';
import { CATEGORY_LABEL, checkItem, gymEvent, initGym, itemOf, nextItem, setGuess, summarize, type GymState } from './gym';
import { pct } from './readiness';

export function GymScreen({ id }: { id: string }) {
  const full = useContent();
  const router = useRouter();
  if (!full) return <BoardScreen testID="gym-loading"><Marker style={{ padding: 20 }}>Setting up the board...</Marker></BoardScreen>;
  const drill = full.estimationDrill[id];
  if (!drill)
    return (
      <BoardScreen testID="gym-missing">
        <View style={{ padding: 20, gap: 12 }}>
          <Marker>{`There is no gym called "${id}".`}</Marker>
          <BoardBtn label="Back to the Dojo" onPress={() => router.dismissTo('/dojo')} />
        </View>
      </BoardScreen>
    );
  return <Gym drill={drill} />;
}

type Act = { type: 'guess'; v: number | null } | { type: 'check' } | { type: 'next' } | { type: 'restart' };

function Gym({ drill }: { drill: EstimationDrill }) {
  const router = useRouter();
  const [s, dispatch] = useReducer((st: GymState, a: Act) => (a.type === 'guess' ? setGuess(st, a.v) : a.type === 'check' ? checkItem(drill, st) : a.type === 'restart' ? initGym() : nextItem(drill, st)), undefined, initGym);
  const [attempt] = useState(() => randomUuid());
  const recorded = useRef(false);
  const summary = s.finished ? summarize(drill, s) : null;
  useEffect(() => {
    if (!summary || recorded.current) return;
    recorded.current = true;
    record({ id: `gym:${attempt}`, ...gymEvent(drill, summary) });
  }, [summary, drill, attempt]);

  if (summary) {
    return (
      <BoardScreen testID="gym-summary">
        <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
          <Marker style={{ fontSize: 28, fontWeight: '800' }}>Gym session done</Marker>
          <BoardCard pen="queue" title="RESULT">
            <Marker testID="gym-credit" style={{ fontSize: 24, fontWeight: '800' }}>{`${pct(summary.credit)} credit`}</Marker>
            <Marker testID="gym-full" style={{ fontSize: 16 }}>{`${summary.fullCredit} of ${summary.total} in the right range.`}</Marker>
          </BoardCard>
          {summary.byCategory.length > 1 && (
            <BoardCard pen="ink" title="BY KIND OF SUM">
              {summary.byCategory.map((c) => (
                <Marker key={c.category} style={{ fontSize: 15 }}>{`${CATEGORY_LABEL[c.category] ?? c.category}: ${pct(c.credit)} (${c.count})`}</Marker>
              ))}
              {summary.weakest && <Marker testID="gym-weakest" style={{ fontWeight: '700' }}>{`Practice next: ${CATEGORY_LABEL[summary.weakest] ?? summary.weakest}.`}</Marker>}
            </BoardCard>
          )}
          {drill.numbersToRemember.length > 0 && (
            <BoardCard pen="alert" title="NUMBERS TO REMEMBER" testID="gym-numbers">
              {drill.numbersToRemember.map((n, i) => (
                <Marker key={i} style={{ fontSize: 15 }}>{`- ${n}`}</Marker>
              ))}
            </BoardCard>
          )}
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <BoardBtn testID="gym-again" pen="queue" label="Go again" onPress={() => { recorded.current = false; dispatch({ type: 'restart' }); }} />
            <BoardBtn testID="gym-done" pen="write" filled label="Back to the Dojo" onPress={() => router.dismissTo('/dojo')} />
          </View>
        </ScrollView>
      </BoardScreen>
    );
  }

  const item = itemOf(drill, s)!;
  const score = s.scores[item.id];
  return (
    <BoardScreen testID="gym">
      <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Marker testID="gym-count" style={{ fontWeight: '800', fontSize: 14, color: BOARD.faint }}>{`${drill.title.toUpperCase()}: ${s.index + 1} OF ${drill.items.length}`}</Marker>
          <BoardBtn testID="gym-exit" small pen="ink" label="Leave the gym" onPress={() => router.dismissTo('/dojo')} />
        </View>
        <Marker testID="gym-scenario" style={{ fontSize: 22, fontWeight: '800', lineHeight: 30 }}>{item.scenario}</Marker>
        <BoardCard pen="queue" title={(CATEGORY_LABEL[item.category] ?? item.category).toUpperCase()}>
          <Marker style={{ fontWeight: '800' }}>{item.plainLabel}</Marker>
          <Marker style={{ fontSize: 14, color: BOARD.faint }}>{`Real term: ${item.label}. Unit: ${item.unit}.`}</Marker>
          <EstimateField id={item.id} scale={scaleFor(item)} unit={item.unit} value={s.guess} disabled={s.checked} accent={PEN.queue} fontFamily={MARKER_FONT} onChange={(v) => dispatch({ type: 'guess', v })} />
        </BoardCard>
        {score && (
          <BoardCard pen={score.credit >= 1 ? 'queue' : score.credit > 0 ? 'alert' : 'read'} title={score.credit >= 1 ? 'FULL CREDIT' : score.credit > 0 ? 'PARTLY THERE' : 'OFF TARGET'} testID="gym-feedback">
            <Marker style={{ fontSize: 16 }}>{score.feedback}</Marker>
            {item.steps.map((st, i) => (
              <Marker key={i} style={{ fontSize: 15, color: BOARD.faint }}>{`${i + 1}. ${st}`}</Marker>
            ))}
          </BoardCard>
        )}
        {!s.checked ? (
          <BoardBtn testID="gym-check" pen="write" filled label="Check my estimate" disabled={s.guess === null} onPress={() => dispatch({ type: 'check' })} />
        ) : (
          <BoardBtn testID="gym-next" pen="write" filled label={s.index + 1 >= drill.items.length ? 'See my result' : 'Next sum'} onPress={() => dispatch({ type: 'next' })} />
        )}
      </ScrollView>
    </BoardScreen>
  );
}
