-- Phase 2: Daily Incident (docs/01 section 6, docs/04 section 6.1). One global puzzle per UTC date.
-- Submissions are re-simulated on the server; only the verified result is stored for ranking.

create table public.daily_incidents (
  date       date primary key,
  -- { title, brief, sim: sim-engine Scenario, goals: sim-engine Goal[] }
  scenario   jsonb not null,
  seed       integer not null,
  created_at timestamptz not null default now()
);

create table public.daily_incident_submissions (
  user_id        uuid not null references auth.users (id) on delete cascade,
  date           date not null references public.daily_incidents (date) on delete cascade,
  graph          jsonb not null,
  -- what the client said it got; kept for audit (the server rejects mismatches before storing)
  claimed        jsonb not null,
  stars          smallint not null check (stars between 0 and 3),
  cost_per_month numeric not null check (cost_per_month >= 0),
  p99_ms         numeric not null check (p99_ms >= 0),
  error_rate     numeric not null check (error_rate >= 0),
  attempts       integer not null default 1 check (attempts >= 1),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  primary key (user_id, date)
);
-- Leaderboard order: stars desc, cost asc, p99 asc.
create index daily_incident_rank_idx on public.daily_incident_submissions (date, stars desc, cost_per_month, p99_ms);

alter table public.daily_incidents            enable row level security;
alter table public.daily_incident_submissions enable row level security;

-- The puzzle is public to signed-in players (the client needs the scenario and seed to play it).
create policy incidents_read on public.daily_incidents for select to authenticated using (true);
create policy submissions_select_own on public.daily_incident_submissions for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.daily_incidents, public.daily_incident_submissions from anon, authenticated;
grant select on public.daily_incidents, public.daily_incident_submissions to authenticated;
