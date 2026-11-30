-- Phase 3: AI backend (docs/04 section 8). Per-user daily quotas, token accounting, optional entitlements,
-- and server-side mock interview sessions. Clients can only read their own rows; every write is by the service role.

create table public.ai_usage (
  user_id             uuid not null references auth.users (id) on delete cascade,
  route               text not null check (route in ('teach_pip', 'interview_start', 'interview_turn', 'interview_finish', 'hint')),
  day                 date not null,  -- UTC day
  count               integer not null default 0 check (count >= 0),
  input_tokens        bigint not null default 0 check (input_tokens >= 0),
  output_tokens       bigint not null default 0 check (output_tokens >= 0),
  cache_read_tokens   bigint not null default 0 check (cache_read_tokens >= 0),
  updated_at          timestamptz not null default now(),
  primary key (user_id, route, day)
);
create index ai_usage_day_idx on public.ai_usage (day, route);

-- Optional override of the free tier. Monetization comes later; until then this table is empty and everyone is free.
-- `limits` may override single routes, for example {"interview_turn": 200}.
create table public.ai_entitlements (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  tier       text not null default 'free' check (tier in ('free', 'pro')),
  limits     jsonb,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.ai_interview_sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  capstone_id text not null check (char_length(capstone_id) between 1 and 64),
  status      text not null default 'active' check (status in ('active', 'finished')),
  -- optimistic concurrency: a turn only saves if nobody else saved since it was read
  version     integer not null default 1 check (version >= 1),
  state       jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index ai_interview_sessions_user_idx on public.ai_interview_sessions (user_id, created_at desc);

alter table public.ai_usage              enable row level security;
alter table public.ai_entitlements       enable row level security;
alter table public.ai_interview_sessions enable row level security;

create policy ai_usage_select_own on public.ai_usage for select to authenticated
  using (user_id = (select auth.uid()));
create policy ai_entitlements_select_own on public.ai_entitlements for select to authenticated
  using (user_id = (select auth.uid()));
create policy ai_sessions_select_own on public.ai_interview_sessions for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.ai_usage, public.ai_entitlements, public.ai_interview_sessions from anon, authenticated;
grant select on public.ai_usage, public.ai_entitlements, public.ai_interview_sessions to authenticated;

-- Reserve one call. Atomic: the single upsert only increments while count < limit, so two parallel requests can
-- never both take the last slot. Returns allowed=false (and the current count) when the limit is reached.
create function public.ai_consume(p_user uuid, p_route text, p_day date, p_limit integer)
returns table (allowed boolean, used integer)
language plpgsql
set search_path = public
as $$
declare
  v integer;
begin
  if p_limit <= 0 then
    select u.count into v from public.ai_usage u where u.user_id = p_user and u.route = p_route and u.day = p_day;
    return query select false, coalesce(v, 0);
    return;
  end if;
  insert into public.ai_usage as u (user_id, route, day, count)
  values (p_user, p_route, p_day, 1)
  on conflict (user_id, route, day)
  do update set count = u.count + 1, updated_at = now() where u.count < p_limit
  returning u.count into v;
  if v is null then
    select u.count into v from public.ai_usage u where u.user_id = p_user and u.route = p_route and u.day = p_day;
    return query select false, coalesce(v, 0);
  else
    return query select true, v;
  end if;
end;
$$;

-- Give a reserved call back (the model produced nothing useful). Never goes below zero.
create function public.ai_refund(p_user uuid, p_route text, p_day date)
returns void
language sql
set search_path = public
as $$
  update public.ai_usage set count = greatest(count - 1, 0), updated_at = now()
  where user_id = p_user and route = p_route and day = p_day;
$$;

-- Add token counts to the day's row (also atomic: one statement).
create function public.ai_record_tokens(p_user uuid, p_route text, p_day date, p_input bigint, p_output bigint, p_cache_read bigint)
returns void
language sql
set search_path = public
as $$
  insert into public.ai_usage as u (user_id, route, day, count, input_tokens, output_tokens, cache_read_tokens)
  values (p_user, p_route, p_day, 0, greatest(p_input, 0), greatest(p_output, 0), greatest(p_cache_read, 0))
  on conflict (user_id, route, day)
  do update set input_tokens = u.input_tokens + excluded.input_tokens,
                output_tokens = u.output_tokens + excluded.output_tokens,
                cache_read_tokens = u.cache_read_tokens + excluded.cache_read_tokens,
                updated_at = now();
$$;

revoke all on function public.ai_consume(uuid, text, date, integer) from public, anon, authenticated;
revoke all on function public.ai_refund(uuid, text, date) from public, anon, authenticated;
revoke all on function public.ai_record_tokens(uuid, text, date, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.ai_consume(uuid, text, date, integer) to service_role;
grant execute on function public.ai_refund(uuid, text, date) to service_role;
grant execute on function public.ai_record_tokens(uuid, text, date, bigint, bigint, bigint) to service_role;
