-- Event idempotency is per player, not global. A client may use the same event id as another player (fixed names
-- such as the default timezone or onboarding steps), and one player's event must never swallow another's.
-- progress_events: primary key (id) becomes (user_id, id). The (user_id, client_at, id) index stays for pagination.

alter table public.progress_events drop constraint progress_events_pkey;
alter table public.progress_events add constraint progress_events_pkey primary key (user_id, id);
