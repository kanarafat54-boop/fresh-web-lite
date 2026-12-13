-- Durable, one-time operation intents for side effects. Feature-branch review only.
create table if not exists public.fresh_action_operation_intents (
  id uuid primary key,
  user_id uuid not null,
  request_id uuid not null,
  task_id uuid not null,
  tool_id text not null,
  action_name text not null,
  payload_digest text not null check (payload_digest ~ '^[0-9a-f]{64}$'),
  idempotency_key_hash text not null check (idempotency_key_hash ~ '^[0-9a-f]{64}$'),
  state text not null check (state in ('started', 'reconciliation-required', 'completed', 'failed-confirmed-no-effect')),
  provider_reference text check (provider_reference is null or length(provider_reference) <= 256),
  output_digest text check (output_digest is null or output_digest ~ '^[0-9a-f]{64}$'),
  authoritative_confirmation boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, tool_id, action_name, idempotency_key_hash),
  check (state <> 'failed-confirmed-no-effect' or authoritative_confirmation),
  check (state <> 'completed' or output_digest is not null)
);
alter table public.fresh_action_operation_intents enable row level security;
revoke all on public.fresh_action_operation_intents from public, anon, authenticated, service_role;

create or replace function public.reserve_fresh_action_operation_intent(
  p_id uuid, p_user_id uuid, p_request_id uuid, p_task_id uuid,
  p_tool_id text, p_action_name text, p_payload_digest text, p_idempotency_key_hash text
) returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $intent$
declare inserted_id uuid;
begin
  if auth.role() <> 'service_role' then raise exception 'service role required'; end if;
  if p_payload_digest !~ '^[0-9a-f]{64}$' or p_idempotency_key_hash !~ '^[0-9a-f]{64}$'
     or length(p_tool_id) not between 1 and 160 or length(p_action_name) not between 1 and 160 then
    raise exception 'invalid operation intent fields';
  end if;
  insert into public.fresh_action_operation_intents (
    id,user_id,request_id,task_id,tool_id,action_name,payload_digest,idempotency_key_hash,state
  ) values (
    p_id,p_user_id,p_request_id,p_task_id,p_tool_id,p_action_name,p_payload_digest,p_idempotency_key_hash,'started'
  ) on conflict (user_id,tool_id,action_name,idempotency_key_hash) do nothing
  returning id into inserted_id;
  return inserted_id is not null;
end;
$intent$;

create or replace function public.resolve_fresh_action_operation_intent(
  p_id uuid, p_state text, p_output_digest text default null,
  p_provider_reference text default null, p_authoritative_confirmation boolean default false
) returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $intent$
declare changed_id uuid;
begin
  if auth.role() <> 'service_role' then raise exception 'service role required'; end if;
  if p_state not in ('reconciliation-required','completed','failed-confirmed-no-effect')
     or (p_state = 'completed' and (p_output_digest is null or p_output_digest !~ '^[0-9a-f]{64}$'))
     or (p_state <> 'completed' and p_output_digest is not null)
     or (p_provider_reference is not null and length(p_provider_reference) > 256)
     or (p_state = 'failed-confirmed-no-effect' and p_authoritative_confirmation is not true) then
    raise exception 'invalid operation intent resolution';
  end if;
  update public.fresh_action_operation_intents
     set state = p_state, output_digest = p_output_digest,
         provider_reference = coalesce(p_provider_reference, provider_reference),
         authoritative_confirmation = p_authoritative_confirmation, updated_at = now()
   where id = p_id and state in ('started','reconciliation-required')
  returning id into changed_id;
  return changed_id is not null;
end;
$intent$;

revoke all on function public.reserve_fresh_action_operation_intent(uuid,uuid,uuid,uuid,text,text,text,text) from public,anon,authenticated;
revoke all on function public.resolve_fresh_action_operation_intent(uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.reserve_fresh_action_operation_intent(uuid,uuid,uuid,uuid,text,text,text,text) to service_role;
grant execute on function public.resolve_fresh_action_operation_intent(uuid,text,text,text,boolean) to service_role;
