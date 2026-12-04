-- Weekly leagues (docs/01 section 6, docs/04 section 6.1/6.2). Cohorts of about 30 players per tier. Weekly XP is
-- written only by the server, computed from the user's synced events (never from a client total). A player's week is
-- their local Monday to Sunday; `week_start` is that Monday. Cohort assignment and settlement run in services/api.

create table league_tiers (
  tier smallint primary key check (tier between 1 and 7),
  name text not null unique
);
insert into league_tiers (tier, name) values
  (1, 'Localhost'), (2, 'LAN'), (3, 'Metro'), (4, 'Region'), (5, 'Continent'), (6, 'Global'), (7, 'Planet-Scale');

-- Opt-in: a row means the player takes part. Deleting it is "opt out". `tier` is where they start next week.
create table league_players (
  user_id   text primary key references users (id) on delete cascade,
  tier      smallint not null default 1 references league_tiers (tier),
  joined_at timestamptz not null default now()
);

create table leagues (
  id         uuid primary key default gen_random_uuid(),
  tier       smallint not null references league_tiers (tier),
  week_start date not null,
  cohort_no  integer not null check (cohort_no >= 1),
  status     text not null default 'open' check (status in ('open', 'settled')),
  created_at timestamptz not null default now(),
  unique (week_start, tier, cohort_no)
);

create table league_members (
  league_id  uuid not null references leagues (id) on delete cascade,
  user_id    text not null references users (id) on delete cascade,
  week_start date not null,
  weekly_xp  integer not null default 0 check (weekly_xp >= 0),
  final_rank integer check (final_rank >= 1),
  outcome    text check (outcome in ('promoted', 'demoted', 'stayed')),
  updated_at timestamptz not null default now(),
  primary key (league_id, user_id),
  -- one cohort per player per week
  unique (user_id, week_start)
);
create index league_members_league_xp_idx on league_members (league_id, weekly_xp desc);
