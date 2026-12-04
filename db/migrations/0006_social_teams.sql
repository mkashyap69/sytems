-- Friends, guilds, community design reviews, moderation, teams (B2B). Account deletion deletes the users row: every
-- table below cascades, and reviews written by the user are anonymised (reviewer_id set null).

create table moderators (
  user_id    text primary key references users (id) on delete cascade,
  granted_at timestamptz not null default now()
);

-- Social identity. friend_code is what a player gives a friend; it is the only handle shown outside the server.
-- is_minor is a hook: set it from age-gate results to switch free text off for that player.
create table social_profiles (
  user_id     text primary key references users (id) on delete cascade,
  friend_code text not null unique check (friend_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  is_minor    boolean not null default false,
  created_at  timestamptz not null default now()
);

create table friendships (
  id           uuid primary key default gen_random_uuid(),
  requester_id text not null references users (id) on delete cascade,
  addressee_id text not null references users (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at   timestamptz not null default now(),
  check (requester_id <> addressee_id)
);
-- One friendship per pair, whichever way it was requested.
create unique index friendships_pair_idx on friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_addressee_idx on friendships (addressee_id);

create table blocks (
  id         uuid primary key default gen_random_uuid(),
  blocker_id text not null references users (id) on delete cascade,
  blocked_id text not null references users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table guilds (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 3 and 30),
  join_code  text not null unique check (join_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  owner_id   text not null references users (id) on delete cascade,
  max_size   integer not null default 30 check (max_size between 2 and 100),
  created_at timestamptz not null default now()
);

create table guild_members (
  id        uuid primary key default gen_random_uuid(),
  guild_id  uuid not null references guilds (id) on delete cascade,
  -- one guild per player
  user_id   text not null unique references users (id) on delete cascade,
  role      text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now()
);
create index guild_members_guild_idx on guild_members (guild_id);
create unique index guild_one_owner_idx on guild_members (guild_id) where role = 'owner';

-- A guild can never grow past its max_size, even with parallel joins (rows of the guild are locked while counting).
create function guild_members_limit() returns trigger
language plpgsql  as $$
declare
  cap integer;
  n   integer;
begin
  select max_size into cap from guilds where id = new.guild_id for update;
  select count(*) into n from guild_members where guild_id = new.guild_id;
  if n >= cap then
    raise exception 'guild_full' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger guild_members_limit before insert on guild_members
  for each row execute function guild_members_limit();

-- Community reviews: the owner asks for a review of one of their shared blueprints.
create table review_requests (
  id           uuid primary key default gen_random_uuid(),
  blueprint_id uuid not null references blueprints (id) on delete cascade,
  owner_id     text not null references users (id) on delete cascade,
  note         text not null default '' check (char_length(note) <= 300),
  status       text not null default 'open' check (status in ('open', 'closed')),
  hidden       boolean not null default false,
  mod_decision text check (mod_decision in ('restored', 'removed')),
  created_at   timestamptz not null default now()
);
create unique index review_requests_one_open_idx on review_requests (blueprint_id) where status = 'open';
create index review_requests_open_idx on review_requests (status, created_at desc);

create table design_reviews (
  id           uuid primary key default gen_random_uuid(),
  request_id   uuid not null references review_requests (id) on delete cascade,
  -- set null when the reviewer deletes their account: the review stays, the author is gone
  reviewer_id  text references users (id) on delete set null,
  -- one integer from 1 to 5 per criterion
  ratings      jsonb not null check (
    ratings ?& array['clarity', 'scalability', 'reliability', 'cost']
    and (ratings->>'clarity')::int between 1 and 5
    and (ratings->>'scalability')::int between 1 and 5
    and (ratings->>'reliability')::int between 1 and 5
    and (ratings->>'cost')::int between 1 and 5),
  body         text not null check (char_length(body) between 10 and 1000),
  hidden       boolean not null default false,
  mod_decision text check (mod_decision in ('restored', 'removed')),
  created_at   timestamptz not null default now(),
  unique (request_id, reviewer_id)
);

-- target_id is a blueprint share token or a review / review request id. One report per reporter and target.
create table reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id text references users (id) on delete set null,
  target_type text not null check (target_type in ('blueprint', 'review', 'review_request')),
  target_id   text not null check (char_length(target_id) between 1 and 64),
  reason      text not null check (reason in ('spam', 'abuse', 'offensive', 'other')),
  note        text not null default '' check (char_length(note) <= 300),
  created_at  timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create index reports_target_idx on reports (target_type, target_id);

-- Teams (B2B). seats and plan_expires_at are set by billing (a Stripe webhook), never by the org admin.
create table orgs (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (char_length(name) between 2 and 60),
  seats           integer not null default 0 check (seats >= 0),
  plan_expires_at timestamptz,
  created_by      text references users (id) on delete set null,
  created_at      timestamptz not null default now()
);
create table org_members (
  id        uuid primary key default gen_random_uuid(),
  org_id    uuid not null references orgs (id) on delete cascade,
  user_id   text not null references users (id) on delete cascade,
  role      text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  unique (org_id, user_id)
);
create index org_members_user_idx on org_members (user_id);
-- Invites keep only hashes: the random token (sha-256) and the lower-cased email (sha-256). The plain token is
-- shown once, to the mailer.
create table org_invites (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references orgs (id) on delete cascade,
  email_hash  text not null check (char_length(email_hash) = 64),
  token_hash  text not null unique check (char_length(token_hash) = 64),
  role        text not null default 'member' check (role in ('admin', 'member')),
  expires_at  timestamptz not null,
  accepted_at timestamptz,
  created_by  text references users (id) on delete set null,
  created_at  timestamptz not null default now()
);

