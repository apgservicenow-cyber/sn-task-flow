-- Run once in Supabase: SQL Editor > New query > paste > Run.
create table if not exists public.taskflow_state (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Table privileges (RLS policies below then limit each user to their own row).
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.taskflow_state to authenticated;

alter table public.taskflow_state enable row level security;

create policy "read own state"   on public.taskflow_state for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "insert own state" on public.taskflow_state for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "update own state" on public.taskflow_state for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own state" on public.taskflow_state for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Jira sync (taskflow/jira-sync/sync.mjs) writes server-side with the secret/service_role key.
grant select, insert, update on public.taskflow_state to service_role;
