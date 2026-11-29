-- Phase 1 sync tables (docs/04 section 6.2): profiles, progress_events, player_state.
-- Events are append-only; player_state is a server-derived cache.

create table public.profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  timezone     text not null default 'UTC',
  created_at   timestamptz not null default now()
);

create table public.progress_events (
  -- the client idempotency id: a retry with the same id is a no-op
  id          uuid primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  type        text not null check (char_length(type) between 1 and 64),
  payload     jsonb not null default '{}'::jsonb,
  client_at   timestamptz not null,
  received_at timestamptz not null default now()
);
create index progress_events_user_client_at_idx on public.progress_events (user_id, client_at, id);

create table public.player_state (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  state      jsonb not null,
  version    bigint not null default 1 check (version >= 1),
  updated_at timestamptz not null default now()
);

alter table public.profiles        enable row level security;
alter table public.progress_events enable row level security;
alter table public.player_state    enable row level security;

-- profiles: own row only
create policy profiles_select_own on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- progress_events: insert and read own rows. No update or delete policy: append-only.
create policy events_select_own on public.progress_events for select to authenticated
  using (user_id = (select auth.uid()));
create policy events_insert_own on public.progress_events for insert to authenticated
  with check (user_id = (select auth.uid()));

-- player_state: read own row. Writes happen only through the service role (the sync function).
create policy state_select_own on public.player_state for select to authenticated
  using (user_id = (select auth.uid()));

-- Defence in depth: strip table privileges the policies already withhold.
revoke all on public.progress_events from anon, authenticated;
grant select, insert on public.progress_events to authenticated;
revoke all on public.player_state from anon, authenticated;
grant select on public.player_state to authenticated;
revoke all on public.profiles from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;

-- Create a profile row when an auth user is created (guest upgrades keep the same user id).
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
