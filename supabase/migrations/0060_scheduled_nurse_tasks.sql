-- 2026-12-30: a nurse task can be given a date; the Nurses page shows it from the day before. Safe to run more than once.
alter table public.noga_requests add column if not exists due_date date;
