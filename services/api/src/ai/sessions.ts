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
