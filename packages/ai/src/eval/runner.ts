import { gradeTeachPip } from '../teach-pip';
import { requestHint } from '../hint';
import { interviewFinish, interviewTurn, newInterviewState } from '../interview';
import { addUsage, zeroUsage } from '../types';
import type { LlmClient, LlmUsage } from '../types';
import type { GoldenSet } from './golden';
import { scoreHint, scoreInterviewTurn, scoreScorecard, scoreTeachPip } from './scorer';
import type { CaseScore } from './scorer';

export interface CaseReport extends CaseScore {
  set: GoldenSet['kind'];
  id: string;
  usage: LlmUsage;
}

export interface EvalReport {
  cases: CaseReport[];
  passed: number;
  total: number;
  passRate: number;
  usage: LlmUsage;
}

const failed = (set: GoldenSet['kind'], id: string, what: string, usage: LlmUsage): CaseReport => ({
  set, id, passed: false, failures: [what], usage,
});

/** Runs golden sets through the real prompt builders and a client. The client decides whether this costs money. */
export async function runEval(client: LlmClient, sets: GoldenSet[], opts: { limit?: number } = {}): Promise<EvalReport> {
  const deps = { client, maxAttempts: 2, baseDelayMs: 2000 };
  const cases: CaseReport[] = [];
  for (const set of sets) {
    const list = set.cases.slice(0, opts.limit ?? set.cases.length);
    for (const c of list) {
      if (set.kind === 'teach-pip') {
        const r = await gradeTeachPip(deps, (c as (typeof set.cases)[number]).input);
        cases.push(r.ok ? { set: set.kind, id: c.id, usage: r.usage, ...scoreTeachPip(c as never, r.data) } : failed(set.kind, c.id, `call failed: ${r.reason}`, r.usage));
      } else if (set.kind === 'hint') {
        const r = await requestHint(deps, (c as (typeof set.cases)[number]).input);
        cases.push(r.ok ? { set: set.kind, id: c.id, usage: r.usage, ...scoreHint(c as never, r.data) } : failed(set.kind, c.id, `call failed: ${r.reason}`, r.usage));
      } else {
        cases.push(await runInterviewCase(deps, c as (typeof set.cases)[number]));
      }
    }
  }
  const passed = cases.filter((c) => c.passed).length;
  return {
    cases,
    passed,
    total: cases.length,
    passRate: cases.length ? passed / cases.length : 0,
    usage: cases.reduce((u, c) => addUsage(u, c.usage), zeroUsage()),
  };
}

async function runInterviewCase(deps: Parameters<typeof interviewTurn>[0], c: Extract<GoldenSet, { kind: 'interview' }>['cases'][number]): Promise<CaseReport> {
  let usage = zeroUsage();
  const failures: string[] = [];
  let state = newInterviewState(c.capstoneId);
  for (const [i, t] of c.turns.entries()) {
    const r = await interviewTurn(deps, state, t.player);
    usage = addUsage(usage, r.usage);
    if (!r.ok) return { set: 'interview', id: c.id, passed: false, failures: [...failures, `turn ${i + 1} failed: ${r.reason}`], usage };
    state = r.data.state;
    failures.push(...scoreInterviewTurn(t, r.data.turn).failures.map((m) => `turn ${i + 1}: ${m}`));
  }
  const fin = await interviewFinish(deps, state);
  usage = addUsage(usage, fin.usage);
  if (!fin.ok) return { set: 'interview', id: c.id, passed: false, failures: [...failures, `finish failed: ${fin.reason}`], usage };
  failures.push(...scoreScorecard(c, fin.data).failures);
  return { set: 'interview', id: c.id, passed: failures.length === 0, failures, usage };
}

export function formatReport(r: EvalReport): string {
  const lines = r.cases.map((c) => `${c.passed ? 'PASS' : 'FAIL'}  ${c.set}/${c.id}${c.passed ? '' : `\n      ${c.failures.join('\n      ')}`}`);
  lines.push(
    '',
    `Pass rate: ${r.passed}/${r.total} (${(r.passRate * 100).toFixed(1)}%)`,
    `Tokens: input ${r.usage.inputTokens}, output ${r.usage.outputTokens}, cache read ${r.usage.cacheReadTokens}, cache write ${r.usage.cacheCreationTokens}`,
  );
  return lines.join('\n');
}
