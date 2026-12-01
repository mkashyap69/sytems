// A mock interview with Wren (AI), on the whiteboard. Every network answer becomes plain words: signed out, offline, daily
// allowance used, Wren unavailable. The Seven Doors drill is always offered as the offline way to practice the same system.
import type { AiResponse, CallResult, Entitlements } from '@stackopolis/api-client';
import { BAND_LABELS, readinessBand, RUBRIC_LABELS } from '@stackopolis/dojo/sevenDoors';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { randomUuid } from '../../platform/uuid';
import { contentIndex } from '../level/content';
import { record } from '../progress';
import { aiApi } from '../services/loader';
import { BOARD, BoardBtn, BoardCard, BoardScreen, Marker, MARKER_FONT, PEN } from '../ui/board';
import {
  addYou, applyFinish, applyTurn, doorName, doorNumber, doorScores, FLAG_TEXT, interviewEvent, planNote, problemOf, startInterview,
  type Interview, type Problem,
} from './interviewFlow';
import { pct } from './readiness';

const okData = <T extends object>(res: CallResult<AiResponse<T>>): T | null => (res.ok && res.data.status === 'ok' ? (res.data as unknown as T) : null);

export function InterviewScreen({ capstone }: { capstone: string }) {
  const router = useRouter();
  const drill = contentIndex.drill?.[`dojo.${capstone}`] ?? contentIndex.drill?.[capstone];
  const title = drill?.system ?? capstone;
  const [ent, setEnt] = useState<CallResult<Entitlements> | null>(null);
  const [iv, setIv] = useState<Interview | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [flags, setFlags] = useState<string[]>([]);
  const [attempt] = useState(() => randomUuid());
  const recorded = useRef(false);
  const retry = useRef<(() => void) | null>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    void aiApi.getEntitlements().then((r) => live.current && setEnt(r), () => live.current && setEnt({ ok: false, reason: 'offline' }));
    return () => {
      live.current = false;
    };
  }, []);

  const plan = ent?.ok ? ent.data.plan : null;
  const fail = (p: Problem, again: () => void) => {
    retry.current = p.canRetry ? again : null;
    setProblem(p);
  };
  // A network call that never throws to the screen: a thrown error reads as offline.
  const call = async <T extends object>(f: () => Promise<CallResult<AiResponse<T>>>): Promise<CallResult<AiResponse<T>>> => {
    try {
      return await f();
    } catch {
      return { ok: false, reason: 'offline' };
    }
  };

  const start = async () => {
    setBusy(true);
    setProblem(null);
    const res = await call(() => aiApi.interview.start(capstone));
    if (!live.current) return;
    setBusy(false);
    const p = problemOf(res, plan);
    const d = okData(res as CallResult<AiResponse<import('@stackopolis/api-client').InterviewStarted>>);
    if (p || !d) return fail(p ?? problemOf({ ok: false, reason: 'server-error' })!, () => void start());
    setIv(startInterview(capstone, d));
  };

  const send = async () => {
    const text = draft.trim();
    if (!iv || !text || busy) return;
    setBusy(true);
    setProblem(null);
    setFlags([]);
    const res = await call(() => aiApi.interview.turn(iv.sessionId, text));
    if (!live.current) return;
    setBusy(false);
    const p = problemOf(res, plan);
    const d = okData(res as CallResult<AiResponse<import('@stackopolis/api-client').InterviewTurnReply>>);
    // A failed turn keeps what was typed, so nothing is lost.
    if (p || !d) return fail(p ?? problemOf({ ok: false, reason: 'server-error' })!, () => void send());
    setDraft('');
    setFlags(d.flags.map((f) => FLAG_TEXT[f]));
    setIv(applyTurn(addYou(iv, text), d));
  };

  const finish = async () => {
    if (!iv || busy) return;
    setBusy(true);
    setProblem(null);
    const res = await call(() => aiApi.interview.finish(iv.sessionId));
    if (!live.current) return;
    setBusy(false);
    const p = problemOf(res, plan);
    const d = okData(res as CallResult<AiResponse<import('@stackopolis/api-client').InterviewFinished>>);
    if (p || !d) return fail(p ?? problemOf({ ok: false, reason: 'server-error' })!, () => void finish());
    setIv(applyFinish(iv, d));
    if (!recorded.current) {
      recorded.current = true;
      record({ id: `ai:${attempt}`, ...interviewEvent(iv, d.scorecard, drill?.concepts ?? []) });
    }
  };

  const toDrill = drill ? () => router.replace(`/dojo/drill/${drill.id}`) : undefined;
  const youSaid = iv?.said.some((s) => s.who === 'you') ?? false;

  const problemCard = problem && (
    <BoardCard pen={problem.kind === 'fallback' || problem.kind === 'quota' ? 'alert' : 'read'} title={problem.title.toUpperCase()} testID={`ai-problem-${problem.kind}`}>
      <Marker testID="ai-problem-body" style={{ fontSize: 16 }}>{problem.body}</Marker>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        {problem.canRetry && retry.current && <BoardBtn testID="ai-retry" pen="write" label="Try again" onPress={() => retry.current?.()} />}
        {problem.offerDrill && toDrill && <BoardBtn testID="ai-use-drill" pen="queue" label="Practice with the drill instead" onPress={toDrill} />}
      </View>
    </BoardCard>
  );

  const top = (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
      <Marker style={{ fontWeight: '800', fontSize: 14, color: BOARD.faint, flex: 1 }}>{`MOCK INTERVIEW: ${title.toUpperCase()}`}</Marker>
      <BoardBtn testID="ai-exit" small pen="ink" label="Leave" onPress={() => router.dismissTo('/dojo')} />
    </View>
  );

  if (iv?.scorecard) {
    const c = iv.scorecard;
    return (
      <BoardScreen testID="ai-scorecard">
        <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
          {top}
          <Marker style={{ fontSize: 28, fontWeight: '800' }}>Wren's scorecard</Marker>
          <BoardCard pen="write" title="READINESS">
            <Marker testID="ai-readiness" style={{ fontSize: 26, fontWeight: '800' }}>{`${pct(c.readiness)}: ${BAND_LABELS[readinessBand(c.readiness)]}`}</Marker>
          </BoardCard>
          {doorScores(c).map((d) => (
            <BoardCard key={d.door} pen={d.score >= 2 ? 'queue' : d.score === 1 ? 'alert' : 'read'} title={`DOOR ${d.door}: ${d.name.toUpperCase()}`} testID={`ai-door-score-${d.door}`}>
              <Marker style={{ fontWeight: '800' }}>{`${d.score} of 3: ${RUBRIC_LABELS[d.score]}`}</Marker>
              {d.note ? <Marker style={{ fontSize: 15 }}>{d.note}</Marker> : null}
            </BoardCard>
          ))}
          <BoardCard pen="queue" title="STRENGTHS">
            {c.strengths.map((s, i) => <Marker key={i} style={{ fontSize: 15 }}>{`- ${s}`}</Marker>)}
          </BoardCard>
          <BoardCard pen="alert" title="GAPS">
            {c.gaps.map((s, i) => <Marker key={i} style={{ fontSize: 15 }}>{`- ${s}`}</Marker>)}
          </BoardCard>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            {toDrill && <BoardBtn testID="ai-to-drill" pen="queue" label="Drill the weak doors" onPress={toDrill} />}
            <BoardBtn testID="ai-done" pen="write" filled label="Back to the Dojo" onPress={() => router.dismissTo('/dojo')} />
          </View>
        </ScrollView>
      </BoardScreen>
    );
  }

  if (!iv) {
    return (
      <BoardScreen testID="ai-intro">
        <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
          {top}
          <Marker style={{ fontSize: 28, fontWeight: '800', lineHeight: 36 }}>Interview with Wren</Marker>
          <Marker>{`Wren is a senior engineer who will interview you on: ${title}. You will walk through the seven doors, one at a time, answering in your own words. At the end you get a scorecard.`}</Marker>
          <BoardCard pen="write" title="YOUR PLAN" testID="ai-plan">
            <Marker testID="ai-plan-note" style={{ fontSize: 16 }}>{planNote(ent)}</Marker>
          </BoardCard>
          {problemCard}
          <BoardBtn testID="ai-start" pen="write" filled disabled={busy} label={busy ? 'Wren is arriving...' : 'Start the interview'} onPress={() => void start()} />
          {toDrill && !problem && <BoardBtn testID="ai-use-drill" pen="queue" label="Practice with the drill instead" onPress={toDrill} />}
        </ScrollView>
      </BoardScreen>
    );
  }

  return (
    <BoardScreen testID="ai-chat">
      <ScrollView contentContainerStyle={{ padding: 18, gap: 12 }} keyboardShouldPersistTaps="handled">
        {top}
        <Marker testID="ai-door" style={{ fontWeight: '800' }}>{`Door ${doorNumber(iv.door)} of 7: ${doorName(iv.door)}`}</Marker>
        <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="progressbar" accessibilityLabel="Interview progress" accessibilityValue={{ min: 0, max: 7, now: iv.doorsDone }}>
          {Array.from({ length: 7 }, (_, i) => (
            <View key={i} style={{ flex: 1, height: 10, borderRadius: 5, borderWidth: 2, borderColor: PEN.ink, backgroundColor: i < iv.doorsDone ? PEN.queue : i === doorNumber(iv.door) - 1 ? PEN.write : BOARD.paper }} />
          ))}
        </View>
        {iv.said.map((m, i) => (
          <View key={i} testID={m.who === 'wren' ? 'ai-wren' : 'ai-you'} style={{ gap: 2 }}>
            <Marker pen={m.who === 'wren' ? 'write' : 'ink'} style={{ fontWeight: '800', fontSize: 13 }}>{m.who === 'wren' ? 'WREN SAYS' : 'YOU SAID'}</Marker>
            <Marker pen={m.who === 'wren' ? 'write' : 'ink'} style={{ lineHeight: 26 }}>{m.text}</Marker>
          </View>
        ))}
        {flags.map((f, i) => (
          <BoardCard key={i} pen="alert" title="NOTE FROM WREN" testID="ai-flag">
            <Marker style={{ fontSize: 15 }}>{f}</Marker>
          </BoardCard>
        ))}
        {problemCard}
        {iv.readyToFinish && <Marker testID="ai-ready" style={{ fontWeight: '800' }}>All seven doors are done. Ask for your scorecard.</Marker>}
        {!iv.readyToFinish && (
          <>
            <TextInput
              testID="ai-input"
              accessibilityLabel="Your answer to Wren"
              multiline
              value={draft}
              onChangeText={setDraft}
              editable={!busy}
              placeholder="Answer Wren in your own words."
              placeholderTextColor="#9AA0AD"
              style={{ minHeight: 110, borderWidth: 2.5, borderColor: PEN.ink, borderRadius: 12, padding: 12, fontSize: 18, lineHeight: 26, fontFamily: MARKER_FONT, color: PEN.write, backgroundColor: BOARD.paper, textAlignVertical: 'top' }}
            />
            <BoardBtn testID="ai-send" pen="write" filled disabled={busy || draft.trim() === ''} label={busy ? 'Wren is thinking...' : 'Send to Wren'} onPress={() => void send()} />
            {iv.turnsLeft !== null && <Marker testID="ai-turns" style={{ fontSize: 13, color: BOARD.faint }}>{`${iv.turnsLeft} answers left in this interview.`}</Marker>}
          </>
        )}
        <BoardBtn testID="ai-finish" pen={iv.readyToFinish ? 'queue' : 'ink'} filled={iv.readyToFinish} disabled={busy || !youSaid} label={iv.readyToFinish ? 'Get my scorecard' : 'Stop here and get my scorecard'} onPress={() => void finish()} />
      </ScrollView>
    </BoardScreen>
  );
}
