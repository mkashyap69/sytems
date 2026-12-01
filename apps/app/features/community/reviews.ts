// Community design reviews, the pure parts: the structured form (four scores of 1 to 5 plus words) and how reviews
// on my own designs read. The server filters links and rude words; its plain-words refusal is shown as it comes.
import type { MyReviewRequest, OpenReviewRequest, ReviewCriterion, ReviewRatings } from '@stackopolis/api-client';
import { plural } from './social';

export const CRITERIA: readonly { id: ReviewCriterion; label: string; plain: string }[] = [
  { id: 'clarity', label: 'Clarity', plain: 'Is it easy to follow what each building is for?' },
  { id: 'scalability', label: 'Scalability', plain: 'Would it cope with ten times the customers?' },
  { id: 'reliability', label: 'Reliability', plain: 'What happens when one building fails?' },
  { id: 'cost', label: 'Cost', plain: 'Is the monthly bill sensible for what it does?' },
];

export const REVIEW_TEXT = { min: 10, max: 1000 } as const;

export type Draft = { ratings: Partial<Record<ReviewCriterion, number>>; text: string };

/** What is still missing from the form, in words. Null when it can be sent. */
export function draftProblem(d: Draft): string | null {
  const missing = CRITERIA.filter((c) => !d.ratings[c.id]);
  if (missing.length) return `Give a score of 1 to 5 for ${missing.map((m) => m.label.toLowerCase()).join(', ')}.`;
  const len = d.text.trim().length;
  if (len < REVIEW_TEXT.min) return `Write at least ${REVIEW_TEXT.min} characters. Say what works and what you would change.`;
  if (len > REVIEW_TEXT.max) return `Keep it under ${REVIEW_TEXT.max} characters.`;
  return null;
}

export function readyReview(d: Draft): { ratings: ReviewRatings; text: string } | null {
  if (draftProblem(d)) return null;
  return { ratings: d.ratings as ReviewRatings, text: d.text.trim() };
}

export interface OpenRequestRow {
  id: string;
  title: string;
  by: string;
  note: string;
  token: string;
  count: string;
  canReview: boolean;
  reviewedByMe: boolean;
}

export function openRequestRow(r: OpenReviewRequest): OpenRequestRow {
  return {
    id: r.id,
    title: r.title,
    by: `By ${r.authorName}`,
    note: r.note,
    token: r.shareToken,
    count: plural(r.reviewCount, 'review'),
    canReview: !r.reviewedByMe,
    reviewedByMe: r.reviewedByMe,
  };
}

export const avg = (n: number | null): string => (n === null ? 'no scores yet' : `${n.toFixed(1)} of 5`);

export interface MyRequestView {
  id: string;
  title: string;
  status: string;
  open: boolean;
  count: string;
  averages: { label: string; value: string }[];
  reviews: { id: string; reviewer: string; scores: string; text: string }[];
}

export function myRequestView(r: MyReviewRequest): MyRequestView {
  return {
    id: r.id,
    title: r.title,
    status: r.hidden ? 'Hidden while a moderator looks at it' : r.status === 'open' ? 'Open for reviews' : 'Closed',
    open: r.status === 'open' && !r.hidden,
    count: plural(r.reviews.length, 'review'),
    averages: CRITERIA.map((c) => ({ label: c.label, value: avg(r.average[c.id]) })),
    reviews: r.reviews.map((x) => ({
      id: x.id,
      reviewer: x.reviewerName,
      scores: CRITERIA.map((c) => `${c.label} ${x.ratings[c.id]}`).join(', '),
      text: x.text,
    })),
  };
}
