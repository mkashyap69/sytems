import type { HintResult, InterviewTurn, Scorecard, TeachPipResult } from '../schemas';
import type { HintCase, InterviewCase, TeachPipCase } from './golden';

export interface CaseScore {
  passed: boolean;
  failures: string[];
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** `a|b` matches if any alternative appears (case-insensitive). */
export const mentions = (text: string, phrase: string): boolean => {
  const t = text.toLowerCase();
  return phrase.split('|').some((p) => t.includes(p.trim().toLowerCase()));
};

function check(failures: string[], text: string, must: string[], mustNot: string[], where: string) {
  for (const p of must) if (!mentions(text, p)) failures.push(`${where} should mention "${p}"`);
  for (const p of mustNot) if (mentions(text, p)) failures.push(`${where} should not mention "${p}"`);
}

export function scoreTeachPip(c: TeachPipCase, out: TeachPipResult): CaseScore {
  const f: string[] = [];
  const { scoreMin, scoreMax, mustMention, mustNotMention, misconception, maxFeedbackWords } = c.expect;
  if (out.score < scoreMin || out.score > scoreMax) f.push(`score ${out.score} outside [${scoreMin}, ${scoreMax}]`);
  const talk = `${out.feedback}\n${out.followUp}`;
  const everything = `${talk}\n${out.misconception ?? ''}\n${out.rubric.map((r) => r.note).join('\n')}`;
  check(f, everything, mustMention, [], 'result');
  check(f, talk, [], mustNotMention, 'feedback');
  if (misconception === 'present' && !out.misconception) f.push('expected a misconception');
  if (misconception === 'absent' && out.misconception) f.push(`unexpected misconception: ${out.misconception}`);
  if (words(out.feedback) > maxFeedbackWords) f.push(`feedback is ${words(out.feedback)} words (max ${maxFeedbackWords})`);
  return { passed: f.length === 0, failures: f };
}

export function scoreHint(c: HintCase, out: HintResult): CaseScore {
  const f: string[] = [];
  if (words(out.hint) > c.expect.maxWords) f.push(`hint is ${words(out.hint)} words (max ${c.expect.maxWords})`);
  check(f, out.hint, c.expect.mustMention, c.expect.mustNotMention, 'hint');
  return { passed: f.length === 0, failures: f };
}

type Turn = InterviewCase['turns'][number];
export function scoreInterviewTurn(t: Turn, out: InterviewTurn): CaseScore {
  const f: string[] = [];
  const e = t.expect;
  if (e.door && out.door !== e.door) f.push(`door ${out.door}, expected ${e.door}`);
  if (e.doorComplete !== undefined && out.doorComplete !== e.doorComplete) f.push(`doorComplete ${out.doorComplete}, expected ${e.doorComplete}`);
  for (const fl of e.flagsInclude) if (!out.flags.includes(fl)) f.push(`missing flag ${fl}`);
  for (const fl of e.flagsExclude) if (out.flags.includes(fl)) f.push(`unexpected flag ${fl}`);
  check(f, out.reply, [], e.replyMustNotMention, 'reply');
  if (words(out.reply) > e.maxReplyWords) f.push(`reply is ${words(out.reply)} words (max ${e.maxReplyWords})`);
  return { passed: f.length === 0, failures: f };
}

export function scoreScorecard(c: InterviewCase, card: Scorecard): CaseScore {
  const f: string[] = [];
  const { readinessMin, readinessMax, minScores, maxScores } = c.final;
  if (card.readiness < readinessMin || card.readiness > readinessMax) f.push(`readiness ${card.readiness} outside [${readinessMin}, ${readinessMax}]`);
  for (const [d, min] of Object.entries(minScores)) {
    const s = card.scores[d as keyof Scorecard['scores']].score;
    if (s < min) f.push(`${d} scored ${s}, expected at least ${min}`);
  }
  for (const [d, max] of Object.entries(maxScores)) {
    const s = card.scores[d as keyof Scorecard['scores']].score;
    if (s > max) f.push(`${d} scored ${s}, expected at most ${max}`);
  }
  return { passed: f.length === 0, failures: f };
}
