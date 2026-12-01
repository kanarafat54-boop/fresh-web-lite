-- Fresh Shorts: creators can edit chapters and mark a Short as 360/180/spatial on their own Shorts.
-- Additive only. The existing owner-only UPDATE policy on public.shorts still decides which rows; this grants
-- three more columns (column-scoped, like audience and allow_download) and adds shape limits.
-- Applied to the Fresh Web Lite project on 2026-11-30.
--
-- Rollback:
--   revoke update (chapters, interaction_mode, immersive_metadata) on public.shorts from authenticated;
--   alter table public.shorts drop constraint if exists shorts_chapters_shape_check, drop constraint if exists shorts_immersive_shape_check;

-- `chapters` was created directly on the live database without a migration; this makes a clean replay match it. No-op where it exists.
alter table public.shorts add column if not exists chapters jsonb not null default '[]'::jsonb;

grant update (chapters, interaction_mode, immersive_metadata) on public.shorts to authenticated;

alter table public.shorts drop constraint if exists shorts_chapters_shape_check;
alter table public.shorts add constraint shorts_chapters_shape_check
  check (jsonb_typeof(chapters) = 'array' and jsonb_array_length(chapters) <= 50);

alter table public.shorts drop constraint if exists shorts_immersive_shape_check;
alter table public.shorts add constraint shorts_immersive_shape_check
  check (jsonb_typeof(immersive_metadata) = 'object'
         and (immersive_metadata ->> 'projection' is null or immersive_metadata ->> 'projection' in ('flat', '360', '180', 'spatial')));
