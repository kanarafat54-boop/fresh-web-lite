-- Fresh action approvals and commerce persistence.
-- Prepared on the feature branch only. Not applied to any database.
create table if not exists public.fresh_action_approval_nonces (
 nonce_hash text primary key check (nonce_hash ~ '^[0-9a-f]{64}$'),
 user_id uuid not null references auth.users(id) on delete cascade,
 expires_at timestamptz not null, used_at timestamptz, created_at timestamptz not null default now()
);
alter table public.fresh_action_approval_nonces enable row level security;
revoke all on public.fresh_action_approval_nonces from anon, authenticated, public;
grant all on public.fresh_action_approval_nonces to service_role;
create or replace function public.consume_fresh_action_approval_nonce(p_nonce_hash text,p_user_id uuid,p_expires_at timestamptz)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare n integer;
begin
 update public.fresh_action_approval_nonces set used_at=now()
 where nonce_hash=p_nonce_hash and user_id=p_user_id and expires_at=p_expires_at and expires_at>now() and used_at is null;
 get diagnostics n=row_count; return n=1;
end; $$;
revoke all on function public.consume_fresh_action_approval_nonce(text,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.consume_fresh_action_approval_nonce(text,uuid,timestamptz) to service_role;

create table if not exists public.fresh_commerce_plans (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete restrict,
 plan_kind text not null check(plan_kind in ('subscription','api_usage','bandwidth')),
 name text not null, currency char(3) not null, price_minor bigint not null check(price_minor>=0),
 interval_unit text check(interval_unit in ('day','week','month','year')),
 included_requests bigint not null default 0 check(included_requests>=0), included_bytes bigint not null default 0 check(included_bytes>=0),
 active boolean not null default false, metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.fresh_commerce_subscriptions (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete restrict,
 plan_id uuid not null references public.fresh_commerce_plans(id), status text not null check(status in ('pending_payment','active','past_due','cancelled','expired')),
 period_start timestamptz, period_end timestamptz, provider_subscription_id text, idempotency_key text not null unique,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.fresh_commission_entries (
 id uuid primary key default gen_random_uuid(), seller_id uuid not null references auth.users(id), buyer_id uuid references auth.users(id),
 source_order_id text not null, gross_minor bigint not null check(gross_minor>=0), commission_bps integer not null check(commission_bps between 0 and 10000),
 commission_minor bigint not null check(commission_minor>=0), currency char(3) not null,
 status text not null check(status in ('pending_payment','earned','reversed','paid','settled')), idempotency_key text not null unique, created_at timestamptz not null default now(), unique(seller_id,source_order_id)
);
create table if not exists public.fresh_creator_earnings (
 id uuid primary key default gen_random_uuid(), creator_id uuid not null references auth.users(id), source_event_id text not null,
 gross_minor bigint not null check(gross_minor>=0), platform_fee_minor bigint not null check(platform_fee_minor>=0), net_minor bigint not null check(net_minor>=0),
 currency char(3) not null, status text not null check(status in ('pending_verification','earned','reversed','paid','settled')), idempotency_key text not null unique, created_at timestamptz not null default now(), unique(creator_id,source_event_id)
);
create table if not exists public.fresh_partner_connections (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete restrict,
 provider text not null, service_kind text not null check(service_kind in ('connectivity','bandwidth','api','storage')),
 status text not null check(status in ('draft','pending_verification','active','suspended','disabled')),
 credential_reference text, region_code text, metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(owner_id,provider,service_kind)
);
create table if not exists public.fresh_commerce_usage_events (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id),
 service_kind text not null check(service_kind in ('api','bandwidth','storage','connectivity')), source_provider text not null,
 source_event_id text not null, quantity bigint not null check(quantity>=0), unit text not null, currency char(3), amount_minor bigint check(amount_minor>=0),
 status text not null check(status in ('measured','rated','invoiced','paid','settled','disputed','reversed')),
 occurred_at timestamptz not null, idempotency_key text not null unique, metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), unique(source_provider,source_event_id)
);
create table if not exists public.fresh_bandwidth_nodes (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete restrict,
 node_id text not null unique, provider_id text not null, region_code char(2) not null,
 monthly_cap_bytes bigint not null check(monthly_cap_bytes>0), consent_version text not null,
 consent_granted_at timestamptz not null, isp_sharing_permitted_at timestamptz not null,
 device_permission_granted_at timestamptz not null, status text not null check(status in ('active','disabled','suspended')),
 revoked_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.fresh_bandwidth_contributor_earnings (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete restrict,
 node_id text not null references public.fresh_bandwidth_nodes(node_id), usage_event_id uuid not null references public.fresh_commerce_usage_events(id),
 gross_minor bigint not null check(gross_minor>=0), contributor_bps integer not null check(contributor_bps between 0 and 10000),
 contributor_minor bigint not null check(contributor_minor>=0), currency char(3) not null,
 status text not null check(status in ('paid','settled','reversed')), idempotency_key text not null unique,
 created_at timestamptz not null default now(), unique(usage_event_id)
);
create index if not exists fresh_bandwidth_nodes_owner_status_idx on public.fresh_bandwidth_nodes(owner_id,status);
create index if not exists fresh_bandwidth_earnings_owner_status_idx on public.fresh_bandwidth_contributor_earnings(owner_id,status);
create table if not exists public.fresh_commerce_payments (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete restrict,
 provider text not null, provider_payment_id text not null, amount_minor bigint not null check(amount_minor>=0), currency char(3) not null,
 status text not null check(status in ('pending','paid','settled','partially_refunded','refunded','disputed')),
 refunded_minor bigint not null default 0 check(refunded_minor>=0), paid_at timestamptz, settled_at timestamptz,
 idempotency_key text not null unique, metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(),
 unique(provider,provider_payment_id)
);
create index if not exists fresh_payments_owner_status_idx on public.fresh_commerce_payments(owner_id,status);
create table if not exists public.fresh_payment_reconciliation (
 id uuid primary key default gen_random_uuid(), provider text not null, provider_event_id text not null, local_reference text,
 amount_minor bigint not null check(amount_minor>=0), currency char(3) not null, provider_status text not null, local_status text not null,
 result text not null check(result in ('matched','amount_mismatch','currency_mismatch','missing_local','missing_provider','status_mismatch','pending_review')),
 idempotency_key text not null unique, details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), unique(provider,provider_event_id)
);
create table if not exists public.fresh_refund_requests (
 id uuid primary key default gen_random_uuid(), requester_id uuid not null references auth.users(id), payment_reference text not null,
 amount_minor bigint not null check(amount_minor>0), currency char(3) not null, reason text not null,
 status text not null check(status in ('requested','eligible','submitted_to_provider','refunded','rejected','failed')),
 provider_refund_id text, metadata jsonb not null default '{}'::jsonb, idempotency_key text not null unique, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.fresh_payout_requests (
 id uuid primary key default gen_random_uuid(), payee_id uuid not null references auth.users(id), amount_minor bigint not null check(amount_minor>0),
 currency char(3) not null, status text not null check(status in ('requested','eligible','held','submitted','paid','rejected','failed')),
 provider_payout_id text, eligibility_snapshot jsonb not null default '{}'::jsonb, idempotency_key text not null unique, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create or replace function public.request_fresh_refund(
 p_user_id uuid,p_payment_reference text,p_amount_minor bigint,p_currency text,p_reason text,p_idempotency_key text,p_window_days integer
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare payment_row public.fresh_commerce_payments%rowtype; pending_minor bigint; remaining_minor bigint; within_window boolean; eligible boolean; new_status text; refund_id uuid;
begin
 if p_amount_minor <= 0 or p_window_days < 1 then raise exception 'Invalid refund amount or policy window'; end if;
 select * into payment_row from public.fresh_commerce_payments where owner_id=p_user_id and provider_payment_id=p_payment_reference for update;
 if not found then raise exception 'Verified payment not found for this account'; end if;
 if payment_row.currency <> p_currency then raise exception 'Refund currency differs from original payment'; end if;
 select coalesce(sum(amount_minor),0) into pending_minor from public.fresh_refund_requests
  where requester_id=p_user_id and payment_reference=p_payment_reference and status in ('requested','eligible','submitted_to_provider');
 remaining_minor := payment_row.amount_minor - payment_row.refunded_minor - pending_minor;
 if p_amount_minor > remaining_minor then raise exception 'Requested refund exceeds the remaining refundable amount'; end if;
 within_window := payment_row.paid_at is not null and now() <= payment_row.paid_at + make_interval(days => p_window_days);
 eligible := payment_row.status in ('paid','settled','partially_refunded') and within_window;
 new_status := case when eligible then 'eligible' else 'requested' end;
 insert into public.fresh_refund_requests(requester_id,payment_reference,amount_minor,currency,reason,status,metadata,idempotency_key)
 values(p_user_id,p_payment_reference,p_amount_minor,p_currency,left(p_reason,1000),new_status,
 jsonb_build_object('withinPolicyWindow',within_window,'paymentStatus',payment_row.status,'maximumRefundMinor',remaining_minor),p_idempotency_key)
 returning id into refund_id;
 return jsonb_build_object('id',refund_id,'status',new_status,'eligible',eligible,'maximumRefundMinor',remaining_minor);
end; $$;
revoke all on function public.request_fresh_refund(uuid,text,bigint,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.request_fresh_refund(uuid,text,bigint,text,text,text,integer) to service_role;

create or replace function public.settle_fresh_refund(p_refund_request_id uuid,p_provider_refund_id text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare refund_row public.fresh_refund_requests%rowtype; payment_row public.fresh_commerce_payments%rowtype; new_refunded bigint; new_status text;
begin
 select * into refund_row from public.fresh_refund_requests where id=p_refund_request_id for update;
 if not found or refund_row.status not in ('eligible','submitted_to_provider') then raise exception 'Refund request is not eligible for settlement'; end if;
 select * into payment_row from public.fresh_commerce_payments where owner_id=refund_row.requester_id and provider_payment_id=refund_row.payment_reference for update;
 if not found then raise exception 'Original payment was not found'; end if;
 new_refunded := payment_row.refunded_minor + refund_row.amount_minor;
 if new_refunded > payment_row.amount_minor then raise exception 'Refund exceeds original payment'; end if;
 new_status := case when new_refunded=payment_row.amount_minor then 'refunded' else 'partially_refunded' end;
 update public.fresh_commerce_payments set refunded_minor=new_refunded,status=new_status where id=payment_row.id;
 update public.fresh_refund_requests set status='refunded',provider_refund_id=p_provider_refund_id,updated_at=now() where id=refund_row.id;
 return jsonb_build_object('refundRequestId',refund_row.id,'paymentStatus',new_status,'refundedMinor',new_refunded);
end; $$;
revoke all on function public.settle_fresh_refund(uuid,text) from public,anon,authenticated;
grant execute on function public.settle_fresh_refund(uuid,text) to service_role;

create or replace function public.settle_fresh_payout(p_payout_request_id uuid,p_provider_payout_id text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare payout_row public.fresh_payout_requests%rowtype;
begin
 update public.fresh_payout_requests set status='paid',provider_payout_id=p_provider_payout_id,updated_at=now()
 where id=p_payout_request_id and status='submitted' returning * into payout_row;
 if not found then raise exception 'Payout request is not submitted or does not exist'; end if;
 return jsonb_build_object('payoutRequestId',payout_row.id,'status',payout_row.status,'amountMinor',payout_row.amount_minor,'currency',payout_row.currency);
end; $$;
revoke all on function public.settle_fresh_payout(uuid,text) from public,anon,authenticated;
grant execute on function public.settle_fresh_payout(uuid,text) to service_role;

create index if not exists fresh_subscriptions_owner_status_idx on public.fresh_commerce_subscriptions(owner_id,status);
create index if not exists fresh_usage_owner_time_idx on public.fresh_commerce_usage_events(owner_id,occurred_at desc);
create index if not exists fresh_creator_earnings_status_idx on public.fresh_creator_earnings(creator_id,status);
create index if not exists fresh_commissions_seller_status_idx on public.fresh_commission_entries(seller_id,status);
do $$ declare t text; begin
 foreach t in array array['fresh_commerce_plans','fresh_commerce_subscriptions','fresh_commission_entries','fresh_creator_earnings','fresh_partner_connections','fresh_commerce_usage_events','fresh_bandwidth_nodes','fresh_bandwidth_contributor_earnings','fresh_commerce_payments','fresh_payment_reconciliation','fresh_refund_requests','fresh_payout_requests'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon,authenticated,public',t);
  execute format('grant all on public.%I to service_role',t);
 end loop;
end; $$;