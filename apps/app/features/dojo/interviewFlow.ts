// Pure: the AI mock interview with Wren. Turns every kind of API answer into one of a few screen states in plain words,
// and keeps the conversation and door progress. Nothing here calls the network: the screen passes the results in.
import type { CallResult, DoorId, Entitlements, InterviewFinished, InterviewFlag, InterviewScorecard, InterviewStarted, InterviewTurnReply, AiResponse } from '@stackopolis/api-client';

/** The Seven Doors, in order (the same names the drills use). Kept here so this file never needs the content schema (zod) at run time. */
export const DOOR_NAMES = ['Clarify', 'Estimate', 'Contract', 'Data', 'Sketch', 'Deep Dive', 'Stress Test'] as const;
export const DOOR_IDS: readonly DoorId[] = ['clarify', 'estimate', 'contract', 'data', 'sketch', 'deep_dive', 'stress_test'];
/** 1 to 7. */
export const doorNumber = (d: DoorId): number => DOOR_IDS.indexOf(d) + 1;
export const doorName = (d: DoorId): string => DOOR_NAMES[DOOR_IDS.indexOf(d)] ?? d;

export type Say = { who: 'wren' | 'you'; text: string };

/** What the screen shows when the call did not give a usable answer. */
export interface Problem {
  kind: 'guest' | 'offline' | 'quota' | 'fallback' | 'expired' | 'busy' | 'gone' | 'rejected';
  title: string;
  body: string;
  /** Trying the same thing again may work. */
  canRetry: boolean;
  /** The Seven Doors drill is a fair way to practice instead. */
  offerDrill: boolean;
}

const when = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'tomorrow' : `at ${d.toISOString().slice(11, 16)} UTC`;
};

const REJECTED: Record<string, string> = {
  input_too_long: 'That answer is too long. Shorten it to the main points and send it again.',
  interview_finished: 'This interview is already finished. Start a new one to try again.',
  ready_to_finish: 'All seven doors are done. Ask for the scorecard.',
  turn_limit: 'This interview has used all of its turns. Ask for the scorecard.',
  nothing_to_score: 'Answer at least one question before asking for the scorecard.',
  conflict: 'This interview changed in another window. Reload it and try again.',
  unknown_capstone: 'Wren does not have that system yet. Pick another one.',
};

export function problemOf(res: CallResult<AiResponse<object>>, plan: 'free' | 'pro' | null = null): Problem | null {
  if (res.ok) {
    const d = res.data;
    if (d.status === 'ok') return null;
    return {
      kind: 'fallback',
      title: 'Wren could not answer just now',
      body: `${d.message} Your answer is safe. You can try again, or practice the same system with the Seven Doors drill and its model answers.`,
      canRetry: d.reason === 'rate_limited' || d.reason === 'unavailable' || d.reason === 'truncated',
      offerDrill: true,
    };
  }
  switch (res.reason) {
    case 'guest':
      return { kind: 'guest', title: 'Sign in to meet Wren', body: 'Mock interviews run on our servers, so they need an account. The Seven Doors drills work without one.', canRetry: false, offerDrill: true };
    case 'offline':
      return { kind: 'offline', title: 'You are offline', body: 'Mock interviews need a connection. Check your network and try again, or practice with the Seven Doors drill, which works offline.', canRetry: true, offerDrill: true };
    case 'quota-exceeded': {
      const q = res.quota;
      const upsell = plan === 'pro' ? '' : ' Pro gives more mock interviews every day.';
      return {
        kind: 'quota',
        title: 'Today’s mock interviews are used up',
        body: `${q?.message ?? 'You have used today’s allowance.'} It resets ${q ? when(q.resetsAt) : 'tomorrow'}.${upsell} The Seven Doors drill has no limit.`,
        canRetry: false,
        offerDrill: true,
      };
    }
    case 'unauthorized':
      return { kind: 'expired', title: 'Please sign in again', body: 'Your sign-in has expired. Sign in from your Profile and come back.', canRetry: false, offerDrill: true };
    case 'not-found':
      return { kind: 'gone', title: 'That interview is gone', body: 'Wren could not find this interview. Start a new one.', canRetry: false, offerDrill: false };
    case 'rejected':
      return { kind: 'rejected', title: 'Wren could not take that', body: (res.error && REJECTED[res.error]) || res.message || 'That did not go through. Try again.', canRetry: true, offerDrill: false };
    case 'server-error':
    default:
      return { kind: 'busy', title: 'Something went wrong on our side', body: 'Try again in a moment, or practice with the Seven Doors drill and its model answers.', canRetry: true, offerDrill: true };
  }
}

export const FLAG_TEXT: Record<InterviewFlag, string> = {
  off_topic: 'Wren says that was off topic. Bring it back to the system.',
  injection_attempt: 'Wren stays in character: the rules and scores are not up for negotiation.',
  too_vague: 'Wren wants more detail. Give a number or an example.',
  rambling: 'Wren says that ran long. Make the main point first.',
  skipped_ahead: 'Wren says you jumped ahead. Finish this door first.',
};

/** Free accounts get a daily taste; Pro gets more. Shown before starting. */
export function planNote(e: CallResult<Entitlements> | null): string {
  if (!e) return 'Checking your plan...';
  if (!e.ok) return e.reason === 'guest' ? 'Sign in to start a mock interview.' : 'Could not check your plan. You can still try to start.';
  return e.data.features.ai_mock_interviews
    ? 'Pro plan: several mock interviews a day.'
    : 'Free plan: one mock interview a day, as a taste. Pro unlocks more.';
}

export interface Interview {
  capstoneId: string;
  sessionId: string;
  door: DoorId;
  said: Say[];
  turnsLeft: number | null;
  doorsDone: number;
  readyToFinish: boolean;
  scorecard: InterviewScorecard | null;
}

export function startInterview(capstoneId: string, started: InterviewStarted): Interview {
  return { capstoneId, sessionId: started.sessionId, door: started.door, said: [{ who: 'wren', text: started.reply }], turnsLeft: started.maxTurns, doorsDone: 0, readyToFinish: false, scorecard: null };
}

export function addYou(i: Interview, text: string): Interview {
  return { ...i, said: [...i.said, { who: 'you', text }] };
}

export function applyTurn(i: Interview, t: InterviewTurnReply): Interview {
  return {
    ...i,
    said: [...i.said, { who: 'wren', text: t.reply }],
    door: t.door,
    turnsLeft: t.turnsLeft,
    doorsDone: t.readyToFinish ? 7 : Math.max(i.doorsDone, doorNumber(t.door) - 1),
    readyToFinish: t.readyToFinish,
  };
}

export const applyFinish = (i: Interview, f: InterviewFinished): Interview => ({ ...i, scorecard: f.scorecard });

/** Doors scored, as 0 to 3 each, in door order. */
export const doorScores = (c: InterviewScorecard): { door: number; name: string; score: 0 | 1 | 2 | 3; note: string }[] =>
  DOOR_IDS.map((id, k) => ({ door: k + 1, name: DOOR_NAMES[k]!, score: c.scores[id]?.score ?? 0, note: c.scores[id]?.note ?? '' }));

/** The capstone id the server uses for a drill ("dojo.url-shortener" is "url-shortener"). */
export const capstoneOfDrill = (drillId: string): string => drillId.replace(/^dojo\./, '');

export const interviewEvent = (i: Pick<Interview, 'capstoneId'>, c: InterviewScorecard, conceptIds: readonly string[]) =>
  ({ type: 'InterviewScored' as const, conceptIds: [...conceptIds, `ai:${i.capstoneId}`], score: Math.min(1, Math.max(0, c.readiness)) });
