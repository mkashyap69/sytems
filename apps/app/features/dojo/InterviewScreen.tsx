// A mock interview with Wren (AI), on the whiteboard. Every network answer becomes plain words: signed out, offline, daily
// allowance used, Wren unavailable. The Seven Doors drill is always offered as the offline way to practice the same system.
import type { AiResponse, CallResult, Entitlements } from '@stackopolis/api-client';
import { BAND_LABELS, readinessBand, RUBRIC_LABELS } from '@stackopolis/dojo/sevenDoors';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { randomUuid } from '../../platform/uuid';
import { contentIndex } from '../level/content';
import { record } from '../progress';
import { aiApi } from '../services/loader';
import { Btn, Mono, Panel, Txt } from '../ui/kit';
import { AnswerBar, DojoHeader, DojoShell, DoorBar, ScoreDots, WrenBubble, YouBubble } from './ui';
import {
  addYou, applyFinish, applyTurn, doorName, doorNumber, doorScores, FLAG_TEXT, interviewEvent, planNote, problemOf, startInterview,
  type Interview, type Problem,
} from './interviewFlow';
import { pct } from './readiness';
import { C } from '../ui/theme';
import { t } from '../i18n';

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
  const leave = () => router.dismissTo('/dojo');

  const problemCard = problem && (
    <Panel title={problem.title} testID={`ai-problem-${problem.kind}`}>
      <Txt testID="ai-problem-body" style={{ fontSize: 15, lineHeight: 23 }}>{problem.body}</Txt>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        {problem.canRetry && retry.current && <Btn testID="ai-retry" small label={t('practice.interviewScreen.tryAgain')} onPress={() => retry.current?.()} />}
        {problem.offerDrill && toDrill && <Btn testID="ai-use-drill" small tone="secondary" label={t('practice.interviewScreen.practiceWithTheDrillInstead')} onPress={toDrill} />}
      </View>
    </Panel>
  );

  const header = (
    <DojoHeader title={title} subtitle={t('practice.interviewScreen.mockInterviewWithWren')} onClose={leave} closeTestID="ai-exit" closeLabel={t('practice.interviewScreen.leave')}>
      {iv && !iv.scorecard ? (
        <DoorBar
          done={iv.doorsDone}
          here={doorNumber(iv.door) - 1}
          label={t('practice.interviewScreen.interviewProgress')}
          lineTestID="ai-door"
          line={t('practice.interviewScreen.doorOf7', { v1: doorNumber(iv.door), v2: doorName(iv.door) })}
        />
      ) : null}
    </DojoHeader>
  );

  if (iv?.scorecard) {
    const c = iv.scorecard;
    return (
      <DojoShell testID="ai-scorecard" header={header}>
        <Txt accessibilityRole="header" style={{ fontSize: 24, fontWeight: '600', letterSpacing: -0.4 }}>{t('practice.interviewScreen.wrenSScorecard')}</Txt>
        <Panel title={t('practice.interviewScreen.readiness')} style={{ padding: 18 }}>
          <Mono testID="ai-readiness" style={{ fontSize: 15, color: C.sub }}>
            <Mono style={{ fontSize: 44, color: C.ink, letterSpacing: -1.5 }}>{pct(c.readiness)}</Mono>
            {`: ${BAND_LABELS[readinessBand(c.readiness)]}`}
          </Mono>
        </Panel>
        <Panel title={t('practice.interviewScreen.doors')}>
          {doorScores(c).map((d, i, all) => (
            <View key={d.door} testID={`ai-door-score-${d.door}`} style={{ gap: 4, paddingVertical: 10, borderBottomWidth: i === all.length - 1 ? 0 : 1, borderBottomColor: C.line }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <ScoreDots score={d.score} />
                <Txt style={{ flex: 1, fontSize: 14, fontWeight: '500' }}>{`${d.door}. ${d.name}`}</Txt>
                <Mono style={{ fontSize: 12, color: d.score >= 3 ? C.goodText : d.score === 0 ? C.badText : C.sub }}>{`${d.score} of 3: ${RUBRIC_LABELS[d.score]}`}</Mono>
              </View>
              {d.note ? <Txt style={{ fontSize: 13, lineHeight: 20, color: C.sub }}>{d.note}</Txt> : null}
            </View>
          ))}
        </Panel>
        <Panel title={t('practice.interviewScreen.strengths')}>
          {c.strengths.map((s, i) => <Txt key={i} style={{ fontSize: 14, lineHeight: 21 }}>{`- ${s}`}</Txt>)}
        </Panel>
        <Panel title={t('practice.interviewScreen.gaps')}>
          {c.gaps.map((s, i) => <Txt key={i} style={{ fontSize: 14, lineHeight: 21 }}>{`- ${s}`}</Txt>)}
        </Panel>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Btn testID="ai-done" label={t('practice.interviewScreen.backToTheDojo')} onPress={leave} />
          {toDrill && <Btn testID="ai-to-drill" tone="secondary" label={t('practice.interviewScreen.drillTheWeakDoors')} onPress={toDrill} />}
        </View>
      </DojoShell>
    );
  }

  if (!iv) {
    return (
      <DojoShell testID="ai-intro" header={header}>
        <WrenBubble text={t('practice.interviewScreen.wrenIsASeniorEngineer', { title })} />
        <Panel title={t('practice.interviewScreen.yourPlan')} testID="ai-plan">
          <Txt testID="ai-plan-note" style={{ fontSize: 15, lineHeight: 23 }}>{planNote(ent)}</Txt>
        </Panel>
        {problemCard}
        <Btn testID="ai-start" disabled={busy} label={busy ? t('practice.interviewScreen.wrenIsArriving') : t('practice.interviewScreen.startTheInterview')} onPress={() => void start()} />
        {toDrill && !problem && <Btn testID="ai-use-drill" tone="secondary" label={t('practice.interviewScreen.practiceWithTheDrillInstead')} onPress={toDrill} />}
      </DojoShell>
    );
  }

  const footer = iv.readyToFinish ? undefined : (
    <View>
      {iv.turnsLeft !== null && (
        <View style={{ paddingHorizontal: 16, paddingTop: 8, alignItems: 'center' }}>
          <Txt testID="ai-turns" style={{ fontSize: 12, color: C.muted, width: '100%', maxWidth: 560 }}>{t('practice.interviewScreen.answersLeftInThisInterview', { turnsLeft: iv.turnsLeft })}</Txt>
        </View>
      )}
      <AnswerBar
        value={draft}
        onChange={setDraft}
        onSend={() => void send()}
        canSend={!busy && draft.trim() !== ''}
        editable={!busy}
        placeholder={t('practice.interviewScreen.answerWrenInYourOwn')}
        inputLabel={t('practice.interviewScreen.yourAnswerToWren')}
        sendLabel={t('practice.interviewScreen.sendToWren')}
        inputTestID="ai-input"
        sendTestID="ai-send"
      />
    </View>
  );

  return (
    <DojoShell testID="ai-chat" header={header} footer={footer}>
      {iv.said.map((m, i) => (m.who === 'wren' ? <WrenBubble key={i} testID="ai-wren" text={m.text} /> : <YouBubble key={i} testID="ai-you" text={m.text} />))}
      {busy && <WrenBubble text={t('practice.interviewScreen.wrenIsThinking')} />}
      {flags.map((f, i) => (
        <Panel key={i} title={t('practice.interviewScreen.noteFromWren')} testID="ai-flag">
          <Txt style={{ fontSize: 14, lineHeight: 21 }}>{f}</Txt>
        </Panel>
      ))}
      {problemCard}
      {iv.readyToFinish && <Txt testID="ai-ready" style={{ fontWeight: '600' }}>{t('practice.interviewScreen.allSevenDoorsAreDone')}</Txt>}
      <Btn
        testID="ai-finish"
        small={!iv.readyToFinish}
        tone={iv.readyToFinish ? 'primary' : 'ghost'}
        disabled={busy || !youSaid}
        label={iv.readyToFinish ? t('practice.interviewScreen.getMyScorecard') : t('practice.interviewScreen.stopHereAndGetMy')}
        onPress={() => void finish()}
        style={iv.readyToFinish ? undefined : { alignSelf: 'center' }}
        textStyle={iv.readyToFinish ? undefined : { color: C.sub }}
      />
    </DojoShell>
  );
}
