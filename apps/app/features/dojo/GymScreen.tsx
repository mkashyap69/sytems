// The Estimation Gym: quick back-of-envelope sums, one at a time, graded on order of magnitude (within 2x is full credit).
import type { EstimationDrill } from '@stackopolis/content-schema';
import { useRouter } from 'expo-router';
import { useEffect, useReducer, useRef, useState } from 'react';
import { View } from 'react-native';
import { randomUuid } from '../../platform/uuid';
import { EstimateField } from '../estimate/EstimateField';
import { scaleFor } from '../estimate/logScale';
import { useContent } from '../level/content';
import { record } from '../progress';
import { Btn, Mono, Panel, Txt } from '../ui/kit';
import { DojoHeader, DojoShell, DoorBar } from './ui';
import { C, MONO } from '../ui/theme';
import { CATEGORY_LABEL, checkItem, gymEvent, initGym, itemOf, nextItem, setGuess, summarize, type GymState } from './gym';
import { pct } from './readiness';
import { t } from '../i18n';

export function GymScreen({ id }: { id: string }) {
  const full = useContent();
  const router = useRouter();
  if (!full) return <DojoShell testID="gym-loading"><Txt style={{ color: C.sub }}>{t('practice.gymScreen.settingUpTheBoard')}</Txt></DojoShell>;
  const drill = full.estimationDrill[id];
  if (!drill)
    return (
      <DojoShell testID="gym-missing">
        <Txt>{t('practice.gymScreen.thereIsNoGymCalled', { id })}</Txt>
        <Btn label={t('practice.gymScreen.backToTheDojo')} onPress={() => router.dismissTo('/dojo')} />
      </DojoShell>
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
  const leave = () => router.dismissTo('/dojo');

  if (summary) {
    return (
      <DojoShell testID="gym-summary" header={<DojoHeader title={drill.title} subtitle={t('practice.gymScreen.estimationGym')} onClose={leave} closeTestID="gym-exit" closeLabel={t('practice.gymScreen.leaveTheGym')} />}>
        <Txt accessibilityRole="header" style={{ fontSize: 24, fontWeight: '600', letterSpacing: -0.4 }}>{t('practice.gymScreen.gymSessionDone')}</Txt>
        <Panel title={t('practice.gymScreen.result')} style={{ padding: 18 }}>
          <Mono testID="gym-credit" style={{ fontSize: 40, letterSpacing: -1.2 }}>{t('practice.gymScreen.credit', { v1: pct(summary.credit) })}</Mono>
          <Txt testID="gym-full" style={{ fontSize: 15, color: C.sub }}>{t('practice.gymScreen.ofInTheRightRange', { fullCredit: summary.fullCredit, total: summary.total })}</Txt>
        </Panel>
        {summary.byCategory.length > 1 && (
          <Panel title={t('practice.gymScreen.byKindOfSum')}>
            {summary.byCategory.map((c) => (
              <View key={c.category} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <Txt style={{ fontSize: 14, flex: 1 }}>{CATEGORY_LABEL[c.category] ?? c.category}</Txt>
                <Mono style={{ fontSize: 13, color: C.sub }}>{`${pct(c.credit)} (${c.count})`}</Mono>
              </View>
            ))}
            {summary.weakest && <Txt testID="gym-weakest" style={{ fontWeight: '500', fontSize: 14 }}>{t('practice.gymScreen.practiceNext', { v1: CATEGORY_LABEL[summary.weakest] ?? summary.weakest })}</Txt>}
          </Panel>
        )}
        {drill.numbersToRemember.length > 0 && (
          <Panel title={t('practice.gymScreen.numbersToRemember')} testID="gym-numbers">
            {drill.numbersToRemember.map((n, i) => (
              <Mono key={i} style={{ fontSize: 13, lineHeight: 20 }}>{`- ${n}`}</Mono>
            ))}
          </Panel>
        )}
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn testID="gym-done" label={t('practice.gymScreen.backToTheDojo')} onPress={leave} />
          <Btn testID="gym-again" tone="secondary" label={t('practice.gymScreen.goAgain')} onPress={() => { recorded.current = false; dispatch({ type: 'restart' }); }} />
        </View>
      </DojoShell>
    );
  }

  const item = itemOf(drill, s)!;
  const score = s.scores[item.id];
  const header = (
    <DojoHeader title={drill.title} subtitle={t('practice.gymScreen.estimationGym')} onClose={leave} closeTestID="gym-exit" closeLabel={t('practice.gymScreen.leaveTheGym')}>
      <DoorBar total={drill.items.length} done={s.index} here={s.index} label={t('practice.gymScreen.gymProgress')} lineTestID="gym-count" line={t('practice.gymScreen.sumOf', { n: s.index + 1, total: drill.items.length })} />
    </DojoHeader>
  );
  return (
    <DojoShell testID="gym" header={header}>
      <Txt testID="gym-scenario" style={{ fontSize: 20, fontWeight: '600', lineHeight: 28, letterSpacing: -0.2 }}>{item.scenario}</Txt>
      <Panel title={CATEGORY_LABEL[item.category] ?? item.category}>
        <Txt style={{ fontWeight: '500', fontSize: 16 }}>{item.plainLabel}</Txt>
        <Txt style={{ fontSize: 13, color: C.muted }}>{t('practice.gymScreen.realTermUnit', { label: item.label, unit: item.unit })}</Txt>
        <EstimateField id={item.id} scale={scaleFor(item)} unit={item.unit} value={s.guess} disabled={s.checked} fontFamily={MONO} onChange={(v) => dispatch({ type: 'guess', v })} />
      </Panel>
      {score && (
        <Panel testID="gym-feedback">
          <Txt style={{ fontSize: 12, letterSpacing: 0.8, fontWeight: '600', color: score.credit >= 1 ? C.goodText : score.credit > 0 ? C.sub : C.badText }}>{score.credit >= 1 ? t('practice.gymScreen.fullCredit') : score.credit > 0 ? t('practice.gymScreen.partlyThere') : t('practice.gymScreen.offTarget')}</Txt>
          <Txt style={{ fontSize: 15, lineHeight: 23 }}>{score.feedback}</Txt>
          {item.steps.map((st, i) => (
            <Mono key={i} style={{ fontSize: 13, lineHeight: 20, color: C.sub }}>{`${i + 1}. ${st}`}</Mono>
          ))}
        </Panel>
      )}
      {!s.checked ? (
        <Btn testID="gym-check" label={t('practice.gymScreen.checkMyEstimate')} disabled={s.guess === null} onPress={() => dispatch({ type: 'check' })} />
      ) : (
        <Btn testID="gym-next" label={s.index + 1 >= drill.items.length ? t('practice.gymScreen.seeMyResult') : t('practice.gymScreen.nextSum')} onPress={() => dispatch({ type: 'next' })} />
      )}
    </DojoShell>
  );
}
