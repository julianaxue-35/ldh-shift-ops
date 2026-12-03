-- 2026-12-03: court hold calendar (vets page). One row per dog on court hold, kept by shelter tag (e.g. CZU587).
-- next_due = when the next check is due; next_pe = when the yearly full PE under sedation falls (a check on or after it is a PE);
-- force_pe = a full PE under sedation is wanted now (the initial one). The dogs themselves are added from the SQL editor / the
-- vets page, never in the public code. Run this whole file as ONE script. Safe to run more than once.
create table if not exists public.court_hold_dogs (
  tag        text primary key,
  came_in    date not null,
  next_due   date not null,
  next_pe    date,
  force_pe   boolean not null default false,
  last_done  date,
  claimed_by text,
  claimed_at timestamptz,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.court_hold_dogs enable row level security;
drop policy if exists "staff_select_court_hold" on public.court_hold_dogs;
drop policy if exists "staff_insert_court_hold" on public.court_hold_dogs;
drop policy if exists "staff_update_court_hold" on public.court_hold_dogs;
create policy "staff_select_court_hold" on public.court_hold_dogs for select
  using (auth.role() = 'authenticated' and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'sync_writer');
create policy "staff_insert_court_hold" on public.court_hold_dogs for insert
  with check (auth.role() = 'authenticated' and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'sync_writer');
create policy "staff_update_court_hold" on public.court_hold_dogs for update
  using (auth.role() = 'authenticated' and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'sync_writer')
  with check (auth.role() = 'authenticated' and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'sync_writer');
revoke all on public.court_hold_dogs from anon, authenticated;
grant select, insert, update on public.court_hold_dogs to authenticated;
