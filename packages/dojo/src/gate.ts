import type { Gate, GateQuestion } from "@stackopolis/content-schema";
import { scoreEstimate } from "./estimation";

export type GateAnswer = number | boolean;
/** Credit for one answer, 0 to 1. Estimates get partial credit; others are all or nothing. */
export function gradeQuestion(q: GateQuestion, answer: GateAnswer | undefined): number {
  if (answer === undefined) return 0;
  switch (q.kind) {
    case "quiz": return answer === q.answerIndex ? 1 : 0;
    case "trueFalse": return answer === q.answer ? 1 : 0;
    case "estimate": return typeof answer === "number" ? scoreEstimate(answer, q.accepted, q.answer, q.unit).credit : 0;
  }
}
/** Counts as "correct" for concept tracking. */
export const isCorrect = (q: GateQuestion, answer: GateAnswer | undefined) => gradeQuestion(q, answer) >= 1;

export interface GateResult {
  /** Mean credit, 0 to 1. */
  score: number;
  passMark: number;
  passed: boolean;
  correctIds: string[];
  missedIds: string[];
  /** Concepts to mark tested-out: all of them on a pass, only fully correct ones on a fail. */
  testedOutConceptIds: string[];
  /** Concepts with at least one miss: re-teach on a fail, review early on a pass. */
  reviewConceptIds: string[];
  feedback: string;
}

export function evaluateGate(gate: Pick<Gate, "passMark" | "questions">, answers: Readonly<Record<string, GateAnswer>>): GateResult {
  let sum = 0;
  const correctIds: string[] = [];
  const missedIds: string[] = [];
  const perConcept = new Map<string, boolean>();
  for (const q of gate.questions) {
    const credit = gradeQuestion(q, answers[q.id]);
    sum += credit;
    const ok = credit >= 1;
    (ok ? correctIds : missedIds).push(q.id);
    perConcept.set(q.concept, (perConcept.get(q.concept) ?? true) && ok);
  }
  const score = gate.questions.length ? sum / gate.questions.length : 0;
  const passed = score >= gate.passMark - 1e-9;
  const concepts = [...perConcept.keys()];
  const reviewConceptIds = concepts.filter((c) => !perConcept.get(c));
  const testedOutConceptIds = passed ? concepts : concepts.filter((c) => perConcept.get(c));
  const pct = Math.round(score * 100);
  const feedback = passed
    ? reviewConceptIds.length
      ? `Passed with ${pct}%. This chapter is tested out. A few ideas will come back early in your reviews.`
      : `Passed with ${pct}%. This chapter is tested out.`
    : `${pct}% this time (pass mark ${Math.round(gate.passMark * 100)}%). Only the lessons for the ideas you missed are assigned.`;
  return { score, passMark: gate.passMark, passed, correctIds, missedIds, testedOutConceptIds, reviewConceptIds, feedback };
}
