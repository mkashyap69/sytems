// Eval runner: `pnpm --filter @stackopolis/ai eval -- --confirm-cost [--set teach-pip|hint|interview] [--limit N] [--min-pass-rate 0.8]`
// Real API calls cost money, so this only calls the model when ANTHROPIC_API_KEY is set AND --confirm-cost is passed.
// `--dry-run` validates the golden sets and builds every prompt without any network call.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoldenSetSchema, buildHintRequest, buildTeachPipRequest, formatReport, newInterviewState, buildInterviewTurnRequest, runEval } from '../src';
import type { GoldenSet } from '../src';

const args = process.argv.slice(2).filter((a) => a !== '--');
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const FILES: Record<GoldenSet['kind'], string> = { 'teach-pip': 'teach-pip.json', hint: 'hints.json', interview: 'interviews.json' };
const only = opt('set');
const limit = opt('limit') ? Number(opt('limit')) : undefined;
const minPassRate = Number(opt('min-pass-rate') ?? '0.8');

const sets: GoldenSet[] = (Object.keys(FILES) as GoldenSet['kind'][])
  .filter((k) => !only || only === k)
  .map((k) => GoldenSetSchema.parse(JSON.parse(readFileSync(fileURLToPath(new URL(`../golden/${FILES[k]}`, import.meta.url)), 'utf8'))));
if (sets.length === 0) {
  console.error(`Unknown --set "${only}". Use teach-pip, hint or interview.`);
  process.exit(2);
}
const caseCount = sets.reduce((n, s) => n + Math.min(limit ?? s.cases.length, s.cases.length), 0);

if (flag('dry-run')) {
  for (const s of sets) {
    if (s.kind === 'teach-pip') for (const c of s.cases.slice(0, limit)) buildTeachPipRequest(c.input);
    else if (s.kind === 'hint') for (const c of s.cases.slice(0, limit)) buildHintRequest(c.input);
    else for (const c of s.cases.slice(0, limit)) buildInterviewTurnRequest(newInterviewState(c.capstoneId), c.turns[0]!.player);
    console.log(`${s.kind}: ${s.cases.length} cases valid`);
  }
  console.log('Dry run only: no API calls were made.');
  process.exit(0);
}

if (!process.env.ANTHROPIC_API_KEY) {
  console.error('ANTHROPIC_API_KEY is not set. The eval calls the real API and is skipped without it. Use --dry-run to check the golden sets for free.');
  process.exit(1);
}
if (!flag('confirm-cost')) {
  console.error(
    `Refusing to run: this would make real, billed API calls (about ${caseCount} cases; interview cases make several calls each).\n` +
      'Re-run with --confirm-cost to proceed.',
  );
  process.exit(1);
}

const { AnthropicLlmClient } = await import('../src/anthropic');
const report = await runEval(new AnthropicLlmClient(), sets, { limit });
console.log(formatReport(report));
process.exit(report.passRate >= minPassRate ? 0 : 1);
