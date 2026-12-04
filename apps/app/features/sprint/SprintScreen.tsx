// Interview Sprint (Pro): a day-by-day plan up to the interview date, built from weak concepts and readiness, with a countdown
// and a readiness trend. The plan comes from @stackopolis/dojo/sprint; progress is read from the event log, so doing the work
// (Morning Rounds, a level, a drill, a mock interview, a gate) ticks the plan off with no extra bookkeeping.
import type { CallResult, Entitlements } from '@stackopolis/api-client';
import { SPRINT_LENGTHS, dayFor, isSprintDate, planSprint, readinessTrend, sprintAddDays, sprintDiffDays, sprintProgress, type SprintLength, type SprintTask } from '@stackopolis/dojo/sprint';
import { localDate } from '@stackopolis/game-core/core';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { TextInput, View } from 'react-native';
import '../../generated/i18n/ns/sprint';
import { formatDate, formatPercent, k, t } from '../i18n';
import { contentIndex, useContent } from '../level/content';
import { built, curriculum, neverTestedOut, usePlayer } from '../progress';
import { aiApi } from '../services/loader';
import { chaptersCovered, gateStatus, nothingToSkip } from '../gates/gates';
import { Btn, Panel, Txt } from '../ui/kit';
import { DojoHeader, DojoShell } from '../dojo/ui';
import { capstoneOfDrill } from '../dojo/interviewFlow';
import { readinessView } from '../dojo/readiness';
import { endSprint, noteReadiness, startSprint, useSprintPrefs } from './store';
import { accessFrom, activityFromEvents, sprintInputFor, type SprintContent } from './view';
import { C, MONO } from '../ui/theme';

const CONCEPT_IDS = contentIndex.conceptIds;
const DRILLS = Object.values(contentIndex.drill ?? {});
const PHASE_KEYS = { build: k('sprint.phase.build'), sharpen: k('sprint.phase.sharpen'), taper: k('sprint.phase.taper'), interview: k('sprint.phase.interview') } as const;
const SUB = { fontSize: 14, color: C.sub } as const;

export function SprintScreen() {
  const router = useRouter();
  const [ent, setEnt] = useState<CallResult<Entitlements> | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setEnt(null);
    void aiApi.getEntitlements().then(
      (r) => live && setEnt(r),
      () => live && setEnt({ ok: false, reason: 'offline' }),
    );
    return () => {
      live = false;
    };
  }, [attempt]);
  const access = accessFrom(ent);

  return (
    <DojoShell testID="sprint" header={<DojoHeader title={t('sprint.title')} subtitle={t('sprint.subtitle')} onClose={() => router.dismissTo('/dojo')} closeTestID="sprint-back" closeLabel={t('sprint.back')} />}>
        <Txt style={{ color: C.sub, lineHeight: 22 }}>{t('sprint.intro')}</Txt>
        {access === 'checking' && <Txt testID="sprint-checking">{t('sprint.checking')}</Txt>}
        {access === 'allowed' && <Plan />}
        {access === 'upsell' && (
          <Panel title={t('sprint.proTitle')} testID="sprint-upsell">
            <Txt style={{ fontWeight: '800', fontSize: 19 }}>{t('sprint.upsellHeadline')}</Txt>
            <Txt>{t('sprint.upsellBody')}</Txt>
            <Txt style={SUB}>{t('sprint.upsellFree')}</Txt>
            <Btn testID="sprint-see-plans" label={t('sprint.seePlans')} onPress={() => router.push('/plans')} />
          </Panel>
        )}
        {access === 'sign-in' && (
          <Panel title={t('sprint.signInTitle')} testID="sprint-sign-in">
            <Txt>{t('sprint.signInBody')}</Txt>
            <Btn testID="sprint-go-profile" label={t('sprint.goToProfile')} onPress={() => router.push('/profile')} />
          </Panel>
        )}
        {access === 'offline' && (
          <Panel title={t('sprint.offlineTitle')} testID="sprint-offline">
            <Txt>{t('sprint.offlineBody')}</Txt>
            <Btn testID="sprint-retry" tone="secondary" label={t('sprint.tryAgain')} onPress={() => setAttempt((n) => n + 1)} />
          </Panel>
        )}
    </DojoShell>
  );
}

function useSprintContent(): SprintContent {
  return useMemo(() => {
    const levelConcepts = (id: string): readonly string[] => contentIndex.level[id]?.concepts ?? [];
    const gateRefs = Object.values(contentIndex.gate ?? {});
    return {
      conceptIds: CONCEPT_IDS,
      drills: DRILLS,
      gates: [],
      conceptsOfLevel: levelConcepts,
      levelsOfConcept: built.levelsOfConcept,
      gatesOfChapter: (chapterId: string) => gateRefs.filter((g) => !g.chapter || g.chapter === chapterId).map((g) => g.id),
    };
  }, []);
}

function Plan() {
  const router = useRouter();
  const { state, events, now, ready } = usePlayer();
  const full = useContent();
  const { prefs, loaded } = useSprintPrefs();
  const base = useSprintContent();
  const today = localDate(now, state.settings.tz);

  const content = useMemo<SprintContent>(() => {
    const open = Object.values(contentIndex.gate ?? {}).filter((g) => gateStatus(curriculum, state, g) === 'open' && !nothingToSkip(curriculum, state, g, neverTestedOut));
    return { ...base, gates: open.map((g) => ({ id: g.id, levelIds: chaptersCovered(curriculum, g).flatMap((c) => c.levelIds) })) };
  }, [base, state]);

  const overall = useMemo(() => readinessView(state, events, CONCEPT_IDS, DRILLS).overall.readiness, [state, events]);
  useEffect(() => {
    if (ready && loaded && prefs.targetDate) void noteReadiness(today, overall);
  }, [ready, loaded, prefs.targetDate, today, overall]);

  const plan = useMemo(
    () =>
      prefs.targetDate
        ? planSprint(sprintInputFor({ today, targetDate: prefs.targetDate, length: prefs.length, state, events, content, aiAvailable: true }))
        : null,
    [prefs.targetDate, prefs.length, today, state, events, content],
  );

  if (!loaded || !ready) return <Txt testID="sprint-loading">{t('sprint.settingUp')}</Txt>;
  if (!prefs.targetDate || !plan || plan.status === 'invalid') return <Setup today={today} />;
  if (plan.status === 'expired') {
    return (
      <Panel title={t('sprint.expiredTitle')} testID="sprint-expired">
        <Txt>{t('sprint.expiredBody', { date: formatDate(prefs.targetDate) })}</Txt>
        <Btn testID="sprint-new" label={t('sprint.planNew')} onPress={() => void endSprint()} />
      </Panel>
    );
  }

  const activity = activityFromEvents(events, state.settings.tz, content);
  const progress = sprintProgress(plan, today, activity);
  const day = dayFor(plan, today);
  const dayIndex = day ? plan.days.indexOf(day) : -1;
  const trend = readinessTrend(prefs.history, prefs.startedOn ?? undefined);
  const points = Math.round(Math.abs(trend.delta) * 100);
  const titleOfConcept = (id: string) => full?.concept[id]?.title ?? id;

  const open = (task: SprintTask) => {
    switch (task.kind) {
      case 'rounds':
        return router.push('/review');
      case 'concept':
        return router.push(task.levelId ? `/level/${task.levelId}` : '/path');
      case 'drill':
        return router.push(`/dojo/drill/${task.systemId}`);
      case 'ai':
        return router.push(`/dojo/interview/${capstoneOfDrill(task.systemId)}`);
      case 'gate':
        return router.push(`/gate/${task.gateId}`);
      case 'rest':
        return undefined;
    }
  };
  const label = (task: SprintTask): string => {
    switch (task.kind) {
      case 'rounds':
        return t('sprint.task.rounds', { count: task.count });
      case 'concept':
        return t('sprint.task.concept', { concept: titleOfConcept(task.conceptId) });
      case 'drill':
        return t('sprint.task.drill', { system: contentIndex.drill?.[task.systemId]?.system ?? task.systemId });
      case 'ai':
        return t('sprint.task.ai', { system: contentIndex.drill?.[task.systemId]?.system ?? task.systemId });
      case 'gate':
        return t('sprint.task.gate', { gate: contentIndex.gate?.[task.gateId]?.title ?? task.gateId });
      case 'rest':
        return t('sprint.task.rest');
    }
  };

  return (
    <>
      <Panel title={t('sprint.countdownTitle')} testID="sprint-countdown">
        <Txt testID="sprint-days-left" style={{ fontSize: 32, fontFamily: MONO, letterSpacing: -1 }}>
          {plan.countdown === 0 ? t('sprint.today') : t('sprint.daysToGo', { n: plan.countdown })}
        </Txt>
        <Txt style={SUB}>{t('sprint.interviewOn', { date: formatDate(plan.targetDate), length: prefs.length })}</Txt>
        <Txt testID="sprint-status" style={SUB}>
          {plan.status === 'upcoming' ? t('sprint.startsOn', { date: formatDate(plan.startDate) }) : t('sprint.progress', { done: progress.completeDays, days: Math.max(1, dayIndex + 1) })}
        </Txt>
      </Panel>

      <Panel title={t('sprint.trendTitle')} testID="sprint-trend">
        <Txt testID="sprint-readiness" style={{ fontSize: 22, fontWeight: '800' }}>{t('sprint.readinessNow', { pct: formatPercent(overall) })}</Txt>
        <Txt testID="sprint-trend-line" style={SUB}>
          {trend.direction === 'up'
            ? t('sprint.trendUp', { points })
            : trend.direction === 'down'
              ? t('sprint.trendDown', { points })
              : trend.direction === 'flat'
                ? t('sprint.trendFlat')
                : t('sprint.trendNone')}
        </Txt>
      </Panel>

      {day && (
        <Panel title={plan.status === 'upcoming' ? t('sprint.firstDayTitle', { total: plan.days.length }) : t('sprint.todayTitle', { number: day.number, total: plan.days.length })} testID="sprint-today">
          <Txt style={SUB}>{t(PHASE_KEYS[day.phase])}</Txt>
          {day.tasks.map((task, i) => {
            const done = progress.done[dayIndex]?.[i] ?? false;
            return (
              <View key={i} testID={`sprint-task-${i}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <Txt style={{ flex: 1, minWidth: 160, textDecorationLine: done ? 'line-through' : 'none' }}>{`${done ? t('sprint.done') : t('sprint.todo')}: ${label(task)}`}</Txt>
                {task.kind !== 'rest' && !done && <Btn testID={`sprint-go-${i}`} small tone="secondary" label={t('sprint.go')} onPress={() => open(task)} />}
              </View>
            );
          })}
          <Txt style={SUB}>{t('sprint.minutes', { n: day.minutes })}</Txt>
        </Panel>
      )}

      <Panel title={t('sprint.planTitle')} testID="sprint-plan">
        {plan.days.map((d, i) => (
          <View key={d.date} testID={`sprint-day-${d.number}`} style={{ borderLeftWidth: 3, borderLeftColor: d === day ? C.ink : C.border, paddingLeft: 10, gap: 2 }}>
            <Txt style={{ fontWeight: '600', fontFamily: MONO, fontSize: 13 }}>{t('sprint.dayLine', { number: d.number, date: formatDate(d.date, { month: 'short', day: 'numeric' }) })}</Txt>
            <Txt style={SUB}>{d.tasks.map(label).join('; ')}</Txt>
            {i < dayIndex && !(progress.done[i] ?? []).every(Boolean) && <Txt style={SUB}>{t('sprint.missed')}</Txt>}
          </View>
        ))}
      </Panel>

      <Btn testID="sprint-change" tone="secondary" label={t('sprint.change')} onPress={() => void endSprint()} />
    </>
  );
}

function Setup({ today }: { today: string }) {
  const [length, setLength] = useState<SprintLength>(14);
  const [date, setDate] = useState(() => sprintAddDays(today, 13));
  const valid = isSprintDate(date) && sprintDiffDays(today, date) >= 0 && sprintDiffDays(today, date) <= 365;
  const pick = (l: SprintLength) => {
    setLength(l);
    setDate(sprintAddDays(today, l - 1)); // the plan's last day is the interview, so it starts today
  };
  return (
    <Panel title={t('sprint.setupTitle')} testID="sprint-setup">
      <Txt>{t('sprint.setupBody')}</Txt>
      <Txt style={{ fontWeight: '800' }}>{t('sprint.lengthLabel')}</Txt>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        {SPRINT_LENGTHS.map((l) => (
          <Btn key={l} testID={`sprint-length-${l}`} small tone="secondary" selected={length === l} label={t('sprint.lengthOption', { n: l })} onPress={() => pick(l)} />
        ))}
      </View>
      <Txt style={{ fontWeight: '800' }}>{t('sprint.dateLabel')}</Txt>
      <TextInput
        testID="sprint-date"
        accessibilityLabel={t('sprint.dateLabel')}
        value={date}
        onChangeText={setDate}
        placeholder={t('sprint.datePlaceholder')}
        autoCapitalize="none"
        style={{ borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 14, minHeight: 46, fontSize: 16, backgroundColor: C.card, color: C.ink, fontFamily: MONO }}
      />
      {!valid && <Txt testID="sprint-date-error" style={{ color: C.badText }}>{t('sprint.dateInvalid')}</Txt>}
      <Btn testID="sprint-start" disabled={!valid} label={t('sprint.start')} onPress={() => void startSprint(date, length, today)} />
    </Panel>
  );
}
