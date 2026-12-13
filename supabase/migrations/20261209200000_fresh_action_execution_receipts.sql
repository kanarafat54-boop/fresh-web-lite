-- Append-only evidence for exact action approvals and observed handler outcomes.
create table if not exists public.fresh_action_execution_receipts (
  id uuid primary key,
  event_type text not null check (event_type in ('authorized', 'completed')),
  user_id uuid not null,
  request_id uuid not null,
  task_id uuid not null,
  tool_id text not null,
  action_name text not null,
  payload_digest text not null check (payload_digest ~ '^[0-9a-f]{64}$'),
  nonce_hash text not null check (nonce_hash ~ '^[0-9a-f]{64}$'),
  approval_expires_at timestamptz not null,
  event_at timestamptz not null default now(),
  outcome text not null check (outcome in ('authorized', 'completed', 'rejected', 'unavailable', 'failed', 'timed-out', 'reconciliation-required')),
  output_digest text check (output_digest is null or output_digest ~ '^[0-9a-f]{64}$'),
  provider_reference text check (provider_reference is null or length(provider_reference) <= 256),
  summary jsonb not null default '{}'::jsonb check (jsonb_typeof(summary) = 'object' and octet_length(summary::text) <= 8192),
  unique (request_id, task_id, event_type),
  check ((event_type = 'authorized' and outcome = 'authorized' and output_digest is null and provider_reference is null)
      or (event_type = 'completed' and outcome <> 'authorized' and output_digest is not null))
);
alter table public.fresh_action_execution_receipts enable row level security;
revoke all on public.fresh_action_execution_receipts from public, anon, authenticated, service_role;

create or replace function public.prevent_fresh_action_receipt_mutation()
returns trigger language plpgsql set search_path = pg_catalog, public as $receipt$
begin
  raise exception 'Fresh action execution receipts are append-only';
end;
$receipt$;
drop trigger if exists fresh_action_execution_receipts_no_mutation on public.fresh_action_execution_receipts;
create trigger fresh_action_execution_receipts_no_mutation
before update or delete on public.fresh_action_execution_receipts
for each row execute function public.prevent_fresh_action_receipt_mutation();

create or replace function public.append_fresh_action_execution_receipt(
  p_id uuid,
  p_event_type text,
  p_user_id uuid,
  p_request_id uuid,
  p_task_id uuid,
  p_tool_id text,
  p_action_name text,
  p_payload_digest text,
  p_nonce_hash text,
  p_approval_expires_at timestamptz,
  p_outcome text,
  p_output_digest text default null,
  p_provider_reference text default null,
  p_summary jsonb default '{}'::jsonb
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $receipt$
declare inserted_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'service role required';
  end if;
  if p_event_type not in ('authorized', 'completed')
     or p_payload_digest !~ '^[0-9a-f]{64}$'
     or p_nonce_hash !~ '^[0-9a-f]{64}$'
     or jsonb_typeof(coalesce(p_summary, '{}'::jsonb)) <> 'object'
     or octet_length(coalesce(p_summary, '{}'::jsonb)::text) > 8192
     or (p_provider_reference is not null and length(p_provider_reference) > 256) then
    raise exception 'invalid receipt fields';
  end if;
  if p_event_type = 'authorized' then
    if p_outcome <> 'authorized' or p_output_digest is not null or p_provider_reference is not null
       or p_approval_expires_at <= now()
       or not exists (
         select 1 from public.fresh_action_approval_nonces n
         where n.nonce_hash = p_nonce_hash and n.user_id = p_user_id
           and n.tool_id = p_tool_id and n.action_name = p_action_name
           and n.payload_digest = p_payload_digest and n.request_id = p_request_id
           and n.task_id = p_task_id and n.expires_at = p_approval_expires_at
           and n.used_at is not null
       ) then
      raise exception 'authorization receipt requires a matching consumed approval nonce';
    end if;
  else
    if p_outcome not in ('completed', 'rejected', 'unavailable', 'failed', 'timed-out', 'reconciliation-required')
       or p_output_digest !~ '^[0-9a-f]{64}$'
       or not exists (
         select 1 from public.fresh_action_execution_receipts a
         where a.event_type = 'authorized'
           and a.user_id = p_user_id and a.request_id = p_request_id and a.task_id = p_task_id
           and a.tool_id = p_tool_id and a.action_name = p_action_name
           and a.payload_digest = p_payload_digest and a.nonce_hash = p_nonce_hash
       ) then
      raise exception 'completion receipt requires matching authorization evidence';
    end if;
  end if;
  insert into public.fresh_action_execution_receipts (
    id,event_type,user_id,request_id,task_id,tool_id,action_name,payload_digest,
    nonce_hash,approval_expires_at,outcome,output_digest,provider_reference,summary
  ) values (
    p_id,p_event_type,p_user_id,p_request_id,p_task_id,p_tool_id,p_action_name,p_payload_digest,
    p_nonce_hash,p_approval_expires_at,p_outcome,p_output_digest,p_provider_reference,coalesce(p_summary,'{}'::jsonb)
  ) returning id into inserted_id;
  return inserted_id;
end;
$receipt$;
revoke all on function public.append_fresh_action_execution_receipt(uuid,text,uuid,uuid,uuid,text,text,text,text,timestamptz,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.append_fresh_action_execution_receipt(uuid,text,uuid,uuid,uuid,text,text,text,text,timestamptz,text,text,text,jsonb) to service_role;
