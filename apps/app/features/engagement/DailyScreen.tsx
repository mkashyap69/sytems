// Daily Incident: today's puzzle from the server (or an offline practice one), played on the shared build canvas,
// then the design is submitted so the server can re-run it and rank it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { buildSharePayload, streakInfo } from '@stackopolis/game-core';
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
      <ScreenFrame title="Daily Incident" testID="daily">
        <Txt testID="daily-loading" style={{ color: C.sub }}>Fetching today's incident...</Txt>
      </ScreenFrame>
    );
  }

  if (stage === 'brief') {
    return (
      <ScreenFrame title="Daily Incident" testID="daily">
        <Card testID="daily-brief">
          <Txt style={{ fontSize: 12, fontWeight: '800', color: C.sub }}>{`INCIDENT #${puzzle.number}`}</Txt>
          <Txt testID="daily-title" style={{ fontSize: 24, fontWeight: '800' }}>{puzzle.title}</Txt>
          <Txt testID="daily-brief-text">{puzzle.brief}</Txt>
          <Txt style={{ fontWeight: '800', marginTop: 6 }}>Goals</Txt>
          {puzzle.goals.map((g, i) => (
            <Txt key={i} testID={`daily-goal-${i}`} style={{ fontSize: 14 }}>{`- ${describeGoal({ goal: g, passed: false, actual: 0 }).label}`}</Txt>
          ))}
          <Txt style={{ fontSize: 13, color: C.sub }}>Everyone gets the same puzzle and the same rush. Stars come first, then the lower monthly cost, then the faster slowest orders (p99).</Txt>
        </Card>
        {loaded.notice && (
          <Card testID="daily-notice" style={{ backgroundColor: '#FFF1C2' }}>
            <Txt style={{ fontWeight: '700' }}>{loaded.notice}</Txt>
            {loaded.puzzle.practice && <Btn testID="daily-go-profile" small tone="sand" label="Go to Profile to sign in" onPress={() => router.push('/profile')} />}
          </Card>
        )}
        <Btn testID="daily-start" label="Start building" tone="good" onPress={() => setStage('play')} />
      </ScreenFrame>
    );
  }

  if (stage === 'posted' && outcome) {
    const v = outcome.view;
    const verified = v.kind === 'posted' || v.kind === 'differs' ? v.verified : null;
    return (
      <ScreenFrame title="Daily Incident" testID="daily">
        <Card testID="daily-posted">
          <Txt style={{ fontSize: 12, fontWeight: '800', color: C.sub }}>{`INCIDENT #${puzzle.number}: ${puzzle.title}`}</Txt>
          <Txt testID="daily-submit-message" style={{ fontSize: 18, fontWeight: '800' }}>{v.message}</Txt>
          {verified && (
            <View testID="daily-verified" style={{ gap: 4 }}>
              <Txt style={{ fontSize: 12, fontWeight: '800', color: C.sub }}>{v.kind === 'differs' ? "THE TOWN HALL'S NUMBERS" : 'VERIFIED RESULT'}</Txt>
              <StarRow stars={verified.stars} size={28} testID="daily-verified-stars" />
              <Txt testID="daily-verified-cost">{`Cost: ${Math.round(verified.costPerMonth)} per month`}</Txt>
              <Txt testID="daily-verified-p99">{`Slowest 1 in 100 orders (p99): ${Math.round(verified.p99Ms)} ms`}</Txt>
              <Txt>{`Failed orders: ${(verified.errorRate * 100).toFixed(1)}%`}</Txt>
              <Txt>{verified.passed ? 'Goals met.' : 'Goals not met.'}</Txt>
            </View>
          )}
        </Card>

        {outcome.board && (
          <Card testID="daily-leaderboard">
            <Txt style={{ fontWeight: '800', fontSize: 18 }}>Today's leaderboard</Txt>
            {outcome.board.myRank !== null && <Txt testID="daily-my-rank" style={{ fontWeight: '700' }}>{`Your rank: #${outcome.board.myRank}`}</Txt>}
            {outcome.board.empty && <Txt style={{ color: C.sub }}>Nobody has posted yet.</Txt>}
            {outcome.board.rows.map((r) => (
              <View key={r.rank} testID={`board-row-${r.rank}`} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: r.isMe ? '#EAF1FF' : 'transparent', borderRadius: 8, padding: 6 }}>
                <Txt style={{ width: 28, fontWeight: '800' }}>{String(r.rank)}</Txt>
                <Txt style={{ flex: 1, fontWeight: r.isMe ? '800' : '500' }}>{r.name}</Txt>
                <Txt style={{ fontSize: 13 }}>{`${r.stars} of 3 stars, ${r.cost}, ${r.p99}`}</Txt>
              </View>
            ))}
            {outcome.board.me && (
              <View testID="board-row-me" style={{ flexDirection: 'row', gap: 8, backgroundColor: '#EAF1FF', borderRadius: 8, padding: 6 }}>
                <Txt style={{ width: 28, fontWeight: '800' }}>{String(outcome.board.me.rank)}</Txt>
                <Txt style={{ flex: 1, fontWeight: '800' }}>You</Txt>
                <Txt style={{ fontSize: 13 }}>{`${outcome.board.me.stars} of 3 stars, ${outcome.board.me.cost}, ${outcome.board.me.p99}`}</Txt>
              </View>
            )}
          </Card>
        )}

        {v.kind === 'posted' && <ShareCard testID="daily-share-card" payload={buildSharePayload(shareInputFor(puzzle.date, outcome.run, streak))} />}

        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn
            testID="daily-play-again"
            small
            tone="sand"
            label={v.kind === 'differs' ? 'Adjust and run again' : 'Try for a better design'}
            onPress={() => {
              setAttempt((a) => a + 1);
              setStage('play');
              setOutcome(null);
            }}
          />
          <Btn testID="daily-home" small tone="good" label="Back to town" onPress={() => router.dismissTo('/')} />
        </View>
      </ScreenFrame>
    );
  }

  return (
    <ScreenFrame title={`Incident #${puzzle.number}`} testID="daily" scroll={false}>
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
                <Btn testID="daily-submit" tone="good" label={submitting ? 'Posting...' : 'Post my score'} disabled={submitting} onPress={() => void submit(run)} />
              )}
              {run.evaluation.passed && <Btn testID="daily-share" small tone="sand" label={showShare ? 'Hide card' : 'Share result'} onPress={() => setShowShare((s) => !s)} />}
              <Btn testID={run.evaluation.passed ? 'run-again' : 'try-again'} small tone="sand" label={run.evaluation.passed ? 'Adjust and run again' : 'Try again'} onPress={tryAgain} />
            </View>
            {puzzle.practice && <Txt testID="daily-sign-in" style={{ fontWeight: '700' }}>{loaded.notice?.startsWith('Sign in') ? 'Sign in to post your score.' : 'This was practice, so no score is posted.'}</Txt>}
            {note && (
              <View testID="daily-note" style={{ gap: 6 }}>
                <Txt style={{ fontWeight: '700' }}>{note.message}</Txt>
                {note.kind === 'sign-in' && <Btn small tone="sand" label="Go to Profile to sign in" onPress={() => router.push('/profile')} />}
              </View>
            )}
            {showShare && run.evaluation.passed && <ShareCard testID="daily-share-card" payload={buildSharePayload(shareInputFor(puzzle.date, run, streak))} />}
          </View>
        )}
      />
    </ScreenFrame>
  );
}
