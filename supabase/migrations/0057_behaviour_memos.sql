-- 2026-12-04: the Behaviour team's own memo board (behaviour.html). Same idea as the vets / nurses board, but a SEPARATE board:
-- these tables are never read or written by the Vets or Nurses pages, and they never see the Behaviour memos.
-- behaviour_meeting holds the one shared "next meeting" date (id = 1). Run this whole file as ONE script. Safe to run more than once.
create table if not exists public.behaviour_memos (
  id uuid primary key default gen_random_uuid(),
  author text not null,
  text text not null,
  created_at timestamptz not null default now(),
  done boolean not null default false,
  done_at timestamptz
);
create table if not exists public.behaviour_meeting (
  id int primary key default 1 check (id = 1),
  next_date date,
  updated_at timestamptz not null default now()
);
insert into public.behaviour_meeting (id) values (1) on conflict (id) do nothing;

alter table public.behaviour_memos enable row level security;
alter table public.behaviour_meeting enable row level security;
do $$
declare t text; p text;
begin
  foreach t in array array['behaviour_memos', 'behaviour_meeting'] loop
    foreach p in array array['select', 'insert', 'update', 'delete'] loop
      execute format('drop policy if exists %I on public.%I', 'staff_' || p || '_' || t, t);
    end loop;
    execute format($f$create policy %I on public.%I for select using (auth.role() = 'authenticated' and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'sync_writer')$f$, 'staff_select_' || t, t);
    execute format($f$create policy %I on public.%I for insert with check (auth.role() = 'authenticated' and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'sync_writer')$f$, 'staff_insert_' || t, t);
    execute format($f$create policy %I on public.%I for update using (auth.role() = 'authenticated' and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'sync_writer') with check (auth.role() = 'authenticated' and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'sync_writer')$f$, 'staff_update_' || t, t);
  end loop;
  execute format($f$create policy %I on public.behaviour_memos for delete using (auth.role() = 'authenticated' and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'sync_writer')$f$, 'staff_delete_behaviour_memos');
end $$;
revoke all on public.behaviour_memos, public.behaviour_meeting from anon, authenticated;
grant select, insert, update, delete on public.behaviour_memos to authenticated;
grant select, insert, update on public.behaviour_meeting to authenticated;
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'behaviour_memos') then
      alter publication supabase_realtime add table public.behaviour_memos;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'behaviour_meeting') then
      alter publication supabase_realtime add table public.behaviour_meeting;
    end if;
  end if;
end $$;
