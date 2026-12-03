-- 2026-12-04: a comment on a court hold dog (shown on its row on the vets page; cleared when its check is done).
-- Safe to run more than once.
alter table public.court_hold_dogs add column if not exists note text;
