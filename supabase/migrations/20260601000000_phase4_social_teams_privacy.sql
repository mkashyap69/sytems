-- Phase 4: friends, guilds, community design reviews, moderation, teams (B2B). Account deletion is by deleting the
-- auth user: every table below cascades, and reviews written by the user are anonymised (reviewer_id set null).
-- Clients can only read their own rows. Every write goes through the service role.

create table public.moderators (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  granted_at timestamptz not null default now()
);

-- Social identity. friend_code is what a player gives a friend; it is the only handle shown outside the server.
-- is_minor is a hook: set it from age-gate results to switch free text off for that player.
create table public.social_profiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  friend_code text not null unique check (friend_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  is_minor    boolean not null default false,
  created_at  timestamptz not null default now()
);

create table public.friendships (
  id           uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users (id) on delete cascade,
  addressee_id uuid not null references auth.users (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at   timestamptz not null default now(),
  check (requester_id <> addressee_id)
);
-- One friendship per pair, whichever way it was requested.
create unique index friendships_pair_idx on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_addressee_idx on public.friendships (addressee_id);

create table public.blocks (
  id         uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.guilds (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 3 and 30),
  join_code  text not null unique check (join_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  owner_id   uuid not null references auth.users (id) on delete cascade,
  max_size   integer not null default 30 check (max_size between 2 and 100),
  created_at timestamptz not null default now()
);

create table public.guild_members (
  id        uuid primary key default gen_random_uuid(),
  guild_id  uuid not null references public.guilds (id) on delete cascade,
  -- one guild per player
  user_id   uuid not null unique references auth.users (id) on delete cascade,
  role      text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now()
);
create index guild_members_guild_idx on public.guild_members (guild_id);
create unique index guild_one_owner_idx on public.guild_members (guild_id) where role = 'owner';

-- A guild can never grow past its max_size, even with parallel joins (rows of the guild are locked while counting).
create function public.guild_members_limit() returns trigger
language plpgsql set search_path = public as $$
declare
  cap integer;
  n   integer;
begin
  select max_size into cap from public.guilds where id = new.guild_id for update;
  select count(*) into n from public.guild_members where guild_id = new.guild_id;
  if n >= cap then
    raise exception 'guild_full' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger guild_members_limit before insert on public.guild_members
  for each row execute function public.guild_members_limit();

-- Community reviews: the owner asks for a review of one of their shared blueprints.
create table public.review_requests (
  id           uuid primary key default gen_random_uuid(),
  blueprint_id uuid not null references public.blueprints (id) on delete cascade,
  owner_id     uuid not null references auth.users (id) on delete cascade,
  note         text not null default '' check (char_length(note) <= 300),
  status       text not null default 'open' check (status in ('open', 'closed')),
  hidden       boolean not null default false,
  mod_decision text check (mod_decision in ('restored', 'removed')),
  created_at   timestamptz not null default now()
);
create unique index review_requests_one_open_idx on public.review_requests (blueprint_id) where status = 'open';
create index review_requests_open_idx on public.review_requests (status, created_at desc);

create table public.design_reviews (
  id           uuid primary key default gen_random_uuid(),
  request_id   uuid not null references public.review_requests (id) on delete cascade,
  -- set null when the reviewer deletes their account: the review stays, the author is gone
  reviewer_id  uuid references auth.users (id) on delete set null,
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
create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users (id) on delete set null,
  target_type text not null check (target_type in ('blueprint', 'review', 'review_request')),
  target_id   text not null check (char_length(target_id) between 1 and 64),
  reason      text not null check (reason in ('spam', 'abuse', 'offensive', 'other')),
  note        text not null default '' check (char_length(note) <= 300),
  created_at  timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create index reports_target_idx on public.reports (target_type, target_id);

-- Teams (B2B). seats and plan_expires_at are set by billing (a Stripe webhook), never by the org admin.
create table public.orgs (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (char_length(name) between 2 and 60),
  seats           integer not null default 0 check (seats >= 0),
  plan_expires_at timestamptz,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now()
);
create table public.org_members (
  id        uuid primary key default gen_random_uuid(),
  org_id    uuid not null references public.orgs (id) on delete cascade,
  user_id   uuid not null references auth.users (id) on delete cascade,
  role      text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  unique (org_id, user_id)
);
create index org_members_user_idx on public.org_members (user_id);
-- Invites keep only hashes: the random token (sha-256) and the lower-cased email (sha-256). The plain token is
-- shown once, to the mailer.
create table public.org_invites (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.orgs (id) on delete cascade,
  email_hash  text not null check (char_length(email_hash) = 64),
  token_hash  text not null unique check (char_length(token_hash) = 64),
  role        text not null default 'member' check (role in ('admin', 'member')),
  expires_at  timestamptz not null,
  accepted_at timestamptz,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------------------
alter table public.moderators       enable row level security;
alter table public.social_profiles  enable row level security;
alter table public.friendships      enable row level security;
alter table public.blocks           enable row level security;
alter table public.guilds           enable row level security;
alter table public.guild_members    enable row level security;
alter table public.review_requests  enable row level security;
alter table public.design_reviews   enable row level security;
alter table public.reports          enable row level security;
alter table public.orgs             enable row level security;
alter table public.org_members      enable row level security;
alter table public.org_invites      enable row level security;

-- Membership helpers run as the table owner so policies on the member tables do not recurse into themselves.
create function public.my_guild_ids() returns setof uuid
language sql stable security definer set search_path = public as
  $$ select guild_id from public.guild_members where user_id = (select auth.uid()) $$;
create function public.my_org_ids() returns setof uuid
language sql stable security definer set search_path = public as
  $$ select org_id from public.org_members where user_id = (select auth.uid()) $$;
create function public.my_admin_org_ids() returns setof uuid
language sql stable security definer set search_path = public as
  $$ select org_id from public.org_members where user_id = (select auth.uid()) and role = 'admin' $$;
revoke all on function public.my_guild_ids(), public.my_org_ids(), public.my_admin_org_ids() from public, anon;
grant execute on function public.my_guild_ids(), public.my_org_ids(), public.my_admin_org_ids() to authenticated, service_role;

create policy moderators_select_own on public.moderators for select to authenticated
  using (user_id = (select auth.uid()));
create policy social_profiles_select_own on public.social_profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy friendships_select_own on public.friendships for select to authenticated
  using (requester_id = (select auth.uid()) or addressee_id = (select auth.uid()));
create policy blocks_select_own on public.blocks for select to authenticated
  using (blocker_id = (select auth.uid()));
create policy guilds_select_member on public.guilds for select to authenticated
  using (id in (select public.my_guild_ids()));
create policy guild_members_select_fellow on public.guild_members for select to authenticated
  using (guild_id in (select public.my_guild_ids()));
create policy review_requests_select_own on public.review_requests for select to authenticated
  using (owner_id = (select auth.uid()));
create policy design_reviews_select_own on public.design_reviews for select to authenticated
  using (reviewer_id = (select auth.uid()));
create policy reports_select_own on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()));
create policy orgs_select_member on public.orgs for select to authenticated
  using (id in (select public.my_org_ids()));
create policy org_members_select_own_or_admin on public.org_members for select to authenticated
  using (user_id = (select auth.uid()) or org_id in (select public.my_admin_org_ids()));
create policy org_invites_select_admin on public.org_invites for select to authenticated
  using (org_id in (select public.my_admin_org_ids()));

revoke all on public.moderators, public.social_profiles, public.friendships, public.blocks, public.guilds,
  public.guild_members, public.review_requests, public.design_reviews, public.reports, public.orgs,
  public.org_members, public.org_invites from anon, authenticated;
grant select on public.moderators, public.social_profiles, public.blocks, public.guilds,
  public.review_requests, public.design_reviews, public.reports, public.orgs, public.org_invites to authenticated;
-- Tables that mention other players: expose everything except the user id columns, so even a direct query with the
-- anon key cannot learn another player's id. The API serves display names instead.
grant select (id, status, created_at) on public.friendships to authenticated;
grant select (id, guild_id, role, joined_at) on public.guild_members to authenticated;
grant select (id, org_id, role, joined_at) on public.org_members to authenticated;
