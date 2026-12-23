-- 2026-12-22: Pick up makes a second row for the animal (the Sick & Injured list entry, type check_recheck). Pressing Done on
-- the request left that entry open, so it stayed in today's total (78 of 81). Done on a request now finishes it too.
-- Lives in the DB so it covers every way of pressing Done. Run this whole file as ONE script. Safe to run more than once.

-- Same rule as coreAnimalId() in lib/ldh-logic.js: the shelter number or tag identifies the animal.
create or replace function public.core_animal_id(t text) returns text language sql immutable as $$
  select upper(coalesce(substring(t from '\m\d{6,7}\M'), substring(t from '\m[A-Za-z]{3}\d{3}\M'), regexp_replace(coalesce(t, ''), '\s+', '', 'g')))
$$;

create or replace function public.tasks_close_list_entry() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- "Done" = done, or vet_done_at for a medication case that is still waiting on the nurse's label.
  if new.type <> 'check_recheck' and (new.done or new.vet_done_at is not null) and not (old.done or old.vet_done_at is not null) then
    update public.tasks set done = true, completed_at = coalesce(new.completed_at, new.vet_done_at, now()), completed_by_role = new.completed_by_role
     where type = 'check_recheck' and not done and shift = new.shift
       and created_at >= new.created_at                      -- only an entry made after the request was sent
       and public.core_animal_id(title) = public.core_animal_id(new.title);
  end if;
  return null;
end $$;
revoke execute on function public.tasks_close_list_entry() from public, anon, authenticated;
drop trigger if exists tasks_close_list_entry on public.tasks;
create trigger tasks_close_list_entry after update on public.tasks for each row execute function public.tasks_close_list_entry();

-- One-off: entries already left open this way in the last 3 days.
update public.tasks l set done = true, completed_at = coalesce(r.completed_at, r.vet_done_at), completed_by_role = r.completed_by_role
  from public.tasks r
 where l.type = 'check_recheck' and not l.done and l.created_at >= now() - interval '3 days'
   and r.type <> 'check_recheck' and r.shift = l.shift and coalesce(r.completed_at, r.vet_done_at) is not null
   and l.created_at >= r.created_at and coalesce(r.completed_at, r.vet_done_at) >= l.created_at
   and public.core_animal_id(l.title) = public.core_animal_id(r.title);
