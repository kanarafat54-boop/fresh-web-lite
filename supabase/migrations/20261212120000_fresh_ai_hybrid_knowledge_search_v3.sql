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
  with raw as (
    select distinct w
    from regexp_split_to_table(lower(coalesce(p_query, '')), '[^[:alnum:]]+') as w
    where length(w) > 1
      and w not in ('fresh','lite','web','tell','show','about','please')
  ),
  english_terms as (
    select w, to_tsquery('english', quote_literal(w)) as tq
    from raw
    where to_tsvector('english', w) <> ''::tsvector
  ),
  simple_terms as (
    select w, to_tsquery('simple', quote_literal(w)) as tq
    from raw
    where w not in (
      'a','an','and','are','as','at','be','been','being','but','by','can','could',
      'did','do','does','for','from','had','has','have','he','her','his','how',
      'i','if','in','into','is','it','its','may','might','more','most','of','on',
      'or','our','she','should','so','than','that','the','their','them','then',
      'there','these','they','this','those','to','was','we','were','what','when',
      'where','which','who','why','will','with','would','you','your',
      'na','ya','kwa','wa','la','za','ni','mu','ku','nga','era','nti'
    )
  ),
  english_q as (
    select
      (select to_tsquery('english', string_agg(quote_literal(w), ' | ')) from english_terms) as tq,
      (select count(*)::real from english_terms) as n
  ),
  simple_q as (
    select
      (select to_tsquery('simple', string_agg(quote_literal(w), ' | ')) from simple_terms) as tq,
      (select count(*)::real from simple_terms) as n
  ),
  english_scored as (
    select k.id, k.title,
      (ts_rank_cd(k.search_tsv, q.tq, 1 | 4) * 2
        + (select count(*)::real from english_terms t where k.search_tsv @@ t.tq) / greatest(q.n, 1)
        + (select count(*)::real from english_terms t where to_tsvector('english', k.title) @@ t.tq) / greatest(q.n, 1) * 0.75
        + case when position(lower(k.title) in lower(coalesce(p_query, ''))) > 0 then 0.5 else 0 end
      ) as relevance
    from public.fresh_ai_knowledge k
    cross join english_q q
    where q.tq is not null
      and k.project_id = 'fresh-web-lite-platform'
      and k.user_id is null
      and k.search_tsv @@ q.tq
  ),
  english_ranked as (
    select id, row_number() over (order by relevance desc, title, id) as rank_pos
    from english_scored
    order by relevance desc, title, id
    limit 100
  ),
  simple_scored as (
    select k.id, k.title,
      (ts_rank_cd(k.search_simple, q.tq, 1 | 4) * 2
        + (select count(*)::real from simple_terms t where k.search_simple @@ t.tq) / greatest(q.n, 1)
        + (select count(*)::real from simple_terms t where to_tsvector('simple', k.title) @@ t.tq) / greatest(q.n, 1) * 0.75
        + case when position(lower(k.title) in lower(coalesce(p_query, ''))) > 0 then 0.5 else 0 end
      ) as relevance
    from public.fresh_ai_knowledge k
    cross join simple_q q
    where q.tq is not null
      and k.project_id = 'fresh-web-lite-platform'
      and k.user_id is null
      and k.search_simple @@ q.tq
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
