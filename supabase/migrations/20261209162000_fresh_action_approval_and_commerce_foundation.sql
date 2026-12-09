-- Reviewed, additive foundation only. Not applied to any production database.
create table if not exists public.fresh_action_approvals (
 nonce_hash text primary key check(nonce_hash ~ '^[a-f0-9]{64}$'),
 user_id uuid not null references auth.users(id) on delete cascade,
 tool_id text not null, action_name text not null,
 payload_digest text not null check(payload_digest ~ '^[a-f0-9]{64}$'),
 request_id uuid not null, task_id uuid not null,
 expires_at timestamptz not null, consumed_at timestamptz,
 created_at timestamptz not null default now(),
 check(expires_at>created_at), check(consumed_at is null or consumed_at>=created_at)
);
create index if not exists fresh_action_approvals_expiry_idx on public.fresh_action_approvals(expires_at) where consumed_at is null;
alter table public.fresh_action_approvals enable row level security;
revoke all on public.fresh_action_approvals from anon,authenticated;
grant all on public.fresh_action_approvals to service_role;
create or replace function public.fresh_consume_action_approval(
 p_nonce_hash text,p_user_id uuid,p_tool_id text,p_action_name text,p_payload_digest text,p_request_id uuid,p_task_id uuid,p_expires_at timestamptz
) returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare v_count integer;
begin
 update public.fresh_action_approvals set consumed_at=now()
 where nonce_hash=p_nonce_hash and user_id=p_user_id and tool_id=p_tool_id and action_name=p_action_name
 and payload_digest=p_payload_digest and request_id=p_request_id and task_id=p_task_id
 and expires_at=p_expires_at and expires_at>now() and consumed_at is null;
 get diagnostics v_count=row_count; return v_count=1;
end; $$;
revoke all on function public.fresh_consume_action_approval(text,uuid,text,text,text,uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.fresh_consume_action_approval(text,uuid,text,text,text,uuid,uuid,timestamptz) to service_role;

create table if not exists public.fresh_commerce_plans (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users(id) on delete cascade,
 plan_key text not null,product_kind text not null check(product_kind in ('subscription','api_usage','bandwidth','connectivity','storage')),
 name text not null,currency text not null check(currency ~ '^[A-Z]{3}$'),price_minor bigint not null check(price_minor>=0),
 interval_unit text check(interval_unit in ('day','week','month','year')),included_requests bigint not null default 0 check(included_requests>=0),
 included_bytes bigint not null default 0 check(included_bytes>=0),price_minor_per_1000_requests bigint check(price_minor_per_1000_requests>=0),
 validity_days integer check(validity_days>0),status text not null default 'draft' check(status in ('draft','active','archived')),
 idempotency_key text not null,metadata jsonb not null default '{}'::jsonb,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(owner_id,plan_key),unique(owner_id,idempotency_key)
);
create table if not exists public.fresh_commerce_subscriptions (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users(id) on delete cascade,
 plan_id uuid not null references public.fresh_commerce_plans(id),status text not null default 'pending_payment' check(status in ('pending_payment','active','past_due','cancelled','expired')),
 payment_status text not null default 'unpaid' check(payment_status in ('unpaid','paid','settled','failed','refunded')),
 idempotency_key text not null,current_period_start timestamptz,current_period_end timestamptz,provider_reference text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(owner_id,idempotency_key)
);
create table if not exists public.fresh_commerce_payout_verifications (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 identity_verified boolean not null default false,sanctions_cleared boolean not null default false,
 disputes_open boolean not null default true,verification_source text,verified_at timestamptz,updated_at timestamptz not null default now()
);
create table if not exists public.fresh_commerce_events (
 event_id text primary key,owner_id uuid not null references auth.users(id) on delete cascade,
 stream text not null check(stream in ('subscription','commission','premium_tool','advertising','creator','marketplace','business_service','ai_usage','bandwidth_connectivity','bandwidth_cloud_api_storage')),
 source_id text not null,quantity bigint check(quantity>=0),unit text,amount_minor bigint check(amount_minor>=0),
 currency text check(currency ~ '^[A-Z]{3}$'),status text not null check(status in ('quoted','measured','invoiced','paid','settled','refund_pending','refunded','held')),
 external_reference text,occurred_at timestamptz not null,metadata jsonb not null default '{}'::jsonb,created_at timestamptz not null default now()
);
create index if not exists fresh_commerce_events_owner_status_idx on public.fresh_commerce_events(owner_id,status,currency,occurred_at desc);
create table if not exists public.fresh_commerce_reconciliation (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users(id) on delete cascade,
 event_id text references public.fresh_commerce_events(event_id),provider_reference text,local_reference text,
 status text not null check(status in ('matched','missing_local','missing_provider','amount_mismatch','currency_mismatch','status_mismatch','review_required')),
 local_amount_minor bigint,provider_amount_minor bigint,currency text check(currency ~ '^[A-Z]{3}$'),details jsonb not null default '{}'::jsonb,reconciled_at timestamptz not null default now()
);
create table if not exists public.fresh_commerce_refunds (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users(id) on delete cascade,
 event_id text not null references public.fresh_commerce_events(event_id),requested_amount_minor bigint not null check(requested_amount_minor>0),
 status text not null check(status in ('eligible','requested','approved','processing','refunded','rejected')),idempotency_key text not null,
 provider_reference text,reason text,created_at timestamptz not null default now(),unique(owner_id,idempotency_key)
);
create table if not exists public.fresh_commerce_payouts (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users(id) on delete cascade,
 amount_minor bigint not null check(amount_minor>0),currency text not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in ('held','eligible','requested','processing','paid','settled','failed')),idempotency_key text not null,
 eligibility jsonb not null default '{}'::jsonb,provider_reference text,created_at timestamptz not null default now(),unique(owner_id,idempotency_key)
);
create table if not exists public.fresh_bandwidth_node_consents (
 node_id text primary key,owner_id uuid not null references auth.users(id) on delete cascade,provider_id text not null,
 region_code text not null check(region_code ~ '^[A-Z]{2}$'),monthly_cap_bytes bigint not null check(monthly_cap_bytes>0),
 consent_version text not null,consent_granted_at timestamptz not null,isp_sharing_permitted_at timestamptz not null,
 device_permission_granted_at timestamptz not null,status text not null check(status in ('active','revoked','suspended')),
 revoked_at timestamptz,created_at timestamptz not null default now()
);
create table if not exists public.fresh_bandwidth_usage_events (
 event_id text primary key,owner_id uuid not null references auth.users(id) on delete cascade,
 node_id text not null references public.fresh_bandwidth_node_consents(node_id),provider_id text not null,
 region_code text not null check(region_code ~ '^[A-Z]{2}$'),bytes bigint not null check(bytes>0),
 service_class text not null check(service_class in ('managed-cdn','approved-api-egress','managed-edge-cache')),
 occurred_at timestamptz not null default now(),status text not null default 'measured' check(status in ('measured','quoted','paid','settled','rejected'))
);
create or replace function public.fresh_record_bandwidth_usage(
 p_event_id text,p_owner_id uuid,p_node_id text,p_provider_id text,p_region_code text,p_bytes bigint,p_service_class text,p_occurred_at timestamptz
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $fresh_bandwidth$
declare v_node public.fresh_bandwidth_node_consents%rowtype; v_used bigint; v_existing public.fresh_bandwidth_usage_events%rowtype; v_start timestamptz; v_end timestamptz;
begin
 if p_bytes<=0 then raise exception 'bytes must be positive'; end if;
 if p_service_class not in ('managed-cdn','approved-api-egress','managed-edge-cache') then raise exception 'service class is not allowlisted'; end if;
 select * into v_node from public.fresh_bandwidth_node_consents where node_id=p_node_id for update;
 if not found or v_node.owner_id<>p_owner_id or v_node.provider_id<>p_provider_id or v_node.region_code<>p_region_code or v_node.status<>'active' or v_node.revoked_at is not null then raise exception 'active matching node consent is required'; end if;
 select * into v_existing from public.fresh_bandwidth_usage_events where event_id=p_event_id;
 if found then
  if v_existing.owner_id<>p_owner_id or v_existing.node_id<>p_node_id or v_existing.bytes<>p_bytes or v_existing.service_class<>p_service_class then raise exception 'usage event idempotency conflict'; end if;
  return to_jsonb(v_existing);
 end if;
 v_start:=date_trunc('month',p_occurred_at); v_end:=v_start+interval '1 month';
 select coalesce(sum(bytes),0) into v_used from public.fresh_bandwidth_usage_events where node_id=p_node_id and occurred_at>=v_start and occurred_at<v_end and status in ('measured','quoted','paid','settled');
 if v_used+p_bytes>v_node.monthly_cap_bytes then raise exception 'monthly consented bandwidth cap exceeded'; end if;
 insert into public.fresh_bandwidth_usage_events(event_id,owner_id,node_id,provider_id,region_code,bytes,service_class,occurred_at,status)
 values(p_event_id,p_owner_id,p_node_id,p_provider_id,p_region_code,p_bytes,p_service_class,p_occurred_at,'measured') returning * into v_existing;
 return to_jsonb(v_existing);
end; $fresh_bandwidth$;
revoke all on function public.fresh_record_bandwidth_usage(text,uuid,text,text,text,bigint,text,timestamptz) from public,anon,authenticated;
grant execute on function public.fresh_record_bandwidth_usage(text,uuid,text,text,text,bigint,text,timestamptz) to service_role;

do $commerce_rls$ declare t text; begin
 foreach t in array array['fresh_commerce_plans','fresh_commerce_subscriptions','fresh_commerce_payout_verifications','fresh_commerce_events','fresh_commerce_reconciliation','fresh_commerce_refunds','fresh_commerce_payouts','fresh_bandwidth_node_consents','fresh_bandwidth_usage_events'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon,authenticated',t);
  execute format('grant all on public.%I to service_role',t);
  execute format('create policy %I on public.%I for select to authenticated using (owner_id=auth.uid())',t||'_owner_select',t);
  execute format('grant select on public.%I to authenticated',t);
 end loop;
end $commerce_rls$;
