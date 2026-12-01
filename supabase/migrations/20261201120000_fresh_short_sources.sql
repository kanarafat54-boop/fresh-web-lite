-- Fresh Shorts: creator sources. A creator lists the references behind a Short, optionally tied to a moment.
-- Additive only: one new table with its own RLS. No existing table, policy or data is changed.
-- Applied to the Fresh Web Lite project on 2026-12-01.
--
-- Rollback: drop table if exists public.fresh_short_sources; drop function if exists public.fresh_short_sources_limit();

create table if not exists public.fresh_short_sources (
  id uuid primary key default gen_random_uuid(),
  short_id uuid not null references public.shorts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  url text not null check (url ~* '^https://[^[:space:]]+$' and char_length(url) <= 2000),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  at_seconds numeric check (at_seconds is null or (at_seconds >= 0 and at_seconds < 86400)),
  created_at timestamptz not null default now()
);
create index if not exists fresh_short_sources_short_idx on public.fresh_short_sources (short_id, created_at);

alter table public.fresh_short_sources enable row level security;
revoke all on public.fresh_short_sources from anon, authenticated;
grant select on public.fresh_short_sources to anon, authenticated;
grant insert, update, delete on public.fresh_short_sources to authenticated;

-- A source is readable wherever its Short is: the subquery runs under the Short's own row-level rules,
-- so Followers-only and Only me Shorts keep their sources hidden too.
create policy fresh_short_sources_read on public.fresh_short_sources
  for select to anon, authenticated
  using (exists (select 1 from public.shorts s where s.id = short_id));

-- Only the Short's author can add, change or remove sources, and only as themselves.
create policy fresh_short_sources_author_insert on public.fresh_short_sources
  for insert to authenticated
  with check (author_id = (select auth.uid()) and exists (select 1 from public.shorts s where s.id = short_id and s.author_id = (select auth.uid())));
create policy fresh_short_sources_author_update on public.fresh_short_sources
  for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()) and exists (select 1 from public.shorts s where s.id = short_id and s.author_id = (select auth.uid())));
create policy fresh_short_sources_author_delete on public.fresh_short_sources
  for delete to authenticated
  using (author_id = (select auth.uid()));

-- At most 20 sources per Short.
create or replace function public.fresh_short_sources_limit() returns trigger
language plpgsql set search_path = public, pg_temp
as $$
begin
  if (select count(*) from public.fresh_short_sources where short_id = new.short_id) >= 20 then
    raise exception 'A Short can list at most 20 sources' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists fresh_short_sources_limit_trg on public.fresh_short_sources;
create trigger fresh_short_sources_limit_trg before insert on public.fresh_short_sources
  for each row execute function public.fresh_short_sources_limit();
