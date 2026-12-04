-- AI backend (docs/04 section 8). Per-user daily quotas, token accounting, optional entitlements, and server-side
-- mock interview sessions.

create table ai_usage (
  user_id             text not null references users (id) on delete cascade,
  route               text not null check (route in ('teach_pip', 'interview_start', 'interview_turn', 'interview_finish', 'hint')),
  day                 date not null,  -- UTC day
  count               integer not null default 0 check (count >= 0),
  input_tokens        bigint not null default 0 check (input_tokens >= 0),
  output_tokens       bigint not null default 0 check (output_tokens >= 0),
  cache_read_tokens   bigint not null default 0 check (cache_read_tokens >= 0),
  updated_at          timestamptz not null default now(),
  primary key (user_id, route, day)
);
create index ai_usage_day_idx on ai_usage (day, route);

-- Optional override of the free tier. Until monetization uses it this table is empty and everyone is free.
-- `limits` may override single routes, for example {"interview_turn": 200}.
create table ai_entitlements (
  user_id    text primary key references users (id) on delete cascade,
  tier       text not null default 'free' check (tier in ('free', 'pro')),
  limits     jsonb,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

create table ai_interview_sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null references users (id) on delete cascade,
  capstone_id text not null check (char_length(capstone_id) between 1 and 64),
  status      text not null default 'active' check (status in ('active', 'finished')),
  -- optimistic concurrency: a turn only saves if nobody else saved since it was read
  version     integer not null default 1 check (version >= 1),
  state       jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index ai_interview_sessions_user_idx on ai_interview_sessions (user_id, created_at desc);

-- Reserve one call. Atomic: the single upsert only increments while count < limit, so two parallel requests can
-- never both take the last slot. Returns allowed=false (and the current count) when the limit is reached.
create function ai_consume(p_user text, p_route text, p_day date, p_limit integer)
returns table (allowed boolean, used integer)
language plpgsql
as $$
declare
  v integer;
begin
  if p_limit <= 0 then
    select u.count into v from ai_usage u where u.user_id = p_user and u.route = p_route and u.day = p_day;
    return query select false, coalesce(v, 0);
    return;
  end if;
  insert into ai_usage as u (user_id, route, day, count)
  values (p_user, p_route, p_day, 1)
  on conflict (user_id, route, day)
  do update set count = u.count + 1, updated_at = now() where u.count < p_limit
  returning u.count into v;
  if v is null then
    select u.count into v from ai_usage u where u.user_id = p_user and u.route = p_route and u.day = p_day;
    return query select false, coalesce(v, 0);
  else
    return query select true, v;
  end if;
end;
$$;

-- Give a reserved call back (the model produced nothing useful). Never goes below zero.
create function ai_refund(p_user text, p_route text, p_day date)
returns void
language sql
as $$
  update ai_usage set count = greatest(count - 1, 0), updated_at = now()
  where user_id = p_user and route = p_route and day = p_day;
$$;

-- Add token counts to the day's row (also atomic: one statement).
create function ai_record_tokens(p_user text, p_route text, p_day date, p_input bigint, p_output bigint, p_cache_read bigint)
returns void
language sql
as $$
  insert into ai_usage as u (user_id, route, day, count, input_tokens, output_tokens, cache_read_tokens)
  values (p_user, p_route, p_day, 0, greatest(p_input, 0), greatest(p_output, 0), greatest(p_cache_read, 0))
  on conflict (user_id, route, day)
  do update set input_tokens = u.input_tokens + excluded.input_tokens,
                output_tokens = u.output_tokens + excluded.output_tokens,
                cache_read_tokens = u.cache_read_tokens + excluded.cache_read_tokens,
                updated_at = now();
$$;
