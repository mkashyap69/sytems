-- Local development seed. Runs after migrations on `supabase db reset`.
-- Creates one demo user with a profile (the trigger creates the profile row).
insert into auth.users (id, email)
values ('00000000-0000-4000-8000-000000000001', 'demo@stackopolis.local')
on conflict do nothing;

update public.profiles
   set display_name = 'Demo Mayor', timezone = 'Europe/Berlin'
 where user_id = '00000000-0000-4000-8000-000000000001';
