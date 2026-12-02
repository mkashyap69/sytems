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
import { Btn, Card, StarRow, Txt } from '../ui/kit';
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
        <Card testID="daily-brief">
          <Txt style={{ fontSize: 12, fontWeight: '800', color: C.sub }}>{t('community.dailyScreen.incident', { number: puzzle.number })}</Txt>
          <Txt testID="daily-title" style={{ fontSize: 24, fontWeight: '800' }}>{puzzle.title}</Txt>
          <Txt testID="daily-brief-text">{puzzle.brief}</Txt>
          <Txt style={{ fontWeight: '800', marginTop: 6 }}>{t('community.dailyScreen.goals')}</Txt>
          {puzzle.goals.map((g, i) => (
            <Txt key={i} testID={`daily-goal-${i}`} style={{ fontSize: 14 }}>{`- ${describeGoal({ goal: g, passed: false, actual: 0 }).label}`}</Txt>
          ))}
          <Txt style={{ fontSize: 13, color: C.sub }}>{t('community.dailyScreen.everyoneGetsTheSamePuzzle')}</Txt>
        </Card>
        {loaded.notice && (
          <Card testID="daily-notice" style={{ backgroundColor: '#FFF1C2' }}>
            <Txt style={{ fontWeight: '700' }}>{loaded.notice}</Txt>
            {loaded.puzzle.practice && <Btn testID="daily-go-profile" small tone="sand" label={t('community.dailyScreen.goToProfileToSign')} onPress={() => router.push('/profile')} />}
          </Card>
        )}
        <Btn testID="daily-start" label={t('community.dailyScreen.startBuilding')} tone="good" onPress={() => setStage('play')} />
      </ScreenFrame>
    );
  }

  if (stage === 'posted' && outcome) {
    const v = outcome.view;
    const verified = v.kind === 'posted' || v.kind === 'differs' ? v.verified : null;
    return (
      <ScreenFrame title={t('community.dailyScreen.dailyIncident')} testID="daily">
        <Card testID="daily-posted">
          <Txt style={{ fontSize: 12, fontWeight: '800', color: C.sub }}>{t('community.dailyScreen.incident2', { number: puzzle.number, title: puzzle.title })}</Txt>
          <Txt testID="daily-submit-message" style={{ fontSize: 18, fontWeight: '800' }}>{v.message}</Txt>
          {verified && (
            <View testID="daily-verified" style={{ gap: 4 }}>
              <Txt style={{ fontSize: 12, fontWeight: '800', color: C.sub }}>{v.kind === 'differs' ? t('community.dailyScreen.theTownHallSNumbers') : t('community.dailyScreen.verifiedResult')}</Txt>
              <StarRow stars={verified.stars} size={28} testID="daily-verified-stars" />
              <Txt testID="daily-verified-cost">{t('community.dailyScreen.costPerMonth', { v1: Math.round(verified.costPerMonth) })}</Txt>
              <Txt testID="daily-verified-p99">{t('community.dailyScreen.slowest1In100Orders', { v1: Math.round(verified.p99Ms) })}</Txt>
              <Txt>{t('community.dailyScreen.failedOrders', { v1: (verified.errorRate * 100).toFixed(1) })}</Txt>
              <Txt>{verified.passed ? t('community.dailyScreen.goalsMet') : t('community.dailyScreen.goalsNotMet')}</Txt>
            </View>
          )}
        </Card>

        {outcome.board && (
          <Card testID="daily-leaderboard">
            <Txt style={{ fontWeight: '800', fontSize: 18 }}>{t('community.dailyScreen.todaySLeaderboard')}</Txt>
            {outcome.board.myRank !== null && <Txt testID="daily-my-rank" style={{ fontWeight: '700' }}>{t('community.dailyScreen.yourRank', { myRank: outcome.board.myRank })}</Txt>}
            {outcome.board.empty && <Txt style={{ color: C.sub }}>{t('community.dailyScreen.nobodyHasPostedYet')}</Txt>}
            {outcome.board.rows.map((r) => (
              <View key={r.rank} testID={`board-row-${r.rank}`} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: r.isMe ? '#EAF1FF' : 'transparent', borderRadius: 8, padding: 6 }}>
                <Txt style={{ width: 28, fontWeight: '800' }}>{String(r.rank)}</Txt>
                <Txt style={{ flex: 1, fontWeight: r.isMe ? '800' : '500' }}>{r.name}</Txt>
                <Txt style={{ fontSize: 13 }}>{t('community.dailyScreen.of3Stars', { stars: r.stars, cost: r.cost, p99: r.p99 })}</Txt>
              </View>
            ))}
            {outcome.board.me && (
              <View testID="board-row-me" style={{ flexDirection: 'row', gap: 8, backgroundColor: '#EAF1FF', borderRadius: 8, padding: 6 }}>
                <Txt style={{ width: 28, fontWeight: '800' }}>{String(outcome.board.me.rank)}</Txt>
                <Txt style={{ flex: 1, fontWeight: '800' }}>{t('community.dailyScreen.you')}</Txt>
                <Txt style={{ fontSize: 13 }}>{t('community.dailyScreen.of3Stars', { stars: outcome.board.me.stars, cost: outcome.board.me.cost, p99: outcome.board.me.p99 })}</Txt>
              </View>
            )}
          </Card>
        )}

        {v.kind === 'posted' && <ShareCard testID="daily-share-card" input={shareInputFor(puzzle.date, outcome.run, streak)} />}

        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn
            testID="daily-play-again"
            small
            tone="sand"
            label={v.kind === 'differs' ? t('community.dailyScreen.adjustAndRunAgain') : t('community.dailyScreen.tryForABetterDesign')}
            onPress={() => {
              setAttempt((a) => a + 1);
              setStage('play');
              setOutcome(null);
            }}
          />
          <Btn testID="daily-home" small tone="good" label={t('community.dailyScreen.backToTown')} onPress={() => router.dismissTo('/')} />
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
                <Btn testID="daily-submit" tone="good" label={submitting ? t('community.dailyScreen.posting') : t('community.dailyScreen.postMyScore')} disabled={submitting} onPress={() => void submit(run)} />
              )}
              {run.evaluation.passed && <Btn testID="daily-share" small tone="sand" label={showShare ? t('community.dailyScreen.hideCard') : t('community.dailyScreen.shareResult')} onPress={() => setShowShare((s) => !s)} />}
              <Btn testID={run.evaluation.passed ? 'run-again' : 'try-again'} small tone="sand" label={run.evaluation.passed ? t('community.dailyScreen.adjustAndRunAgain') : t('community.dailyScreen.tryAgain')} onPress={tryAgain} />
            </View>
            {puzzle.practice && <Txt testID="daily-sign-in" style={{ fontWeight: '700' }}>{loaded.notice?.startsWith('Sign in') ? t('community.dailyScreen.signInToPostYour') : t('community.dailyScreen.thisWasPracticeSoNo')}</Txt>}
            {note && (
              <View testID="daily-note" style={{ gap: 6 }}>
                <Txt style={{ fontWeight: '700' }}>{note.message}</Txt>
                {note.kind === 'sign-in' && <Btn small tone="sand" label={t('community.dailyScreen.goToProfileToSign')} onPress={() => router.push('/profile')} />}
              </View>
            )}
            {showShare && run.evaluation.passed && <ShareCard testID="daily-share-card" input={shareInputFor(puzzle.date, run, streak)} />}
          </View>
        )}
      />
    </ScreenFrame>
  );
}
