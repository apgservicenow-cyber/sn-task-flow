-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Capture inbox: Claude chats add rows here (through the server-side connector);
-- the TaskFlow app pulls 'new' rows into your task list and marks them 'imported'.
create table if not exists public.taskflow_inbox (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  text       text not null check (char_length(text) between 1 and 500),
  notes      text not null default '',
  due        date,
  priority   int  not null default 4 check (priority between 1 and 4),
  project    text not null default '',
  labels     text[] not null default '{}',
  status     text not null default 'new' check (status in ('new','imported')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists taskflow_inbox_user_status on public.taskflow_inbox (user_id, status);

alter table public.taskflow_inbox enable row level security;

-- The signed-in app can read and mark its own rows. It cannot insert or delete.
grant usage on schema public to authenticated;
grant select, update on public.taskflow_inbox to authenticated;
create policy "read own inbox"   on public.taskflow_inbox for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "update own inbox" on public.taskflow_inbox for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- The server-side connector (service_role) writes captures and reads your task list.
grant select, insert, update on public.taskflow_inbox to service_role;
grant select on public.taskflow_state to service_role;
