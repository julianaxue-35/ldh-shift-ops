-- 2026-12-08: "My requests" lets the sender delete or correct a vet request that nobody has picked up.
-- Run this whole file as ONE script. Safe to run more than once.

-- Deleting is allowed only while the case is still waiting (not picked up, not done).
drop policy if exists "authenticated_delete_waiting_tasks" on public.tasks;
create policy "authenticated_delete_waiting_tasks" on public.tasks
  for delete using (auth.role() = 'authenticated'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'sync_writer'
    and claimed_at is null and vet_done_at is null and done is not true);

-- The flag log (history and surveillance) follows: a deleted mistake is not counted, a corrected one reads correctly.
-- Only the line for THIS flag is touched; earlier finished flags of the same case stay.
create or replace function public.unlog_flag() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.claimed_at is not null or old.done then return null; end if;
  if tg_op = 'DELETE' then
    delete from public.flag_history where task_id = old.id and flagged_at = old.created_at;
  else
    update public.flag_history set title = new.title, location = new.location, reason = nullif(btrim(coalesce(new.problem, '')), '')
      where task_id = new.id and flagged_at = new.created_at;
  end if;
  return null;
end $$;
revoke execute on function public.unlog_flag() from public, anon, authenticated;

drop trigger if exists tasks_unlog_flag_del on public.tasks;
create trigger tasks_unlog_flag_del after delete on public.tasks
  for each row execute function public.unlog_flag();
drop trigger if exists tasks_unlog_flag_upd on public.tasks;
create trigger tasks_unlog_flag_upd after update of title, location, problem on public.tasks
  for each row when (new.created_at is not distinct from old.created_at)
  execute function public.unlog_flag();
