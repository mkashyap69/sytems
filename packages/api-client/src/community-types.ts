// Phase 3 and 4 contracts: gallery, events, entitlements, friends, guilds, reviews, teams, account.
// They mirror services/api/src/community. No call here ever returns an email or another player's user id.

import type { Graph } from './community-graph';

export type BlueprintOrigin = 'level' | 'sandbox';

/** Numbers the client measured when saving. Display only. */
export interface BlueprintSimSummary {
  passed?: boolean;
  stars?: number;
  costPerMonth?: number;
  p99Ms?: number;
  errorRate?: number;
}

export interface SaveBlueprintRequest {
  title: string;
  origin: BlueprintOrigin;
  /** Required for origin 'level', not allowed for 'sandbox'. */
  levelId?: string;
  graph: Graph;
  simSummary?: BlueprintSimSummary;
}

export interface BlueprintSummary {
  id: string;
  title: string;
  origin: BlueprintOrigin;
  levelId: string | null;
  simSummary: BlueprintSimSummary | null;
  shared: boolean;
  shareToken: string | null;
  /** Display name of the author this was remixed from. */
  remixedFrom: string | null;
  /** Hidden by moderation. */
  hidden: boolean;
  createdAt: string;
}
export type Blueprint = BlueprintSummary & { graph: Graph };

export interface SharedBlueprint {
  title: string;
  origin: BlueprintOrigin;
  levelId: string | null;
  graph: Graph;
  simSummary: BlueprintSimSummary | null;
  authorName: string;
  remixedFrom: string | null;
  sharedAt: string;
}

export interface EventEntrySummary {
  stars: number;
  costPerMonth: number;
  p99Ms: number;
  attempts: number;
}

export interface SeasonalEvent {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  /** { kind: 'sim', brief, scenario, seed, minStars } */
  rules: Record<string, unknown>;
  reward: Record<string, unknown>;
  joined: boolean;
  me: EventEntrySummary | null;
}

export interface EventSubmitResponse {
  verified: { passed: boolean; stars: 0 | 1 | 2 | 3; costPerMonth: number; p99Ms: number; errorRate: number };
  stored: boolean;
  rank: number | null;
}

export interface EventLeaderboardEntry {
  rank: number;
  displayName: string;
  stars: number;
  costPerMonth: number;
  p99Ms: number;
  isMe: boolean;
}
export interface EventLeaderboard {
  eventId: string;
  entries: EventLeaderboardEntry[];
  me: EventLeaderboardEntry | null;
  reward: Record<string, unknown>;
  rewardEarned: boolean;
  open: boolean;
}

/** What a subscription unlocks. The core path stays free. */
export type Feature = 'ai_mock_interviews' | 'expeditions' | 'unlimited_freezes' | 'sprint_mode';
export interface Entitlements {
  plan: 'free' | 'pro';
  source: 'app_store' | 'play' | 'stripe' | 'team' | null;
  expiresAt: string | null;
  features: Record<Feature, boolean>;
  /** Every gated feature, for the paywall list. */
  gated: Feature[];
  /** Streak freezes a player may hold. null means unlimited. */
  limits: { maxFreezes: number | null };
}

export interface Friend {
  /** Friendship id (not a user id). Use it to remove or block. */
  id: string;
  displayName: string;
  weeklyXp: number;
  streak: number;
}
export interface FriendRequest {
  id: string;
  displayName: string;
  createdAt: string;
}
export interface FriendRequests {
  incoming: FriendRequest[];
  outgoingCount: number;
}
export interface BlockedPlayer {
  id: string;
  displayName: string;
  createdAt: string;
}
/** Name exactly one: a friendship, a review or a shared blueprint token. */
export type BlockTarget = { friendshipId: string } | { reviewId: string } | { shareToken: string };

export interface GuildBoardRow {
  rank: number;
  memberId: string;
  displayName: string;
  role: 'owner' | 'member';
  weeklyXp: number;
  isMe: boolean;
}
export interface Guild {
  name: string;
  joinCode: string;
  role: 'owner' | 'member';
  size: number;
  maxSize: number;
  board: GuildBoardRow[];
  totalWeeklyXp: number;
}

export type ReviewCriterion = 'clarity' | 'scalability' | 'reliability' | 'cost';
export type ReviewRatings = Record<ReviewCriterion, number>;
export interface OpenReviewRequest {
  id: string;
  title: string;
  authorName: string;
  /** Open it with getShared(). */
  shareToken: string;
  note: string;
  reviewCount: number;
  reviewedByMe: boolean;
  createdAt: string;
}
export interface ReceivedReview {
  id: string;
  reviewerName: string;
  ratings: ReviewRatings;
  text: string;
  createdAt: string;
}
export interface MyReviewRequest {
  id: string;
  title: string;
  status: 'open' | 'closed';
  hidden: boolean;
  note: string;
  createdAt: string;
  average: Record<ReviewCriterion, number | null>;
  reviews: ReceivedReview[];
}
export type ReportTarget = { targetType: 'blueprint'; targetId: string /* share token */ } | { targetType: 'review' | 'review_request'; targetId: string };
export type ReportReason = 'spam' | 'abuse' | 'offensive' | 'other';

export interface ModerationItem {
  targetType: 'blueprint' | 'review' | 'review_request';
  targetId: string;
  hidden: boolean;
  reportCount: number;
  reasons: string[];
  notes: string[];
  preview: string;
}

export interface TeamSummary {
  id: string;
  name: string;
  role: 'admin' | 'member';
  memberCount: number;
  planActive: boolean;
  /** Admins only. */
  seats?: number;
  planExpiresAt?: string | null;
}
export interface TeamMember {
  memberId: string;
  displayName: string;
  role: 'admin' | 'member';
  joinedAt: string;
  isMe: boolean;
}
export interface TeamInvite {
  id: string;
  role: 'admin' | 'member';
  expiresAt: string;
  createdAt: string;
}
export interface TeamProgressMember {
  memberId: string;
  displayName: string;
  role: 'admin' | 'member';
  levelsDone: number;
  /** 0 to 100. */
  readiness: number;
  lastActiveAt: string | null;
}
export interface TeamProgress {
  team: { id: string; name: string };
  members: TeamProgressMember[];
  summary: { memberCount: number; activeLast7Days: number; averageLevelsDone: number; averageReadiness: number };
}

/** The full JSON export of a player's data (GET /account/export). */
export type AccountExport = Record<string, unknown> & { format: number; exportedAt: string };
