-- Fresh Shorts: saved moments. A viewer saves a point in a Short (with an optional note and collection) to find again.
-- Additive: one new table, private to its owner. Applied to the Fresh Web Lite project on 2026-11-29.
--
-- Rollback: drop table if exists public.fresh_short_moments;

create table if not exists public.fresh_short_moments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  short_id uuid not null references public.shorts(id) on delete cascade,
  time_seconds numeric(8, 2) not null check (time_seconds >= 0 and time_seconds <= 86400),
  note text check (note is null or char_length(note) <= 280),
  collection_id uuid references public.fresh_short_collections(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists fresh_short_moments_user_short_idx on public.fresh_short_moments (user_id, short_id, time_seconds);
create index if not exists fresh_short_moments_collection_idx on public.fresh_short_moments (collection_id) where collection_id is not null;

alter table public.fresh_short_moments enable row level security;
revoke all on public.fresh_short_moments from anon, authenticated;
grant select, insert, update, delete on public.fresh_short_moments to authenticated;

create policy fresh_short_moments_owner_read on public.fresh_short_moments
  for select to authenticated using (user_id = (select auth.uid()));
create policy fresh_short_moments_owner_insert on public.fresh_short_moments
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and (collection_id is null or public.fresh_is_collection_owner(collection_id))
  );
create policy fresh_short_moments_owner_update on public.fresh_short_moments
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (collection_id is null or public.fresh_is_collection_owner(collection_id)));
create policy fresh_short_moments_owner_delete on public.fresh_short_moments
  for delete to authenticated using (user_id = (select auth.uid()));
