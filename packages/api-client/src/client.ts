import { initialState, replay } from '@stackopolis/game-core/core';
import type { GameEvent, PlayerState } from '@stackopolis/game-core/core';
import type {
  AccountExport,
  BlockTarget,
  BlockedPlayer,
  Blueprint,
  BlueprintSummary,
  EventLeaderboard,
  EventSubmitResponse,
  Entitlements,
  FriendRequests,
  Friend,
  Guild,
  ModerationItem,
  MyReviewRequest,
  OpenReviewRequest,
  ReportReason,
  ReportTarget,
  ReviewRatings,
  SaveBlueprintRequest,
  SeasonalEvent,
  SharedBlueprint,
  TeamInvite,
  TeamMember,
  TeamProgress,
  TeamSummary,
} from './community-types';
import type { Graph } from './community-graph';
import type {
  Account,
  ApiClientOptions,
  CallResult,
  Clock,
  DailyIncidentLeaderboard,
  DailyIncidentPuzzle,
  DailyIncidentSubmission,
  DailyIncidentSubmitResponse,
  LeagueResponse,
  FlushResult,
  AiResponse,
  HintRequest,
  HydrateResult,
  InterviewFinished,
  InterviewStarted,
  InterviewTurnReply,
  QuotaExceeded,
  TeachPipGrade,
  TeachPipRequest,
  PullOptions,
  PullResponse,
  PullResult,
  Rejection,
  SyncResponse,
  VerifiedIncidentResult,
} from './types';

const realClock: Clock = { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };

interface Persisted {
  outbox: GameEvent[];
  /** Last state returned by the server (null until the first successful sync). */
  server: PlayerState | null;
  userId: string | null;
  /** Ids the server permanently refused. Kept so the app can surface them. */
  rejected: Rejection[];
}

const byAtThenId = (a: GameEvent, b: GameEvent) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Union by id (server copy wins), ordered by (at, id). `localOnly` lists local ids the server lacks. */
export function mergeEvents(
  local: readonly GameEvent[],
  server: readonly GameEvent[],
): { events: GameEvent[]; localOnly: string[] } {
  const byId = new Map<string, GameEvent>();
  for (const e of server) byId.set(e.id, e);
  const localOnly: string[] = [];
  for (const e of local) {
    if (!byId.has(e.id)) {
      byId.set(e.id, e);
      localOnly.push(e.id);
    }
  }
  return { events: [...byId.values()].sort(byAtThenId), localOnly };
}

export class ApiClient {
  private readonly opts: Required<Omit<ApiClientOptions, 'fetch' | 'clock' | 'random'>> & {
    fetch: typeof fetch;
    clock: Clock;
    random: () => number;
  };
  private data: Persisted = { outbox: [], server: null, userId: null, rejected: [] };
  private loaded: Promise<void> | null = null;
  private account: Account | null = null;
  private inflight: Promise<FlushResult> | null = null;
  private listeners = new Set<() => void>();

  constructor(options: ApiClientOptions) {
    this.opts = {
      namespace: 'stackopolis',
      batchSize: 200,
      maxRetries: 4,
      baseDelayMs: 1000,
      maxDelayMs: 60_000,
      fetch: (...a) => globalThis.fetch(...a),
      clock: realClock,
      random: () => 0,
      ...options,
    } as ApiClient['opts'];
  }

  private get key() {
    return `${this.opts.namespace}:sync`;
  }

  private load(): Promise<void> {
    this.loaded ??= (async () => {
      const raw = await this.opts.storage.getItem(this.key);
      if (raw) this.data = { ...this.data, ...(JSON.parse(raw) as Partial<Persisted>) };
    })();
    return this.loaded;
  }

  private async persist(): Promise<void> {
    await this.opts.storage.setItem(this.key, JSON.stringify(this.data));
    for (const l of this.listeners) l();
  }

  /** Subscribe to local changes (enqueue, flush results). */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  get isGuest(): boolean {
    return this.account === null;
  }

  /** Restore persisted data. Call once at startup (other methods call it implicitly). */
  async init(): Promise<void> {
    await this.load();
  }

  /** Attach an authenticated account (e.g. after sign-in). Pending events stay queued. */
  setAccount(account: Account | null): void {
    this.account = account;
  }

  /**
   * Guest to account upgrade: keep the local outbox, attach the account and push everything.
   * Event ids are client-generated, so events the server already has are reported as duplicates.
   */
  async upgradeGuest(account: Account): Promise<FlushResult> {
    await this.load();
    this.account = account;
    this.data.userId = account.userId;
    await this.persist();
    return this.flush();
  }

  /** Write an event locally first; sync happens on flush(). Re-enqueueing an id is a no-op. */
  async enqueue(event: GameEvent): Promise<void> {
    await this.load();
    if (this.data.outbox.some((e) => e.id === event.id)) return;
    if (this.data.server?.seen[event.id]) return;
    this.data.outbox.push(event);
    await this.persist();
  }

  async pending(): Promise<GameEvent[]> {
    await this.load();
    return [...this.data.outbox];
  }

  async rejected(): Promise<Rejection[]> {
    await this.load();
    return [...this.data.rejected];
  }

  /** Optimistic state: last server state plus every unacknowledged event. */
  async getState(): Promise<PlayerState> {
    await this.load();
    // An older cached server state may lack newer fields (inventory, achievements...): fill them from defaults.
    const server = this.data.server ? { ...initialState(), ...this.data.server } : initialState();
    return replay(this.data.outbox, server);
  }

  /** Send everything pending. Concurrent calls share one run. */
  flush(): Promise<FlushResult> {
    this.inflight ??= this.run().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async run(): Promise<FlushResult> {
    await this.load();
    const rejected: Rejection[] = [];
    let sent = 0;
    if (!this.account) return { ok: false, reason: 'guest', sent, rejected };

    while (this.data.outbox.length > 0) {
      const batch = this.data.outbox.slice(0, this.opts.batchSize);
      const res = await this.postWithRetry(batch);
      if ('failure' in res) return { ok: false, reason: res.failure, sent, rejected };
      const done = new Set([...res.accepted, ...res.duplicate, ...res.rejected.map((r) => r.id)]);
      // Anything the server did not mention stays queued; guard against an endless loop.
      const before = this.data.outbox.length;
      this.data.outbox = this.data.outbox.filter((e) => !done.has(e.id));
      this.data.server = res.state;
      this.data.rejected.push(...res.rejected);
      rejected.push(...res.rejected);
      sent += batch.length;
      await this.persist();
      if (this.data.outbox.length === before) return { ok: false, reason: 'server-error', sent, rejected };
    }
    return { ok: true, sent, rejected };
  }

  /**
   * Download the whole server log, page by page. Stores the returned server state so pulled events
   * are never re-sent (they are dropped from the outbox and enqueue() ignores them).
   */
  async pullAll(options: PullOptions = {}): Promise<PullResult> {
    await this.load();
    const events: GameEvent[] = [];
    if (!this.account) return { ok: false, reason: 'guest', events };
    let cursor: string | null = null;
    let page = 0;
    let last: PullResponse | null = null;
    do {
      const qs: string[] = [];
      if (options.pageSize) qs.push(`limit=${options.pageSize}`);
      if (cursor) qs.push(`after=${encodeURIComponent(cursor)}`);
      const res = await this.requestWithRetry<PullResponse>(`/sync/events${qs.length ? `?${qs.join('&')}` : ''}`);
      if ('failure' in res) return { ok: false, reason: res.failure, events };
      events.push(...res.events);
      options.onPage?.(res.events, page++);
      last = res;
      cursor = res.nextCursor;
    } while (cursor);
    this.data.server = last.state;
    this.data.outbox = this.data.outbox.filter((e) => !last.state.seen[e.id]);
    await this.persist();
    return { ok: true, events, state: last.state, serverTime: last.serverTime };
  }

  /**
   * New-device sign-in: pull the server log and merge it with the local one by id.
   * Local-only events are queued for upload (call flush() next); server events are never re-sent.
   */
  async hydrate(localEvents: readonly GameEvent[], options: PullOptions = {}): Promise<HydrateResult> {
    const pulled = await this.pullAll(options);
    if (!pulled.ok) return { ok: false, reason: pulled.reason };
    const { events, localOnly } = mergeEvents(localEvents, pulled.events);
    const need = new Set(localOnly);
    for (const e of events) if (need.has(e.id)) await this.enqueue(e);
    return { ok: true, events, toUpload: localOnly, state: pulled.state };
  }

  private postWithRetry(batch: GameEvent[]) {
    return this.requestWithRetry<SyncResponse>('/sync', {
      method: 'POST',
      body: JSON.stringify({ events: batch }),
    });
  }

  private async requestWithRetry<T>(
    path: string,
    init: { method?: string; body?: string; finalOn429?: boolean; anonymous?: boolean } = {},
  ): Promise<T | { failure: 'offline' | 'unauthorized' | 'server-error'; status?: number; error?: string; body?: unknown }> {
    const { maxRetries, baseDelayMs, maxDelayMs, clock, random } = this.opts;
    let failure: 'offline' | 'server-error' = 'offline';
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (attempt > 0) {
        const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
        await clock.sleep(delay * (1 + random() * 0.25));
      }
      try {
        const token = init.anonymous && !this.account ? null : await this.account!.getToken();
        const r = await this.opts.fetch(`${this.opts.baseUrl}${path}`, {
          method: init.method ?? 'GET',
          headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
          ...(init.body ? { body: init.body } : {}),
        });
        if (r.status === 401 || r.status === 403) return { failure: 'unauthorized' };
        // 201 Created is an answer too (saving a design, making a team, a friend request...): never retry it, or it is made twice.
        if (r.status === 200 || r.status === 201) return (await r.json()) as T;
        // A quota 429 is an answer, not a hiccup: retrying cannot help and the calls are not free.
        if (r.status === 429 && init.finalOn429) {
          const body: unknown = await r.json().catch(() => undefined);
          return { failure: 'server-error', status: 429, body };
        }
        if (r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) {
          const body: unknown = await r.json().catch(() => undefined);
          const error = (body as { error?: unknown } | undefined)?.error;
          return { failure: 'server-error', status: r.status, body, ...(typeof error === 'string' ? { error } : {}) };
        }
        failure = 'server-error';
      } catch {
        failure = 'offline';
      }
    }
    return { failure };
  }

  // League and Daily Incident. Same auth, retry and backoff as sync; they never touch the outbox.

  /** My cohort standings for the current week. */
  getLeague(): Promise<CallResult<LeagueResponse>> {
    return this.call<LeagueResponse>('/league');
  }

  /** Join or leave leagues. */
  setLeagueOptIn(optIn: boolean): Promise<CallResult<{ optedIn: boolean }>> {
    return this.call('/league/opt', { method: 'POST', body: JSON.stringify({ optIn }) });
  }

  /** The day's puzzle and seed (today in UTC when `date` is omitted). */
  getDailyIncident(date?: string): Promise<CallResult<DailyIncidentPuzzle>> {
    return this.call(`/daily-incident/today${date ? `?date=${encodeURIComponent(date)}` : ''}`);
  }

  /**
   * Submit a design. The server re-simulates it; a claim that does not match comes back as
   * { ok: false, reason: 'rejected', verified } so the app can show the real numbers.
   */
  submitDailyIncident(submission: DailyIncidentSubmission): Promise<CallResult<DailyIncidentSubmitResponse>> {
    return this.call('/daily-incident/submit', { method: 'POST', body: JSON.stringify(submission) });
  }

  getDailyIncidentLeaderboard(date?: string): Promise<CallResult<DailyIncidentLeaderboard>> {
    return this.call(`/daily-incident/leaderboard${date ? `?date=${encodeURIComponent(date)}` : ''}`);
  }

  // AI (Phase 3). Same auth and retry as the other calls, except a quota 429 is returned at once as
  // { ok: false, reason: 'quota-exceeded', quota }. A `fallback` response is a successful call: show the model answer.

  /** Grade a Teach Pip explanation. */
  teachPip(req: TeachPipRequest): Promise<CallResult<AiResponse<{ result: TeachPipGrade }>>> {
    return this.call('/ai/teach-pip', { method: 'POST', body: JSON.stringify(req), finalOn429: true });
  }

  /** One short hint for the current build. */
  hint(req: HintRequest): Promise<CallResult<AiResponse<{ hint: string }>>> {
    return this.call('/ai/hint', { method: 'POST', body: JSON.stringify(req), finalOn429: true });
  }

  /** Mock interview with Wren. The session lives on the server; keep the sessionId. */
  readonly interview = {
    start: (capstoneId: string): Promise<CallResult<AiResponse<InterviewStarted>>> =>
      this.call('/ai/interview', { method: 'POST', body: JSON.stringify({ action: 'start', capstoneId }), finalOn429: true }),
    turn: (sessionId: string, message: string): Promise<CallResult<AiResponse<InterviewTurnReply>>> =>
      this.call('/ai/interview', { method: 'POST', body: JSON.stringify({ action: 'turn', sessionId, message }), finalOn429: true }),
    finish: (sessionId: string): Promise<CallResult<AiResponse<InterviewFinished>>> =>
      this.call('/ai/interview', { method: 'POST', body: JSON.stringify({ action: 'finish', sessionId }), finalOn429: true }),
  };

  // Phase 3 and 4: gallery, events, entitlements, friends, guilds, reviews, teams, account. Same auth, retry and
  // CallResult rules as above. Refusals carry `error` (a machine code such as pro_required, guild_full,
  // link_not_allowed) and `message` (plain words to show).

  private post<T>(path: string, body?: unknown): Promise<CallResult<T>> {
    return this.call<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) });
  }
  private del<T>(path: string, body?: unknown): Promise<CallResult<T>> {
    return this.call<T>(path, { method: 'DELETE', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  }

  /** Blueprint Gallery and Sandbox saves (origin 'sandbox'). */
  readonly blueprints = {
    save: (req: SaveBlueprintRequest): Promise<CallResult<BlueprintSummary>> => this.post('/blueprints', req),
    list: async (): Promise<CallResult<BlueprintSummary[]>> => {
      const r = await this.call<{ blueprints: BlueprintSummary[] }>('/blueprints');
      return r.ok ? { ok: true, data: r.data.blueprints } : r;
    },
    get: (id: string): Promise<CallResult<Blueprint>> => this.call(`/blueprints/${encodeURIComponent(id)}`),
    remove: (id: string): Promise<CallResult<{ deleted: true }>> => this.del(`/blueprints/${encodeURIComponent(id)}`),
    /** Makes (or returns) the unguessable link token. Open it with `shared`. */
    share: (id: string): Promise<CallResult<{ shareToken: string; sharePath: string }>> => this.post(`/blueprints/${encodeURIComponent(id)}/share`),
    unshare: (id: string): Promise<CallResult<{ shared: false }>> => this.post(`/blueprints/${encodeURIComponent(id)}/unshare`),
    /** Public read by share token. Works without an account. */
    shared: (token: string): Promise<CallResult<SharedBlueprint>> => this.call(`/shared/${encodeURIComponent(token)}`, { anonymous: true }),
    /** Copy a shared blueprint into my gallery. The copy credits the author by display name. */
    remix: (token: string, title?: string): Promise<CallResult<BlueprintSummary>> =>
      this.post(`/shared/${encodeURIComponent(token)}/remix`, title === undefined ? {} : { title }),
  };

  /** Seasonal events. Scoring is verified on the server, like the Daily Incident. */
  readonly events = {
    active: async (): Promise<CallResult<SeasonalEvent[]>> => {
      const r = await this.call<{ events: SeasonalEvent[] }>('/events/active');
      return r.ok ? { ok: true, data: r.data.events } : r;
    },
    join: (id: string): Promise<CallResult<{ joined: true }>> => this.post(`/events/${encodeURIComponent(id)}/join`),
    submit: (id: string, submission: { graph: Graph; claimed: { stars: number; costPerMonth: number; p99Ms: number } }): Promise<CallResult<EventSubmitResponse>> =>
      this.post(`/events/${encodeURIComponent(id)}/submit`, submission),
    leaderboard: (id: string): Promise<CallResult<EventLeaderboard>> => this.call(`/events/${encodeURIComponent(id)}/leaderboard`),
  };

  /** What this player has paid for and which features it unlocks. Purchases happen in the store; the webhook updates this. */
  getEntitlements(): Promise<CallResult<Entitlements>> {
    return this.call('/me/entitlements');
  }

  readonly friends = {
    code: (): Promise<CallResult<{ code: string }>> => this.call('/friends/code'),
    request: (code: string): Promise<CallResult<{ status: 'pending' | 'accepted'; id: string }>> => this.post('/friends/requests', { code }),
    requests: (): Promise<CallResult<FriendRequests>> => this.call('/friends/requests'),
    accept: (id: string): Promise<CallResult<{ status: 'accepted' }>> => this.post(`/friends/requests/${encodeURIComponent(id)}/accept`),
    decline: (id: string): Promise<CallResult<{ status: 'declined' }>> => this.post(`/friends/requests/${encodeURIComponent(id)}/decline`),
    list: async (): Promise<CallResult<Friend[]>> => {
      const r = await this.call<{ friends: Friend[] }>('/friends');
      return r.ok ? { ok: true, data: r.data.friends } : r;
    },
    remove: (id: string): Promise<CallResult<{ removed: true }>> => this.del(`/friends/${encodeURIComponent(id)}`),
  };

  readonly blocks = {
    add: (target: BlockTarget): Promise<CallResult<{ id: string }>> => this.post('/blocks', target),
    list: async (): Promise<CallResult<BlockedPlayer[]>> => {
      const r = await this.call<{ blocks: BlockedPlayer[] }>('/blocks');
      return r.ok ? { ok: true, data: r.data.blocks } : r;
    },
    remove: (id: string): Promise<CallResult<{ removed: true }>> => this.del(`/blocks/${encodeURIComponent(id)}`),
  };

  readonly guilds = {
    create: (name: string): Promise<CallResult<{ name: string; joinCode: string }>> => this.post('/guilds', { name }),
    join: (code: string): Promise<CallResult<{ name: string }>> => this.post('/guilds/join', { code }),
    /** My guild with its weekly XP board, or null. */
    mine: async (): Promise<CallResult<Guild | null>> => {
      const r = await this.call<{ guild: Guild | null }>('/guilds/mine');
      return r.ok ? { ok: true, data: r.data.guild } : r;
    },
    leave: (): Promise<CallResult<{ left: true }>> => this.post('/guilds/leave'),
    kick: (memberId: string): Promise<CallResult<{ removed: true }>> => this.del(`/guilds/members/${encodeURIComponent(memberId)}`),
  };

  /** Community design reviews of shared blueprints. */
  readonly reviews = {
    request: (blueprintId: string, note = ''): Promise<CallResult<{ id: string }>> => this.post('/reviews/requests', { blueprintId, note }),
    open: async (): Promise<CallResult<OpenReviewRequest[]>> => {
      const r = await this.call<{ requests: OpenReviewRequest[] }>('/reviews/requests/open');
      return r.ok ? { ok: true, data: r.data.requests } : r;
    },
    mine: async (): Promise<CallResult<MyReviewRequest[]>> => {
      const r = await this.call<{ requests: MyReviewRequest[] }>('/reviews/requests/mine');
      return r.ok ? { ok: true, data: r.data.requests } : r;
    },
    leave: (requestId: string, review: { ratings: ReviewRatings; text: string }): Promise<CallResult<{ id: string }>> =>
      this.post(`/reviews/requests/${encodeURIComponent(requestId)}/reviews`, review),
    close: (requestId: string): Promise<CallResult<{ status: 'closed' }>> => this.post(`/reviews/requests/${encodeURIComponent(requestId)}/close`),
  };

  /** Report a post. Enough reports hide it until a moderator decides. */
  report(target: ReportTarget, reason: ReportReason, note = ''): Promise<CallResult<{ status: 'received' | 'already_reported' }>> {
    return this.post('/reports', { ...target, reason, note });
  }

  /** Moderator tools. Everyone else gets reason 'not-found'. */
  readonly moderation = {
    queue: async (): Promise<CallResult<ModerationItem[]>> => {
      const r = await this.call<{ items: ModerationItem[] }>('/moderation/queue');
      return r.ok ? { ok: true, data: r.data.items } : r;
    },
    decide: (targetType: ModerationItem['targetType'], targetId: string, action: 'restore' | 'remove'): Promise<CallResult<{ status: 'restored' | 'removed' }>> =>
      this.post('/moderation/decisions', { targetType, targetId, action }),
  };

  /** Teams (B2B). Progress and member lists are for team admins; others get reason 'not-found'. */
  readonly teams = {
    create: (name: string): Promise<CallResult<{ id: string; name: string }>> => this.post('/teams', { name }),
    mine: async (): Promise<CallResult<TeamSummary[]>> => {
      const r = await this.call<{ teams: TeamSummary[] }>('/teams');
      return r.ok ? { ok: true, data: r.data.teams } : r;
    },
    /** Returns `token` only when the server has no mailer (development). */
    invite: (teamId: string, email: string, role: 'admin' | 'member' = 'member'): Promise<CallResult<{ id: string; expiresAt: string; token?: string }>> =>
      this.post(`/teams/${encodeURIComponent(teamId)}/invites`, { email, role }),
    invites: async (teamId: string): Promise<CallResult<TeamInvite[]>> => {
      const r = await this.call<{ invites: TeamInvite[] }>(`/teams/${encodeURIComponent(teamId)}/invites`);
      return r.ok ? { ok: true, data: r.data.invites } : r;
    },
    revokeInvite: (teamId: string, inviteId: string): Promise<CallResult<{ revoked: true }>> =>
      this.del(`/teams/${encodeURIComponent(teamId)}/invites/${encodeURIComponent(inviteId)}`),
    acceptInvite: (token: string): Promise<CallResult<{ id: string; name: string }>> => this.post('/teams/invites/accept', { token }),
    members: async (teamId: string): Promise<CallResult<TeamMember[]>> => {
      const r = await this.call<{ members: TeamMember[] }>(`/teams/${encodeURIComponent(teamId)}/members`);
      return r.ok ? { ok: true, data: r.data.members } : r;
    },
    removeMember: (teamId: string, memberId: string): Promise<CallResult<{ removed: true }>> =>
      this.del(`/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberId)}`),
    setRole: (teamId: string, memberId: string, role: 'admin' | 'member'): Promise<CallResult<{ role: 'admin' | 'member' }>> =>
      this.post(`/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberId)}/role`, { role }),
    leave: (teamId: string): Promise<CallResult<{ left: true }>> => this.post(`/teams/${encodeURIComponent(teamId)}/leave`),
    progress: (teamId: string): Promise<CallResult<TeamProgress>> => this.call(`/teams/${encodeURIComponent(teamId)}/progress`),
  };

  /** Privacy. Export returns everything we hold as JSON. Delete needs the exact phrase and cannot be undone. */
  readonly privacy = {
    export: (): Promise<CallResult<AccountExport>> => this.call('/account/export'),
    deleteAccount: (): Promise<CallResult<{ deleted: true }>> => this.del('/account', { confirm: 'DELETE MY ACCOUNT' }),
  };

  private async call<T>(path: string, init: { method?: string; body?: string; finalOn429?: boolean; anonymous?: boolean } = {}): Promise<CallResult<T>> {
    await this.load();
    if (!this.account && !init.anonymous) return { ok: false, reason: 'guest' };
    const res = await this.requestWithRetry<T>(path, init);
    if (typeof res === 'object' && res !== null && 'failure' in res) {
      const f = res as { failure: 'offline' | 'unauthorized' | 'server-error'; status?: number; error?: string; body?: unknown };
      if (f.failure !== 'server-error') return { ok: false, reason: f.failure };
      const b = f.body as ({ verified?: VerifiedIncidentResult; message?: unknown; error?: unknown } & Partial<QuotaExceeded>) | undefined;
      if (f.status === 429 && b?.error === 'quota_exceeded') {
        const quota: QuotaExceeded = { route: b.route!, limit: Number(b.limit), used: Number(b.used), resetsAt: String(b.resetsAt), message: String(b.message ?? '') };
        return { ok: false, reason: 'quota-exceeded', error: 'quota_exceeded', message: quota.message, quota };
      }
      const reason = f.status === 404 ? 'not-found' : f.status !== undefined ? 'rejected' : 'server-error';
      const v = b?.verified;
      return {
        ok: false,
        reason,
        ...(f.error ? { error: f.error } : {}),
        ...(typeof b?.message === 'string' ? { message: b.message } : {}),
        ...(v ? { verified: v } : {}),
      };
    }
    return { ok: true, data: res as T };
  }
}
