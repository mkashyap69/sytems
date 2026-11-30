-- Phase 2: weekly leagues (docs/01 section 6, docs/04 section 6.1/6.2).
-- Cohorts of about 30 players per tier. Weekly XP is written only by the service role, computed from the
-- user's synced events (never from a client total). A player's week is their local Monday to Sunday;
-- `week_start` is that Monday. Cohort assignment and settlement run in services/api (see league.ts).

create table public.league_tiers (
  tier smallint primary key check (tier between 1 and 7),
  name text not null unique
);
insert into public.league_tiers (tier, name) values
  (1, 'Localhost'), (2, 'LAN'), (3, 'Metro'), (4, 'Region'), (5, 'Continent'), (6, 'Global'), (7, 'Planet-Scale');

-- Opt-in: a row means the player takes part. Deleting it is "opt out". `tier` is where they start next week.
create table public.league_players (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  tier      smallint not null default 1 references public.league_tiers (tier),
  joined_at timestamptz not null default now()
);

create table public.leagues (
  id         uuid primary key default gen_random_uuid(),
  tier       smallint not null references public.league_tiers (tier),
  week_start date not null,
  cohort_no  integer not null check (cohort_no >= 1),
  status     text not null default 'open' check (status in ('open', 'settled')),
  created_at timestamptz not null default now(),
  unique (week_start, tier, cohort_no)
);

create table public.league_members (
  league_id  uuid not null references public.leagues (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  week_start date not null,
  weekly_xp  integer not null default 0 check (weekly_xp >= 0),
  final_rank integer check (final_rank >= 1),
  outcome    text check (outcome in ('promoted', 'demoted', 'stayed')),
  updated_at timestamptz not null default now(),
  primary key (league_id, user_id),
  -- one cohort per player per week
  unique (user_id, week_start)
);
create index league_members_league_xp_idx on public.league_members (league_id, weekly_xp desc);

alter table public.league_tiers   enable row level security;
alter table public.league_players enable row level security;
alter table public.leagues        enable row level security;
alter table public.league_members enable row level security;

-- Cohort ids of the caller. SECURITY DEFINER so policies do not recurse into league_members.
create function public.my_league_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select league_id from public.league_members where user_id = (select auth.uid())
$$;
revoke all on function public.my_league_ids() from public;
grant execute on function public.my_league_ids() to authenticated;

create policy tiers_read on public.league_tiers for select to authenticated using (true);
create policy players_select_own on public.league_players for select to authenticated
  using (user_id = (select auth.uid()));
create policy leagues_select_mine on public.leagues for select to authenticated
  using (id in (select public.my_league_ids()));
-- Direct table access exposes only the caller's own member row. Others' names and XP come from league_standings().
create policy members_select_own on public.league_members for select to authenticated
  using (user_id = (select auth.uid()));

-- Standings of a cohort the caller belongs to: display names and weekly XP, no user ids, no other profile data.
-- Returns nothing for a cohort the caller is not in.
create function public.league_standings(p_league uuid)
returns table (rank bigint, display_name text, weekly_xp integer, is_me boolean)
language sql stable security definer set search_path = public as $$
  select row_number() over (order by m.weekly_xp desc, m.user_id) as rank,
         coalesce(nullif(p.display_name, ''), 'Anonymous citizen') as display_name,
         m.weekly_xp,
         m.user_id = (select auth.uid()) as is_me
    from public.league_members m
    left join public.profiles p on p.user_id = m.user_id
   where m.league_id = p_league
     and p_league in (select public.my_league_ids())
   order by 1
$$;
revoke all on function public.league_standings(uuid) from public;
grant execute on function public.league_standings(uuid) to authenticated;

-- Defence in depth: clients read only; every write goes through the service role.
revoke all on public.league_tiers, public.league_players, public.leagues, public.league_members from anon, authenticated;
grant select on public.league_tiers, public.league_players, public.leagues, public.league_members to authenticated;
