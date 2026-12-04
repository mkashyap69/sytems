// Daily Incident: today's puzzle from the server (or an offline practice one), played on the shared build canvas,
// then the design is submitted so the server can re-run it and rank it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { streakInfo } from '@stackopolis/game-core/core';
import type { Goal } from '@stackopolis/sim-engine';
import type { BuildRun } from '../canvas/BuildCanvas';
import { LazyBuildCanvas as BuildCanvas } from '../canvas/LazyBuildCanvas';
import type { Engine } from '../engine/load';
import { describeGoal } from '../level/goals';
import { record, usePlayer } from '../progress';
import { appNow } from '../progress/clock';
import { engagementApi } from '../services/loader';
import { Btn, Mono, Panel, StarRow, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import {
  DAILY_PALETTE,
  DAILY_STARTER,
  leaderboardView,
  practiceNotice,
  practicePuzzle,
  practiceReasonOf,
  puzzleFromServer,
  shareInputFor,
  submissionOf,
  submitView,
  utcDate,
  type DailyPuzzle,
  type LeaderboardView,
  type SubmitView,
} from './daily';
import { ScreenFrame } from './ScreenFrame';
import { LazyShareCard as ShareCard } from './LazyShareCard';
import { t } from '../i18n';

type Stage = 'brief' | 'play' | 'posted';
interface Loaded {
  puzzle: DailyPuzzle;
  /** Plain-words reason the practice puzzle is shown, or null for the real one. */
  notice: string | null;
}

export function DailyScreen() {
  const router = useRouter();
  const { state, now } = usePlayer();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [stage, setStage] = useState<Stage>('brief');
  const [attempt, setAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<{ view: SubmitView; run: BuildRun; board: LeaderboardView | null } | null>(null);
  const [note, setNote] = useState<SubmitView | null>(null);
  const [showShare, setShowShare] = useState(false);
  const recorded = useRef(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      const res = await engagementApi.getDailyIncident();
      const real = res.ok ? puzzleFromServer(res.data) : null;
      if (!live) return;
      if (real) setLoaded({ puzzle: real, notice: null });
      else setLoaded({ puzzle: practicePuzzle(utcDate(appNow())), notice: practiceNotice(res.ok ? 'error' : (practiceReasonOf(res) ?? 'error')) });
    })();
    return () => {
      live = false;
    };
  }, []);

  const puzzle = loaded?.puzzle;
  const execute = useCallback(
    (engine: Engine, spec: Parameters<Engine['buildGraph']>[0]) => {
      const { buildGraph, evaluate, explain, simulate } = engine;
      const graph = buildGraph(spec);
      const result = simulate(graph, puzzle!.sim, { seed: puzzle!.seed });
      const evaluation = evaluate(graph, result, puzzle!.goals);
      return { graph, result, evaluation, lines: explain(graph, result, { reliability: puzzle!.goals.some((g: Goal) => g.type === 'noSinglePointOfFailure') }) };
    },
    [puzzle],
  );

  const onResult = useCallback(
    (run: BuildRun) => {
      setNote(null);
      // Fixing the day's incident counts as one applied-concept event per day (feeds the Night shift achievement).
      if (run.evaluation.passed && !recorded.current && puzzle) {
        recorded.current = true;
        record({ id: `daily:${puzzle.date}`, type: 'ConceptApplied', conceptId: 'daily-incident', context: 'incident', correct: true });
      }
    },
    [puzzle],
  );

  const submit = async (run: BuildRun) => {
    if (!puzzle || submitting) return;
    setSubmitting(true);
    const res = await engagementApi.submitDailyIncident(submissionOf(puzzle.date, run));
    const view = submitView(res);
    setSubmitting(false);
    if (view.kind === 'posted') {
      const lb = await engagementApi.getDailyIncidentLeaderboard(puzzle.date);
      setOutcome({ view, run, board: lb.ok ? leaderboardView(lb.data) : null });
      setStage('posted');
    } else if (view.kind === 'differs') {
      setOutcome({ view, run, board: null });
      setStage('posted');
    } else {
      setNote(view);
    }
  };

  const streak = streakInfo(state, now).current;

  if (!loaded || !puzzle) {
    return (
      <ScreenFrame title={t('community.dailyScreen.dailyIncident')} testID="daily">
        <Txt testID="daily-loading" style={{ color: C.sub }}>{t('community.dailyScreen.fetchingTodaySIncident')}</Txt>
      </ScreenFrame>
    );
  }

  if (stage === 'brief') {
    return (
      <ScreenFrame title={t('community.dailyScreen.dailyIncident')} testID="daily">
        <Panel testID="daily-brief" title={t('community.dailyScreen.incident', { number: puzzle.number })} style={{ padding: 18, gap: 10 }}>
          <Txt testID="daily-title" accessibilityRole="header" style={{ fontSize: 24, fontWeight: '600', letterSpacing: -0.4 }}>{puzzle.title}</Txt>
          <Txt testID="daily-brief-text" style={{ lineHeight: 24, color: C.sub }}>{puzzle.brief}</Txt>
        </Panel>
        <Panel title={t('community.dailyScreen.goals')}>
          {puzzle.goals.map((g, i) => (
            <Txt key={i} testID={`daily-goal-${i}`} style={{ fontSize: 14, lineHeight: 21 }}>{`- ${describeGoal({ goal: g, passed: false, actual: 0 }).label}`}</Txt>
          ))}
          <Txt style={{ fontSize: 13, color: C.muted, marginTop: 4 }}>{t('community.dailyScreen.everyoneGetsTheSamePuzzle')}</Txt>
        </Panel>
        {loaded.notice && (
          <View testID="daily-notice" style={{ gap: 10, padding: 14, borderRadius: 14, backgroundColor: C.warnBg }}>
            <Txt style={{ fontWeight: '500', color: C.warnText, lineHeight: 22 }}>{loaded.notice}</Txt>
            {loaded.puzzle.practice && <Btn testID="daily-go-profile" small tone="secondary" label={t('community.dailyScreen.goToProfileToSign')} onPress={() => router.push('/profile')} style={{ alignSelf: 'flex-start' }} />}
          </View>
        )}
        <Btn testID="daily-start" label={t('community.dailyScreen.startBuilding')} onPress={() => setStage('play')} />
      </ScreenFrame>
    );
  }

  if (stage === 'posted' && outcome) {
    const v = outcome.view;
    const verified = v.kind === 'posted' || v.kind === 'differs' ? v.verified : null;
    return (
      <ScreenFrame title={t('community.dailyScreen.dailyIncident')} testID="daily">
        <Panel testID="daily-posted" title={t('community.dailyScreen.incident2', { number: puzzle.number, title: puzzle.title })} style={{ padding: 18, gap: 10 }}>
          <Txt testID="daily-submit-message" style={{ fontSize: 18, fontWeight: '600', lineHeight: 26 }}>{v.message}</Txt>
          {verified && (
            <View testID="daily-verified" style={{ gap: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: C.line }}>
              <Txt style={{ fontSize: 12, color: C.muted }}>{v.kind === 'differs' ? t('community.dailyScreen.theTownHallSNumbers') : t('community.dailyScreen.verifiedResult')}</Txt>
              <StarRow stars={verified.stars} size={26} testID="daily-verified-stars" />
              <Mono testID="daily-verified-cost" style={{ fontSize: 14 }}>{t('community.dailyScreen.costPerMonth', { v1: Math.round(verified.costPerMonth) })}</Mono>
              <Mono testID="daily-verified-p99" style={{ fontSize: 14 }}>{t('community.dailyScreen.slowest1In100Orders', { v1: Math.round(verified.p99Ms) })}</Mono>
              <Mono style={{ fontSize: 14 }}>{t('community.dailyScreen.failedOrders', { v1: (verified.errorRate * 100).toFixed(1) })}</Mono>
              <Txt style={{ fontWeight: '600', color: verified.passed ? C.goodText : C.badText }}>{verified.passed ? t('community.dailyScreen.goalsMet') : t('community.dailyScreen.goalsNotMet')}</Txt>
            </View>
          )}
        </Panel>

        {outcome.board && (
          <View testID="daily-leaderboard" style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Txt style={{ fontWeight: '600', fontSize: 15 }}>{t('community.dailyScreen.todaySLeaderboard')}</Txt>
              {outcome.board.myRank !== null && <Mono testID="daily-my-rank" style={{ fontSize: 13 }}>{t('community.dailyScreen.yourRank', { myRank: outcome.board.myRank })}</Mono>}
            </View>
            {outcome.board.empty && <Txt style={{ color: C.sub }}>{t('community.dailyScreen.nobodyHasPostedYet')}</Txt>}
            <View style={{ borderRadius: 14, borderWidth: 1, borderColor: C.line, overflow: 'hidden' }}>
              {outcome.board.rows.map((r, i, all) => (
                <View key={r.rank} testID={`board-row-${r.rank}`} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: r.isMe ? '#16181D' : 'transparent', borderBottomWidth: i === all.length - 1 && !outcome.board?.me ? 0 : 1, borderBottomColor: C.line }}>
                  <Mono style={{ width: 24, color: r.isMe ? C.ink : C.muted }}>{String(r.rank)}</Mono>
                  <Txt style={{ fontWeight: r.isMe ? '600' : '400', width: 56 }}>{r.name}</Txt>
                  <Mono style={{ flex: 1, fontSize: 12, color: C.sub, textAlign: 'right' }}>{t('community.dailyScreen.of3Stars', { stars: r.stars, cost: r.cost, p99: r.p99 })}</Mono>
                </View>
              ))}
              {outcome.board.me && (
                <View testID="board-row-me" style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#16181D' }}>
                  <Mono style={{ width: 24 }}>{String(outcome.board.me.rank)}</Mono>
                  <Txt style={{ fontWeight: '600', width: 56 }}>{t('community.dailyScreen.you')}</Txt>
                  <Mono style={{ flex: 1, fontSize: 12, color: C.sub, textAlign: 'right' }}>{t('community.dailyScreen.of3Stars', { stars: outcome.board.me.stars, cost: outcome.board.me.cost, p99: outcome.board.me.p99 })}</Mono>
                </View>
              )}
            </View>
          </View>
        )}

        {v.kind === 'posted' && <ShareCard testID="daily-share-card" input={shareInputFor(puzzle.date, outcome.run, streak)} />}

        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn testID="daily-home" label={t('community.dailyScreen.backToTown')} onPress={() => router.dismissTo('/')} />
          <Btn
            testID="daily-play-again"
            tone="secondary"
            label={v.kind === 'differs' ? t('community.dailyScreen.adjustAndRunAgain') : t('community.dailyScreen.tryForABetterDesign')}
            onPress={() => {
              setAttempt((a) => a + 1);
              setStage('play');
              setOutcome(null);
            }}
          />
        </View>
      </ScreenFrame>
    );
  }

  return (
    <ScreenFrame title={t('community.dailyScreen.incident3', { number: puzzle.number })} testID="daily" scroll={false}>
      <BuildCanvas
        key={attempt}
        starter={DAILY_STARTER}
        palette={DAILY_PALETTE}
        prompt={puzzle.brief}
        execute={execute}
        allowHard={false}
        onResult={onResult}
        renderResultActions={(run, tryAgain) => (
          <View style={{ gap: 8, width: '100%' }}>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {run.evaluation.passed && !puzzle.practice && (
                <Btn testID="daily-submit" label={submitting ? t('community.dailyScreen.posting') : t('community.dailyScreen.postMyScore')} disabled={submitting} onPress={() => void submit(run)} />
              )}
              {run.evaluation.passed && <Btn testID="daily-share" small tone="secondary" label={showShare ? t('community.dailyScreen.hideCard') : t('community.dailyScreen.shareResult')} onPress={() => setShowShare((s) => !s)} />}
              <Btn testID={run.evaluation.passed ? 'run-again' : 'try-again'} small tone="secondary" label={run.evaluation.passed ? t('community.dailyScreen.adjustAndRunAgain') : t('community.dailyScreen.tryAgain')} onPress={tryAgain} />
            </View>
            {puzzle.practice && <Txt testID="daily-sign-in" style={{ fontWeight: '700' }}>{loaded.notice?.startsWith('Sign in') ? t('community.dailyScreen.signInToPostYour') : t('community.dailyScreen.thisWasPracticeSoNo')}</Txt>}
            {note && (
              <View testID="daily-note" style={{ gap: 6 }}>
                <Txt style={{ fontWeight: '700' }}>{note.message}</Txt>
                {note.kind === 'sign-in' && <Btn small tone="secondary" label={t('community.dailyScreen.goToProfileToSign')} onPress={() => router.push('/profile')} />}
              </View>
            )}
            {showShare && run.evaluation.passed && <ShareCard testID="daily-share-card" input={shareInputFor(puzzle.date, run, streak)} />}
          </View>
        )}
      />
    </ScreenFrame>
  );
}
