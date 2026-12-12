-- Additive hybrid retrieval for Fresh AI platform knowledge.
-- Combines English stemming with Unicode-aware simple tokenization using reciprocal-rank fusion.
-- The existing FTS function remains available for baseline comparison and rollback.
alter table public.fresh_ai_knowledge
  add column if not exists search_simple tsvector
  generated always as (
    setweight(to_tsvector('simple'::regconfig, coalesce(title, '')), 'A'::"char") ||
    setweight(to_tsvector('simple'::regconfig, coalesce(content, '')), 'B'::"char")
  ) stored;

create index if not exists fresh_ai_knowledge_search_simple_idx
  on public.fresh_ai_knowledge using gin (search_simple);

create or replace function public.search_fresh_platform_knowledge_hybrid(p_query text, p_limit int default 4)
returns table (id uuid, title text, content text, source text, confidence numeric, rank real)
language sql
stable
set search_path = ''
as $$
  with q as (
    select
      websearch_to_tsquery('english', coalesce(p_query, '')) as english_query,
      websearch_to_tsquery('simple', coalesce(p_query, '')) as simple_query
  ),
  english_scored as (
    select k.id, k.title,
      ts_rank_cd(k.search_tsv, q.english_query, 1 | 4) as relevance
    from public.fresh_ai_knowledge k
    cross join q
    where numnode(q.english_query) > 0
      and k.project_id = 'fresh-web-lite-platform'
      and k.user_id is null
      and k.search_tsv @@ q.english_query
  ),
  english_ranked as (
    select id, row_number() over (order by relevance desc, title, id) as rank_pos
    from english_scored
    order by relevance desc, title, id
    limit 100
  ),
  simple_scored as (
    select k.id, k.title,
      ts_rank_cd(k.search_simple, q.simple_query, 1 | 4) as relevance
    from public.fresh_ai_knowledge k
    cross join q
    where numnode(q.simple_query) > 0
      and k.project_id = 'fresh-web-lite-platform'
      and k.user_id is null
      and k.search_simple @@ q.simple_query
  ),
  simple_ranked as (
    select id, row_number() over (order by relevance desc, title, id) as rank_pos
    from simple_scored
    order by relevance desc, title, id
    limit 100
  ),
  fused as (
    select id, sum(1.0 / (60.0 + rank_pos))::double precision as score
    from (
      select id, rank_pos from english_ranked
      union all
      select id, rank_pos from simple_ranked
    ) candidates
    group by id
  )
  select k.id, k.title, k.content, k.source, k.confidence::numeric,
    (f.score + case
      when position(lower(k.title) in lower(coalesce(p_query, ''))) > 0 then 0.0005
      else 0
    end)::real as rank
  from fused f
  join public.fresh_ai_knowledge k on k.id = f.id
  order by rank desc, k.title, k.id
  limit least(greatest(coalesce(p_limit, 4), 1), 10);
$$;

revoke all on function public.search_fresh_platform_knowledge_hybrid(text, int) from public, anon, authenticated;
grant execute on function public.search_fresh_platform_knowledge_hybrid(text, int) to service_role;

notify pgrst, 'reload schema';
