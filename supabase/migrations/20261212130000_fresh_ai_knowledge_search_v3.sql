-- Fresh AI knowledge search v3.
-- Preserve the v2 FTS/coverage rank while explicitly matching the human document
-- title and section heading embedded in first-party docs provenance prefixes.
-- This improves section disambiguation without changing the API contract or grants.
create or replace function public.search_fresh_platform_knowledge(p_query text, p_limit int default 4)
returns table (id uuid, title text, content text, source text, confidence numeric, rank real)
language sql
stable
set search_path = ''
as $$
  with raw as (
    select distinct w
    from regexp_split_to_table(lower(coalesce(p_query, '')), '[^a-z0-9]+') as w
    where length(w) > 1
      and w not in ('fresh','lite','web','tell','show','about','please')
  ), terms as (
    select w, to_tsquery('english', quote_literal(w)) as tq
    from raw
    where to_tsvector('english', w) <> ''::tsvector
  ), q as (
    select (select string_agg(quote_literal(w), ' | ') from terms) as expr,
           (select count(*) from terms)::real as n
  ), tsq as (
    select case when expr is null then null else to_tsquery('english', expr) end as tq, n from q
  ), cand as (
    select k.id, k.title, k.content, k.source, k.confidence::numeric as confidence,
      k.search_tsv, tsq.tq, tsq.n,
      split_part(split_part(k.content, '), section "', 1), ' (', 2) as document_title,
      split_part(split_part(k.content, '), section "', 2), '":', 1) as section_title,
      case when position(' (part ' in k.title) > 0 then ' (part ' || split_part(k.title, ' (part ', 2) else null end as part_suffix
    from public.fresh_ai_knowledge k, tsq
    where tsq.tq is not null
      and k.project_id = 'fresh-web-lite-platform'
      and k.user_id is null
      and k.search_tsv @@ tsq.tq
  ), scored as (
    select c.id, c.title, c.content, c.source, c.confidence,
      ts_rank_cd(c.search_tsv, c.tq, 1 | 4) as base,
      (select count(*) from terms t where c.search_tsv @@ t.tq)::real / greatest(c.n, 1) as cover,
      (select count(*) from terms t where to_tsvector('english', c.title) @@ t.tq)::real / greatest(c.n, 1) as tcover,
      (select count(*) from terms t where to_tsvector('english', coalesce(c.document_title, '')) @@ t.tq)::real / greatest(c.n, 1) as doccover,
      (select count(*) from terms t where to_tsvector('english', coalesce(c.section_title, '')) @@ t.tq)::real / greatest(c.n, 1) as sectioncover,
      (c.document_title is not null and position(lower(c.document_title) in lower(coalesce(p_query, ''))) > 0) as exact_document_title,
      (c.section_title is not null and position(lower(c.section_title) in lower(coalesce(p_query, ''))) > 0) as exact_section_title,
      (c.part_suffix is not null and position(lower(c.part_suffix) in lower(coalesce(p_query, ''))) > 0) as exact_part_suffix
    from cand c
  )
  select s.id, s.title, s.content, s.source, s.confidence,
    (s.base * 2
      + s.cover
      + s.tcover * 0.75
      + s.doccover * 1.25
      + s.sectioncover * 1.25
      + case when s.exact_document_title then 2.0 else 0 end
      + case when s.exact_section_title then 2.0 else 0 end
      + case when s.exact_part_suffix then 3.0 else 0 end
    )::real as rank
  from scored s
  order by s.exact_document_title desc, s.exact_section_title desc, s.exact_part_suffix desc, rank desc, s.title
  limit least(greatest(coalesce(p_limit, 4), 1), 10);
$$;

revoke all on function public.search_fresh_platform_knowledge(text, int) from public, anon, authenticated;
grant execute on function public.search_fresh_platform_knowledge(text, int) to service_role;

notify pgrst, 'reload schema';
