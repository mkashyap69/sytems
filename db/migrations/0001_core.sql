-- Core tables for plain PostgreSQL 16 (Cloud SQL). Only the API server connects to the database, so there is no
-- row-level security and there are no per-role grants: access control lives in the handlers, which use the user id
-- from the verified Firebase ID token only.
--
-- User ids are Firebase uids (text, about 28 characters), not uuids. `users` is the anchor for every per-player row:
-- deleting a user cascades to all of the player's data. The server inserts the row the first time it sees a uid.

create table users (
  id         text primary key check (char_length(id) between 1 and 128),
  created_at timestamptz not null default now()
);

create table profiles (
  user_id      text primary key references users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  timezone     text not null default 'UTC',
  created_at   timestamptz not null default now()
);

-- Create a profile row whenever a user row is created (guest upgrades keep the same uid).
create function handle_new_user() returns trigger
language plpgsql as $$
begin
  insert into profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_user_created after insert on users
  for each row execute function handle_new_user();

-- Events are append-only; player_state is a server-derived cache. Idempotency is per player: a client may reuse an
-- event id another player used (fixed names such as onboarding steps) and one player's event never swallows another's.
create table progress_events (
  -- the client idempotency id: a retry with the same (user_id, id) is a no-op
  id          uuid not null,
  user_id     text not null references users (id) on delete cascade,
  type        text not null check (char_length(type) between 1 and 64),
  payload     jsonb not null default '{}'::jsonb,
  client_at   timestamptz not null,
  received_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index progress_events_user_client_at_idx on progress_events (user_id, client_at, id);

create table player_state (
  user_id    text primary key references users (id) on delete cascade,
  state      jsonb not null,
  version    bigint not null default 1 check (version >= 1),
  updated_at timestamptz not null default now()
);
