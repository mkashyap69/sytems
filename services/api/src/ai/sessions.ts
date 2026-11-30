import type { InterviewState } from '@stackopolis/ai';

export interface InterviewSession {
  id: string;
  userId: string;
  version: number;
  state: InterviewState;
}

/** Server-side storage for mock interviews. The client only ever holds the session id. */
export interface InterviewSessionRepository {
  create(userId: string, state: InterviewState): Promise<InterviewSession>;
  /** Only returns the session if it belongs to the user. */
  get(userId: string, id: string): Promise<InterviewSession | null>;
  /** Compare-and-set on version. Returns false if someone saved in between. */
  save(session: InterviewSession, next: InterviewState): Promise<boolean>;
}

export class MemoryInterviewSessionRepository implements InterviewSessionRepository {
  readonly sessions = new Map<string, InterviewSession>();
  private n = 0;
  async create(userId: string, state: InterviewState): Promise<InterviewSession> {
    const s = { id: `00000000-0000-4000-8000-${String(++this.n).padStart(12, '0')}`, userId, version: 1, state: structuredClone(state) };
    this.sessions.set(s.id, s);
    return structuredClone(s);
  }
  async get(userId: string, id: string): Promise<InterviewSession | null> {
    const s = this.sessions.get(id);
    return s && s.userId === userId ? structuredClone(s) : null;
  }
  async save(session: InterviewSession, next: InterviewState): Promise<boolean> {
    const cur = this.sessions.get(session.id);
    if (!cur || cur.version !== session.version) return false;
    cur.version += 1;
    cur.state = structuredClone(next);
    return true;
  }
}

interface Row {
  id: string;
  user_id: string;
  version: number;
  state: InterviewState;
}
const toSession = (r: Row): InterviewSession => ({ id: r.id, userId: r.user_id, version: r.version, state: r.state });

/** Service-role adapter. Every query filters by user_id, because the service role bypasses RLS. */
export class SupabaseInterviewSessionRepository implements InterviewSessionRepository {
  constructor(private readonly db: { from(table: string): any }) {}
  async create(userId: string, state: InterviewState): Promise<InterviewSession> {
    const { data, error } = await this.db
      .from('ai_interview_sessions')
      .insert({ user_id: userId, capstone_id: state.capstoneId, status: state.status, state })
      .select('id,user_id,version,state')
      .single();
    if (error) throw new Error(`create interview: ${error.message}`);
    return toSession(data as Row);
  }
  async get(userId: string, id: string): Promise<InterviewSession | null> {
    const { data, error } = await this.db.from('ai_interview_sessions').select('id,user_id,version,state').eq('id', id).eq('user_id', userId).maybeSingle();
    if (error) throw new Error(`get interview: ${error.message}`);
    return data ? toSession(data as Row) : null;
  }
  async save(session: InterviewSession, next: InterviewState): Promise<boolean> {
    const { data, error } = await this.db
      .from('ai_interview_sessions')
      .update({ state: next, status: next.status, version: session.version + 1, updated_at: new Date().toISOString() })
      .eq('id', session.id)
      .eq('user_id', session.userId)
      .eq('version', session.version)
      .select('id');
    if (error) throw new Error(`save interview: ${error.message}`);
    return (data as unknown[]).length === 1;
  }
}
