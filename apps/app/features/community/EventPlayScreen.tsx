// Play one seasonal event: the Daily Incident pattern with the event's own scenario. Brief, build and run on the shared
// canvas, post the score (the server re-runs it), then the leaderboard.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import type { Goal } from '@stackopolis/sim-engine';
import type { BuildRun } from '../canvas/BuildCanvas';
import { LazyBuildCanvas as BuildCanvas } from '../canvas/LazyBuildCanvas';
import type { Engine } from '../engine/load';
import { DAILY_PALETTE, DAILY_STARTER } from '../engagement/daily';
import { describeGoal } from '../level/goals';
import { Btn, Card, StarRow, Txt } from '../ui/kit';
import { C } from '../ui/theme';
import { community } from './client';
import { Board } from './EventsScreen';
import { boardView, eventCard, eventPuzzle, eventSubmitView, type EventSubmitView } from './events';
import { attempt } from './failure';
import { CommunityFrame, FailureCard, Loader, useLoad } from './ui';

type Stage = 'brief' | 'play' | 'posted';

export function EventPlayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, reload } = useLoad(() => attempt(community.events.active()), []);
  return (
    <Loader state={state} onRetry={reload} testID="event-loading">
      {(events) => {
        const ev = events.find((e) => e.id === id);
        return ev ? <Play ev={ev} /> : <NotOpen />;
      }}
    </Loader>
  );
}

function NotOpen() {
  const router = useRouter();
  return (
    <CommunityFrame title="Seasonal event" testID="event-play">
      <Card testID="event-not-open">
        <Txt style={{ fontWeight: '700' }}>This event is not open right now.</Txt>
        <Btn small tone="sand" label="See open events" onPress={() => router.replace('/events')} />
      </Card>
    </CommunityFrame>
  );
}

function Play({ ev }: { ev: Parameters<typeof eventCard>[0] }) {
  const router = useRouter();
  const card = useMemo(() => eventCard(ev, Date.now()), [ev]);
  const puzzle = useMemo(() => eventPuzzle(ev), [ev]);
  const [stage, setStage] = useState<Stage>('brief');
  const [attemptNo, setAttemptNo] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [note, setNote] = useState<EventSubmitView | null>(null);
  const [outcome, setOutcome] = useState<{ view: EventSubmitView; board: ReturnType<typeof boardView> | null } | null>(null);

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

  const submit = async (run: BuildRun) => {
    if (submitting) return;
    setSubmitting(true);
    // Posting joins the event too, so a player can go straight to Play.
    await community.events.join(ev.id);
    const res = await community.events.submit(ev.id, {
      graph: run.graph as unknown as Parameters<typeof community.events.submit>[1]['graph'],
      claimed: { stars: run.evaluation.stars, costPerMonth: run.result.summary.costPerMonth, p99Ms: run.result.summary.p99Ms },
    });
    const view = eventSubmitView(res);
    setSubmitting(false);
    if (view.kind === 'posted') {
      const lb = await community.events.leaderboard(ev.id);
      setOutcome({ view, board: lb.ok ? boardView(lb.data, card.minStars) : null });
      setStage('posted');
    } else if (view.kind === 'differs') {
      setOutcome({ view, board: null });
      setStage('posted');
    } else setNote(view);
  };

  if (!puzzle) {
    return (
      <CommunityFrame title={card.name} testID="event-play">
        <Card testID="event-unplayable">
          <Txt style={{ fontWeight: '700' }}>This event has no puzzle yet.</Txt>
        </Card>
      </CommunityFrame>
    );
  }

  if (stage === 'brief') {
    return (
      <CommunityFrame title={card.name} testID="event-play">
        <Card testID="event-brief">
          <Txt style={{ fontSize: 12, fontWeight: '800', color: C.sub }}>{card.left.toUpperCase()}</Txt>
          <Txt testID="event-title" style={{ fontSize: 24, fontWeight: '800' }}>{puzzle.title}</Txt>
          <Txt>{puzzle.brief}</Txt>
          <Txt style={{ fontWeight: '800', marginTop: 6 }}>Goals</Txt>
          {puzzle.goals.map((g, i) => (
            <Txt key={i} style={{ fontSize: 14 }}>{`- ${describeGoal({ goal: g, passed: false, actual: 0 }).label}`}</Txt>
          ))}
          <Txt style={{ fontSize: 14 }}>{`Reward: ${card.reward} for ${card.minStars} ${card.minStars === 1 ? 'star' : 'stars'} or more.`}</Txt>
          <Txt style={{ fontSize: 13, color: C.sub }}>Stars come first, then the lower monthly cost, then the faster slowest orders (p99).</Txt>
        </Card>
        <Btn testID="event-start" label="Start building" tone="good" onPress={() => setStage('play')} />
      </CommunityFrame>
    );
  }

  if (stage === 'posted' && outcome) {
    const v = outcome.view;
    const verified = v.kind === 'posted' || v.kind === 'differs' ? v.verified : null;
    return (
      <CommunityFrame title={card.name} testID="event-play">
        <Card testID="event-posted">
          <Txt testID="event-submit-message" style={{ fontSize: 18, fontWeight: '800' }}>{v.message}</Txt>
          {verified && (
            <View testID="event-verified" style={{ gap: 4 }}>
              <Txt style={{ fontSize: 12, fontWeight: '800', color: C.sub }}>{v.kind === 'differs' ? "THE TOWN HALL'S NUMBERS" : 'VERIFIED RESULT'}</Txt>
              <StarRow stars={verified.stars} size={28} />
              <Txt testID="event-verified-cost">{`Cost: ${Math.round(verified.costPerMonth)} per month`}</Txt>
              <Txt>{`Slowest 1 in 100 orders (p99): ${Math.round(verified.p99Ms)} ms`}</Txt>
              <Txt>{verified.passed ? 'Goals met.' : 'Goals not met.'}</Txt>
            </View>
          )}
        </Card>
        {outcome.board && (
          <Card>
            {outcome.board.myRank !== null && <Txt testID="event-my-rank" style={{ fontWeight: '700' }}>{`Your rank: #${outcome.board.myRank}`}</Txt>}
            <Board view={outcome.board} idPrefix="event" />
          </Card>
        )}
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn
            testID="event-play-again"
            small
            tone="sand"
            label="Try for a better design"
            onPress={() => {
              setAttemptNo((a) => a + 1);
              setOutcome(null);
              setNote(null);
              setStage('play');
            }}
          />
          <Btn testID="event-back" small tone="good" label="Back to events" onPress={() => router.dismissTo('/events')} />
        </View>
      </CommunityFrame>
    );
  }

  return (
    <CommunityFrame title={card.name} testID="event-play" scroll={false}>
      <BuildCanvas
        key={attemptNo}
        starter={DAILY_STARTER}
        palette={DAILY_PALETTE}
        prompt={puzzle.brief}
        execute={execute}
        allowHard={false}
        renderResultActions={(run, tryAgain) => (
          <View style={{ gap: 8, width: '100%' }}>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {run.evaluation.passed && <Btn testID="event-submit" tone="good" label={submitting ? 'Posting...' : 'Post my score'} disabled={submitting} onPress={() => void submit(run)} />}
              <Btn testID={run.evaluation.passed ? 'run-again' : 'try-again'} small tone="sand" label={run.evaluation.passed ? 'Adjust and run again' : 'Try again'} onPress={tryAgain} />
            </View>
            {note && <NoteView note={note} />}
          </View>
        )}
      />
    </CommunityFrame>
  );
}

function NoteView({ note }: { note: EventSubmitView }) {
  const failure = { kind: note.kind === 'sign-in' ? ('sign-in' as const) : note.kind === 'offline' ? ('offline' as const) : ('error' as const), message: note.message };
  return <FailureCard failure={failure} testID="event-note" />;
}
