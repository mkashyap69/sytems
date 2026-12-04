// Interview Sprint (Pro): a day-by-day plan up to the interview date, built from weak concepts and readiness, with a countdown
// and a readiness trend. The plan comes from @stackopolis/dojo/sprint; progress is read from the event log, so doing the work
// (Morning Rounds, a level, a drill, a mock interview, a gate) ticks the plan off with no extra bookkeeping.
import type { CallResult, Entitlements } from '@stackopolis/api-client';
import { SPRINT_LENGTHS, dayFor, isSprintDate, planSprint, readinessTrend, sprintAddDays, sprintDiffDays, sprintProgress, type SprintLength, type SprintTask } from '@stackopolis/dojo/sprint';
import { localDate } from '@stackopolis/game-core/core';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import '../../generated/i18n/ns/sprint';
import { formatDate, formatPercent, k, t } from '../i18n';
import { contentIndex, useContent } from '../level/content';
import { built, curriculum, neverTestedOut, usePlayer } from '../progress';
import { aiApi } from '../services/loader';
import { chaptersCovered, gateStatus, nothingToSkip } from '../gates/gates';
import { BOARD, BoardBtn, BoardCard, BoardScreen, Marker, MARKER_FONT } from '../ui/board';
import { capstoneOfDrill } from '../dojo/interviewFlow';
import { readinessView } from '../dojo/readiness';
import { endSprint, noteReadiness, startSprint, useSprintPrefs } from './store';
import { accessFrom, activityFromEvents, sprintInputFor, type SprintContent } from './view';
import { C } from '../ui/theme';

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
    <BoardScreen testID="sprint">
      <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <Marker style={{ fontSize: 28, fontWeight: '600', letterSpacing: -0.5, lineHeight: 38 }}>{t('sprint.title')}</Marker>
          <BoardBtn testID="sprint-back" small pen="ink" label={t('sprint.back')} onPress={() => router.dismissTo('/dojo')} />
        </View>
        <Marker style={{ color: C.sub }}>{t('sprint.intro')}</Marker>
        {access === 'checking' && <Marker testID="sprint-checking">{t('sprint.checking')}</Marker>}
        {access === 'allowed' && <Plan />}
        {access === 'upsell' && (
          <BoardCard title={t('sprint.proTitle')} pen="alert" testID="sprint-upsell">
            <Marker style={{ fontWeight: '800', fontSize: 19 }}>{t('sprint.upsellHeadline')}</Marker>
            <Marker>{t('sprint.upsellBody')}</Marker>
            <Marker style={SUB}>{t('sprint.upsellFree')}</Marker>
            <BoardBtn testID="sprint-see-plans" pen="write" label={t('sprint.seePlans')} onPress={() => router.push('/plans')} />
          </BoardCard>
        )}
        {access === 'sign-in' && (
          <BoardCard title={t('sprint.signInTitle')} pen="write" testID="sprint-sign-in">
            <Marker>{t('sprint.signInBody')}</Marker>
            <BoardBtn testID="sprint-go-profile" pen="write" label={t('sprint.goToProfile')} onPress={() => router.push('/profile')} />
          </BoardCard>
        )}
        {access === 'offline' && (
          <BoardCard title={t('sprint.offlineTitle')} pen="alert" testID="sprint-offline">
            <Marker>{t('sprint.offlineBody')}</Marker>
            <BoardBtn testID="sprint-retry" pen="ink" label={t('sprint.tryAgain')} onPress={() => setAttempt((n) => n + 1)} />
          </BoardCard>
        )}
      </ScrollView>
    </BoardScreen>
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

  if (!loaded || !ready) return <Marker testID="sprint-loading">{t('sprint.settingUp')}</Marker>;
  if (!prefs.targetDate || !plan || plan.status === 'invalid') return <Setup today={today} />;
  if (plan.status === 'expired') {
    return (
      <BoardCard title={t('sprint.expiredTitle')} pen="alert" testID="sprint-expired">
        <Marker>{t('sprint.expiredBody', { date: formatDate(prefs.targetDate) })}</Marker>
        <BoardBtn testID="sprint-new" pen="write" label={t('sprint.planNew')} onPress={() => void endSprint()} />
      </BoardCard>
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
      <BoardCard title={t('sprint.countdownTitle')} pen="write" testID="sprint-countdown">
        <Marker testID="sprint-days-left" style={{ fontSize: 28, fontWeight: '600', letterSpacing: -0.5 }}>
          {plan.countdown === 0 ? t('sprint.today') : t('sprint.daysToGo', { n: plan.countdown })}
        </Marker>
        <Marker style={SUB}>{t('sprint.interviewOn', { date: formatDate(plan.targetDate), length: prefs.length })}</Marker>
        <Marker testID="sprint-status" style={SUB}>
          {plan.status === 'upcoming' ? t('sprint.startsOn', { date: formatDate(plan.startDate) }) : t('sprint.progress', { done: progress.completeDays, days: Math.max(1, dayIndex + 1) })}
        </Marker>
      </BoardCard>

      <BoardCard title={t('sprint.trendTitle')} pen="queue" testID="sprint-trend">
        <Marker testID="sprint-readiness" style={{ fontSize: 22, fontWeight: '800' }}>{t('sprint.readinessNow', { pct: formatPercent(overall) })}</Marker>
        <Marker testID="sprint-trend-line" style={SUB}>
          {trend.direction === 'up'
            ? t('sprint.trendUp', { points })
            : trend.direction === 'down'
              ? t('sprint.trendDown', { points })
              : trend.direction === 'flat'
                ? t('sprint.trendFlat')
                : t('sprint.trendNone')}
        </Marker>
      </BoardCard>

      {day && (
        <BoardCard title={plan.status === 'upcoming' ? t('sprint.firstDayTitle', { total: plan.days.length }) : t('sprint.todayTitle', { number: day.number, total: plan.days.length })} pen="read" testID="sprint-today">
          <Marker style={SUB}>{t(PHASE_KEYS[day.phase])}</Marker>
          {day.tasks.map((task, i) => {
            const done = progress.done[dayIndex]?.[i] ?? false;
            return (
              <View key={i} testID={`sprint-task-${i}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <Marker style={{ flex: 1, minWidth: 160, textDecorationLine: done ? 'line-through' : 'none' }}>{`${done ? t('sprint.done') : t('sprint.todo')}: ${label(task)}`}</Marker>
                {task.kind !== 'rest' && !done && <BoardBtn testID={`sprint-go-${i}`} small pen="write" label={t('sprint.go')} onPress={() => open(task)} />}
              </View>
            );
          })}
          <Marker style={SUB}>{t('sprint.minutes', { n: day.minutes })}</Marker>
        </BoardCard>
      )}

      <BoardCard title={t('sprint.planTitle')} pen="ink" testID="sprint-plan">
        {plan.days.map((d, i) => (
          <View key={d.date} testID={`sprint-day-${d.number}`} style={{ borderLeftWidth: 3, borderLeftColor: d === day ? C.write : BOARD.frame, paddingLeft: 10, gap: 2 }}>
            <Marker style={{ fontWeight: '800', fontFamily: MARKER_FONT }}>{t('sprint.dayLine', { number: d.number, date: formatDate(d.date, { month: 'short', day: 'numeric' }) })}</Marker>
            <Marker style={SUB}>{d.tasks.map(label).join('; ')}</Marker>
            {i < dayIndex && !(progress.done[i] ?? []).every(Boolean) && <Marker style={SUB}>{t('sprint.missed')}</Marker>}
          </View>
        ))}
      </BoardCard>

      <BoardBtn testID="sprint-change" pen="ink" label={t('sprint.change')} onPress={() => void endSprint()} />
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
    <BoardCard title={t('sprint.setupTitle')} pen="write" testID="sprint-setup">
      <Marker>{t('sprint.setupBody')}</Marker>
      <Marker style={{ fontWeight: '800' }}>{t('sprint.lengthLabel')}</Marker>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        {SPRINT_LENGTHS.map((l) => (
          <BoardBtn key={l} testID={`sprint-length-${l}`} small pen="write" selected={length === l} label={t('sprint.lengthOption', { n: l })} onPress={() => pick(l)} />
        ))}
      </View>
      <Marker style={{ fontWeight: '800' }}>{t('sprint.dateLabel')}</Marker>
      <TextInput
        testID="sprint-date"
        accessibilityLabel={t('sprint.dateLabel')}
        value={date}
        onChangeText={setDate}
        placeholder={t('sprint.datePlaceholder')}
        autoCapitalize="none"
        style={{ borderWidth: 1, borderColor: BOARD.frame, borderRadius: 10, padding: 10, fontSize: 17, backgroundColor: C.raised, color: C.ink, fontFamily: MARKER_FONT }}
      />
      {!valid && <Marker testID="sprint-date-error" style={{ color: C.badText }}>{t('sprint.dateInvalid')}</Marker>}
      <BoardBtn testID="sprint-start" pen="queue" filled disabled={!valid} label={t('sprint.start')} onPress={() => void startSprint(date, length, today)} />
    </BoardCard>
  );
}
