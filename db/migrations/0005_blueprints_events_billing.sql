-- Blueprint Gallery and Sandbox saves, seasonal events, entitlements and billing. Only the API server touches these
-- tables, and it validates input first.

-- ---------------------------------------------------------------------------------------------------------
-- Blueprints: saved designs. origin 'level' (a finished level or capstone) or 'sandbox' (free-play canvas).
-- A share link is an unguessable random token; the owner can remove it at any time.
create table blueprints (
  id                uuid primary key default gen_random_uuid(),
  user_id           text not null references users (id) on delete cascade,
  title             text not null check (char_length(title) between 1 and 80),
  origin            text not null check (origin in ('level', 'sandbox')),
  level_id          text check (level_id is null or char_length(level_id) between 1 and 64),
  graph             jsonb not null check (jsonb_typeof(graph) = 'object' and octet_length(graph::text) <= 65536),
  -- numbers the client reported when saving (cost, p99, stars...). Display only, never used for ranking.
  sim_summary       jsonb check (sim_summary is null or octet_length(sim_summary::text) <= 2048),
  share_token       text unique check (share_token is null or char_length(share_token) between 22 and 64),
  shared_at         timestamptz,
  -- remix attribution: a display name only. remix_of is internal and never sent to clients.
  remix_of          uuid references blueprints (id) on delete set null,
  remixed_from_name text check (remixed_from_name is null or char_length(remixed_from_name) <= 60),
  -- moderation: hidden by report threshold or by a moderator (see phase 4 reports)
  hidden            boolean not null default false,
  mod_decision      text check (mod_decision in ('restored', 'removed')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check ((origin = 'level') = (level_id is not null))
);
create index blueprints_user_idx on blueprints (user_id, created_at desc);

-- ---------------------------------------------------------------------------------------------------------
-- Seasonal events. rules is JSON: { kind: 'sim', brief, scenario: {title, brief, sim, goals}, seed, minStars? }.
-- reward is JSON, for example { bytes: 100, badge: 'black-friday-2026' }.
create table seasonal_events (
  id         text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name       text not null check (char_length(name) between 1 and 80),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  rules      jsonb not null,
  reward     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table seasonal_event_entries (
  event_id       text not null references seasonal_events (id) on delete cascade,
  user_id        text not null references users (id) on delete cascade,
  joined_at      timestamptz not null default now(),
  -- null until the first verified submission
  graph          jsonb,
  stars          smallint check (stars between 0 and 3),
  cost_per_month numeric check (cost_per_month >= 0),
  p99_ms         numeric check (p99_ms >= 0),
  error_rate     numeric check (error_rate >= 0),
  attempts       integer not null default 0 check (attempts >= 0),
  updated_at     timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index seasonal_event_rank_idx on seasonal_event_entries (event_id, stars desc, cost_per_month, p99_ms);

-- ---------------------------------------------------------------------------------------------------------
-- Entitlements: what a player has paid for. One row per user, written only by the billing webhooks.
-- Team seats are granted from org membership (phase 4), not stored here.
create table entitlements (
  user_id           text primary key references users (id) on delete cascade,
  plan              text not null default 'free' check (plan in ('free', 'pro')),
  source            text check (source in ('app_store', 'play', 'stripe', 'team')),
  expires_at        timestamptz,
  -- timestamp of the newest provider event applied; older (out-of-order) events are ignored
  provider_event_at timestamptz,
  updated_at        timestamptz not null default now()
);

-- Processed webhook events. The primary key makes handling idempotent: the second delivery cannot insert.
create table billing_events (
  provider    text not null check (provider in ('stripe', 'revenuecat')),
  event_id    text not null check (char_length(event_id) between 1 and 255),
  received_at timestamptz not null default now(),
  primary key (provider, event_id)
);

-- ---------------------------------------------------------------------------------------------------------
-- Read of a shared blueprint by its token. Returns the design and the author's display name only: no user id, no
-- email. Hidden (moderated) blueprints and unshared ones return nothing.
create function get_shared_blueprint(p_token text)
returns table (title text, origin text, level_id text, graph jsonb, sim_summary jsonb, author_name text, shared_at timestamptz)
language sql
stable
as $$
  select b.title, b.origin, b.level_id, b.graph, b.sim_summary, coalesce(p.display_name, ''), b.shared_at
  from blueprints b
  left join profiles p on p.user_id = b.user_id
  where b.share_token = p_token and b.share_token is not null and not b.hidden;
$$;
