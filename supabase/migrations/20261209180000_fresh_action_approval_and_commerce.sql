-- Fresh action approvals and commerce persistence.
-- Feature-branch migration for review. It has NOT been applied to production.

create table if not exists public.fresh_action_approval_nonces (
 nonce_hash text primary key check(nonce_hash ~ '^[0-9a-f]{64}

create table if not exists public.fresh_action_previews (
 request_id uuid primary key,
 task_id uuid not null unique,
 user_id uuid not null references auth.users(id) on delete cascade,
 tool_id text not null,
 action_name text not null,
 payload_digest text not null check(payload_digest ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz not null,
 consumed_at timestamptz,
 created_at timestamptz not null default now(),
 check(expires_at>created_at)
);
alter table public.fresh_action_previews enable row level security;
revoke all on public.fresh_action_previews from anon,authenticated,public;
grant all on public.fresh_action_previews to service_role;

create or replace function public.consume_fresh_action_preview(
 p_request_id uuid,p_task_id uuid,p_user_id uuid,p_tool_id text,p_action_name text,p_payload_digest text
) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $preview$
declare n integer;
begin
 update public.fresh_action_previews set consumed_at=now()
 where request_id=p_request_id and task_id=p_task_id and user_id=p_user_id
 and tool_id=p_tool_id and action_name=p_action_name and payload_digest=p_payload_digest
 and expires_at>now() and consumed_at is null;
 get diagnostics n=row_count;
 return n=1;
end;
$preview$;
revoke all on function public.consume_fresh_action_preview(uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.consume_fresh_action_preview(uuid,uuid,uuid,text,text,text) to service_role;

create table if not exists public.fresh_commerce_plans (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 plan_key text,
 product_kind text check(product_kind in ('subscription','api_usage','bandwidth','connectivity','storage')),
 plan_kind text not null check(plan_kind in ('subscription','api_usage','bandwidth')),
 name text not null,
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 price_minor bigint not null check(price_minor>=0),
 price_minor_per_1000_requests bigint check(price_minor_per_1000_requests>=0),
 interval_unit text check(interval_unit in ('day','week','month','year')),
 included_requests bigint not null default 0 check(included_requests>=0),
 included_bytes bigint not null default 0 check(included_bytes>=0),
 validity_days integer check(validity_days>0),
 active boolean not null default false,
 status text not null default 'draft' check(status in ('draft','active','archived')),
 idempotency_key text,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(owner_id,plan_key),
 unique(owner_id,idempotency_key)
);
alter table public.fresh_commerce_plans add column if not exists plan_kind text;
alter table public.fresh_commerce_plans add column if not exists active boolean not null default false;
update public.fresh_commerce_plans
 set plan_kind=coalesce(plan_kind,product_kind),
     active=coalesce(active,status='active')
 where plan_kind is null or active is distinct from (status='active');

create table if not exists public.fresh_commerce_invoices (
 id uuid primary key default gen_random_uuid(),
 seller_id uuid not null references auth.users(id) on delete restrict,
 buyer_id uuid not null references auth.users(id) on delete restrict,
 amount_minor bigint not null check(amount_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 description text not null,
 status text not null check(status in ('issued','paid','void','refunded','disputed')),
 verified boolean not null default false,
 paid_at timestamptz,
 idempotency_key text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(buyer_id,idempotency_key)
);

create table if not exists public.fresh_commerce_subscriptions (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 plan_id uuid not null references public.fresh_commerce_plans(id),
 invoice_id uuid references public.fresh_commerce_invoices(id),
 last_paid_invoice_id uuid references public.fresh_commerce_invoices(id),
 status text not null check(status in ('pending_payment','active','past_due','cancelled','expired')),
 payment_status text not null default 'unpaid' check(payment_status in ('unpaid','paid','settled','failed','refunded')),
 period_start timestamptz,
 period_end timestamptz,
 current_period_start timestamptz,
 current_period_end timestamptz,
 provider_reference text,
 provider_subscription_id text,
 idempotency_key text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(owner_id,idempotency_key)
);
alter table public.fresh_commerce_subscriptions add column if not exists invoice_id uuid references public.fresh_commerce_invoices(id);
alter table public.fresh_commerce_subscriptions add column if not exists last_paid_invoice_id uuid references public.fresh_commerce_invoices(id);
alter table public.fresh_commerce_subscriptions add column if not exists period_start timestamptz;
alter table public.fresh_commerce_subscriptions add column if not exists period_end timestamptz;
alter table public.fresh_commerce_subscriptions add column if not exists provider_subscription_id text;

create table if not exists public.fresh_commerce_payments (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 provider text not null,
 provider_payment_id text not null,
 invoice_id uuid references public.fresh_commerce_invoices(id),
 amount_minor bigint not null check(amount_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in ('pending','paid','settled','partially_refunded','refunded','disputed')),
 verified boolean not null default false,
 refunded_minor bigint not null default 0 check(refunded_minor>=0),
 paid_at timestamptz,
 settled_at timestamptz,
 idempotency_key text not null,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 unique(provider,provider_payment_id),
 unique(provider,idempotency_key)
);

create table if not exists public.fresh_commission_entries (
 id uuid primary key default gen_random_uuid(),
 seller_id uuid not null references auth.users(id) on delete restrict,
 buyer_id uuid references auth.users(id) on delete restrict,
 source_order_id text not null,
 gross_minor bigint not null check(gross_minor>=0),
 commission_bps integer not null check(commission_bps between 0 and 10000),
 commission_minor bigint not null check(commission_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 provider_payout_id text,
 paid_at timestamptz,
 status text not null check(status in ('pending_payment','earned','reversed','paid','settled')),
 idempotency_key text not null unique,
 created_at timestamptz not null default now(),
 unique(seller_id,source_order_id)
);

create table if not exists public.fresh_creator_earnings (
 id uuid primary key default gen_random_uuid(),
 creator_id uuid not null references auth.users(id) on delete restrict,
 source_event_id text not null,
 gross_minor bigint not null check(gross_minor>=0),
 platform_fee_minor bigint not null check(platform_fee_minor>=0),
 net_minor bigint not null check(net_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in ('pending_verification','earned','reversed','paid','settled')),
 idempotency_key text not null unique,
 provider_payout_id text,
 paid_at timestamptz,
 created_at timestamptz not null default now(),
 unique(creator_id,source_event_id)
);

create table if not exists public.fresh_partner_connections (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 provider text not null,
 service_kind text not null check(service_kind in ('connectivity','bandwidth','api','storage')),
 status text not null check(status in ('draft','pending_verification','active','suspended','disabled')),
 credential_reference text,
 region_code char(2),
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(owner_id,provider,service_kind)
);

create table if not exists public.fresh_commerce_usage_events (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 service_kind text not null check(service_kind in ('api','bandwidth','storage','connectivity')),
 source_provider text not null,
 source_event_id text not null,
 quantity bigint not null check(quantity>=0),
 unit text not null,
 currency char(3),
 amount_minor bigint check(amount_minor>=0),
 status text not null check(status in ('measured','rated','invoiced','paid','settled','disputed','reversed')),
 occurred_at timestamptz not null,
 idempotency_key text not null,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 unique(idempotency_key),
 unique(source_provider,source_event_id)
);

create table if not exists public.fresh_bandwidth_nodes (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 node_id text not null unique,
 provider_id text not null,
 region_code char(2) not null,
 monthly_cap_bytes bigint not null check(monthly_cap_bytes>0),
 consent_version text not null,
 consent_granted_at timestamptz not null,
 isp_sharing_permitted_at timestamptz not null,
 device_permission_granted_at timestamptz not null,
 status text not null check(status in ('active','disabled','suspended')),
 revoked_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists public.fresh_bandwidth_contributor_earnings (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 node_id text not null references public.fresh_bandwidth_nodes(node_id),
 usage_event_id uuid not null references public.fresh_commerce_usage_events(id),
 gross_minor bigint not null check(gross_minor>=0),
 contributor_bps integer not null check(contributor_bps between 0 and 10000),
 contributor_minor bigint not null check(contributor_minor>=0),
 platform_bps integer not null default 0 check(platform_bps between 0 and 10000),
 platform_minor bigint not null default 0 check(platform_minor>=0),
 partner_bps integer not null default 0 check(partner_bps between 0 and 10000),
 partner_minor bigint not null default 0 check(partner_minor>=0),
 remainder_minor bigint not null default 0 check(remainder_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in ('pending_verification','earned','reversed','paid','settled')),
 idempotency_key text not null unique,
 provider_payout_id text,
 paid_at timestamptz,
 created_at timestamptz not null default now(),
 unique(usage_event_id)
);

create table if not exists public.fresh_payment_reconciliation (
 id uuid primary key default gen_random_uuid(),
 provider text not null,
 provider_event_id text not null,
 local_reference text,
 amount_minor bigint not null check(amount_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 provider_status text not null,
 local_status text not null,
 result text not null check(result in ('matched','amount_mismatch','currency_mismatch','missing_local','missing_provider','status_mismatch','pending_review')),
 idempotency_key text not null unique,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 unique(provider,provider_event_id)
);

create table if not exists public.fresh_refund_requests (
 id uuid primary key default gen_random_uuid(),
 requester_id uuid not null references auth.users(id) on delete restrict,
 payment_reference text not null,
 amount_minor bigint not null check(amount_minor>0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 reason text not null,
 status text not null check(status in ('requested','eligible','submitted_to_provider','refunded','rejected','failed')),
 provider_refund_id text,
 metadata jsonb not null default '{}'::jsonb,
 idempotency_key text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(requester_id,idempotency_key)
);

create table if not exists public.fresh_payout_requests (
 id uuid primary key default gen_random_uuid(),
 payee_id uuid not null references auth.users(id) on delete restrict,
 amount_minor bigint not null check(amount_minor>0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in ('requested','eligible','held','submitted','paid','rejected','failed')),
 provider_payout_id text,
 eligibility_snapshot jsonb not null default '{}'::jsonb,
 idempotency_key text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(payee_id,idempotency_key)
);

create or replace function public.request_fresh_refund(
 p_user_id uuid,p_payment_reference text,p_amount_minor bigint,p_currency text,p_reason text,p_idempotency_key text,p_window_days integer
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $refund_request$
declare payment_row public.fresh_commerce_payments%rowtype; pending_minor bigint; remaining_minor bigint; within_window boolean; eligible boolean; new_status text; refund_id uuid;
begin
 if p_amount_minor<=0 or p_window_days<1 then raise exception 'Invalid refund amount or policy window'; end if;
 select * into payment_row from public.fresh_commerce_payments where owner_id=p_user_id and provider_payment_id=p_payment_reference for update;
 if not found or payment_row.verified is not true or payment_row.status not in ('paid','settled','partially_refunded') then raise exception 'Verified payment not found for this account'; end if;
 if payment_row.currency<>p_currency then raise exception 'Refund currency differs from original payment'; end if;
 select coalesce(sum(amount_minor),0) into pending_minor from public.fresh_refund_requests
 where requester_id=p_user_id and payment_reference=p_payment_reference and status in ('requested','eligible','submitted_to_provider');
 remaining_minor:=payment_row.amount_minor-payment_row.refunded_minor-pending_minor;
 if p_amount_minor>remaining_minor then raise exception 'Requested refund exceeds remaining refundable amount'; end if;
 within_window:=payment_row.paid_at is not null and now()<=payment_row.paid_at+make_interval(days=>p_window_days);
 eligible:=payment_row.status in ('paid','settled','partially_refunded') and within_window;
 new_status:=case when eligible then 'eligible' else 'requested' end;
 insert into public.fresh_refund_requests(requester_id,payment_reference,amount_minor,currency,reason,status,metadata,idempotency_key)
 values(p_user_id,p_payment_reference,p_amount_minor,p_currency,left(p_reason,1000),new_status,
 jsonb_build_object('withinPolicyWindow',within_window,'paymentStatus',payment_row.status,'maximumRefundMinor',remaining_minor),p_idempotency_key)
 returning id into refund_id;
 return jsonb_build_object('id',refund_id,'status',new_status,'eligible',eligible,'maximumRefundMinor',remaining_minor);
end;
$refund_request$;
revoke all on function public.request_fresh_refund(uuid,text,bigint,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.request_fresh_refund(uuid,text,bigint,text,text,text,integer) to service_role;

create or replace function public.settle_fresh_refund(p_refund_request_id uuid,p_provider_refund_id text,p_amount_minor bigint,p_currency text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $refund_settle$
declare refund_row public.fresh_refund_requests%rowtype; payment_row public.fresh_commerce_payments%rowtype; new_refunded bigint; new_status text;
begin
 select * into refund_row from public.fresh_refund_requests where id=p_refund_request_id for update;
 if not found or refund_row.status not in ('eligible','submitted_to_provider') then raise exception 'Refund request is not eligible for settlement'; end if;
 if refund_row.amount_minor<>p_amount_minor or refund_row.currency<>p_currency then raise exception 'Provider refund amount or currency does not match the approved refund'; end if;
 select * into payment_row from public.fresh_commerce_payments where owner_id=refund_row.requester_id and provider_payment_id=refund_row.payment_reference for update;
 if not found or payment_row.verified is not true then raise exception 'Original verified payment was not found'; end if;
 new_refunded:=payment_row.refunded_minor+refund_row.amount_minor;
 if new_refunded>payment_row.amount_minor then raise exception 'Refund exceeds original payment'; end if;
 new_status:=case when new_refunded=payment_row.amount_minor then 'refunded' else 'partially_refunded' end;
 update public.fresh_commerce_payments set refunded_minor=new_refunded,status=new_status where id=payment_row.id;
 update public.fresh_refund_requests set status='refunded',provider_refund_id=p_provider_refund_id,updated_at=now() where id=refund_row.id;
 return jsonb_build_object('refundRequestId',refund_row.id,'paymentStatus',new_status,'refundedMinor',new_refunded);
end;
$refund_settle$;
revoke all on function public.settle_fresh_refund(uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.settle_fresh_refund(uuid,text,bigint,text) to service_role;

create or replace function public.settle_fresh_payout(p_payout_request_id uuid,p_provider_payout_id text,p_amount_minor bigint,p_currency text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $payout_settle$
declare payout_row public.fresh_payout_requests%rowtype;
begin
 update public.fresh_payout_requests set status='paid',provider_payout_id=p_provider_payout_id,updated_at=now()
 where id=p_payout_request_id and status='submitted' and amount_minor=p_amount_minor and currency=p_currency returning * into payout_row;
 if not found then raise exception 'Payout request is not submitted or provider amount/currency does not match'; end if;
 return jsonb_build_object('payoutRequestId',payout_row.id,'status',payout_row.status,'amountMinor',payout_row.amount_minor,'currency',payout_row.currency);
end;
$payout_settle$;
revoke all on function public.settle_fresh_payout(uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.settle_fresh_payout(uuid,text,bigint,text) to service_role;

create or replace function public.record_fresh_bandwidth_usage(
 p_owner_id uuid,p_node_id text,p_provider_id text,p_event_id text,p_bytes bigint,p_service_class text,p_consent_version text,p_occurred_at timestamptz
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $bandwidth_usage$
declare node_row public.fresh_bandwidth_nodes%rowtype; existing public.fresh_commerce_usage_events%rowtype; used_bytes bigint; inserted public.fresh_commerce_usage_events%rowtype;
begin
 if p_bytes<=0 or p_service_class not in ('managed-cdn','approved-api-egress','managed-edge-cache') then raise exception 'Invalid bandwidth usage measurement'; end if;
 if p_occurred_at<date_trunc('month',now()) or p_occurred_at>now()+interval '5 minutes' then raise exception 'Usage timestamp is outside the current metering window'; end if;
 select * into node_row from public.fresh_bandwidth_nodes where owner_id=p_owner_id and node_id=p_node_id and provider_id=p_provider_id for update;
 if not found or node_row.status<>'active' or node_row.revoked_at is not null or node_row.consent_version<>p_consent_version then raise exception 'Active matching bandwidth consent is required'; end if;
 if not exists(select 1 from public.fresh_partner_connections pc where pc.owner_id=p_owner_id and pc.provider=p_provider_id and pc.service_kind in ('connectivity','bandwidth') and pc.status='active') then raise exception 'Verified active connectivity partner is required before bandwidth relay usage can be recorded'; end if;
 select * into existing from public.fresh_commerce_usage_events where idempotency_key=p_event_id;
 if found then
  if existing.owner_id<>p_owner_id or existing.source_provider<>p_provider_id or existing.source_event_id<>p_event_id or existing.quantity<>p_bytes or existing.metadata->>'nodeId' is distinct from p_node_id then raise exception 'Bandwidth usage idempotency conflict'; end if;
  return to_jsonb(existing);
 end if;
 select coalesce(sum(quantity),0) into used_bytes from public.fresh_commerce_usage_events
 where owner_id=p_owner_id and service_kind='connectivity' and metadata->>'nodeId'=p_node_id
 and occurred_at>=date_trunc('month',p_occurred_at) and occurred_at<date_trunc('month',p_occurred_at)+interval '1 month'
 and status in ('measured','rated','invoiced','paid','settled');
 if used_bytes+p_bytes>node_row.monthly_cap_bytes then raise exception 'Monthly consented bandwidth cap exceeded'; end if;
 insert into public.fresh_commerce_usage_events(owner_id,service_kind,source_provider,source_event_id,quantity,unit,status,occurred_at,idempotency_key,metadata)
 values(p_owner_id,'connectivity',p_provider_id,p_event_id,p_bytes,'byte','measured',p_occurred_at,p_event_id,jsonb_build_object('nodeId',p_node_id,'serviceClass',p_service_class,'consentVersion',p_consent_version))
 returning * into inserted;
 return to_jsonb(inserted);
end;
$bandwidth_usage$;
revoke all on function public.record_fresh_bandwidth_usage(uuid,text,text,text,bigint,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.record_fresh_bandwidth_usage(uuid,text,text,text,bigint,text,text,timestamptz) to service_role;

create or replace function public.record_fresh_bandwidth_revenue(
 p_usage_event_id uuid,p_event_id text,p_gross_minor bigint,p_contributor_bps integer,p_platform_bps integer,p_partner_bps integer,p_currency text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $bandwidth_revenue$
declare usage_row public.fresh_commerce_usage_events%rowtype; existing public.fresh_bandwidth_contributor_earnings%rowtype; node_id_value text; contributor_minor bigint; platform_minor bigint; partner_minor bigint; remainder_minor bigint; earning_id uuid;
begin
 if p_gross_minor<0 or p_contributor_bps<0 or p_platform_bps<0 or p_partner_bps<0 or p_contributor_bps+p_platform_bps+p_partner_bps>10000 or p_currency !~ '^[A-Z]{3}$' then raise exception 'Invalid bandwidth revenue allocation'; end if;
 select * into usage_row from public.fresh_commerce_usage_events where id=p_usage_event_id and service_kind='connectivity' for update;
 if not found then raise exception 'Bandwidth usage event not found'; end if;
 select * into existing from public.fresh_bandwidth_contributor_earnings where usage_event_id=p_usage_event_id;
 if found then
  if existing.gross_minor<>p_gross_minor or existing.contributor_bps<>p_contributor_bps or existing.platform_bps<>p_platform_bps or existing.partner_bps<>p_partner_bps or existing.currency<>p_currency then raise exception 'Bandwidth revenue idempotency conflict'; end if;
  return jsonb_build_object('earningId',existing.id,'contributorMinor',existing.contributor_minor,'platformMinor',existing.platform_minor,'partnerMinor',existing.partner_minor,'remainderMinor',existing.remainder_minor,'currency',existing.currency,'status',existing.status);
 end if;
 if usage_row.status<>'measured' then raise exception 'Only measured, unrated usage can be revenue-rated'; end if;
 node_id_value:=usage_row.metadata->>'nodeId';
 if node_id_value is null then raise exception 'Bandwidth usage is missing node provenance'; end if;
 contributor_minor:=floor(p_gross_minor::numeric*p_contributor_bps/10000);
 platform_minor:=floor(p_gross_minor::numeric*p_platform_bps/10000);
 partner_minor:=floor(p_gross_minor::numeric*p_partner_bps/10000);
 remainder_minor:=p_gross_minor-contributor_minor-platform_minor-partner_minor;
 insert into public.fresh_bandwidth_contributor_earnings(owner_id,node_id,usage_event_id,gross_minor,contributor_bps,contributor_minor,platform_bps,platform_minor,partner_bps,partner_minor,remainder_minor,currency,status,idempotency_key)
 values(usage_row.owner_id,node_id_value,usage_row.id,p_gross_minor,p_contributor_bps,contributor_minor,p_platform_bps,platform_minor,p_partner_bps,partner_minor,remainder_minor,p_currency,'earned',p_event_id)
 returning id into earning_id;
 update public.fresh_commerce_usage_events set amount_minor=p_gross_minor,currency=p_currency,status='rated' where id=usage_row.id;
 return jsonb_build_object('earningId',earning_id,'contributorMinor',contributor_minor,'platformMinor',platform_minor,'partnerMinor',partner_minor,'remainderMinor',remainder_minor,'currency',p_currency,'status','earned');
end;
$bandwidth_revenue$;
revoke all on function public.record_fresh_bandwidth_revenue(uuid,text,bigint,integer,integer,integer,text) from public,anon,authenticated;
grant execute on function public.record_fresh_bandwidth_revenue(uuid,text,bigint,integer,integer,integer,text) to service_role;

create index if not exists fresh_subscriptions_owner_status_idx on public.fresh_commerce_subscriptions(owner_id,status);
create index if not exists fresh_usage_owner_time_idx on public.fresh_commerce_usage_events(owner_id,occurred_at desc);
create index if not exists fresh_creator_earnings_status_idx on public.fresh_creator_earnings(creator_id,status);
create index if not exists fresh_commissions_seller_status_idx on public.fresh_commission_entries(seller_id,status);
create index if not exists fresh_bandwidth_nodes_owner_status_idx on public.fresh_bandwidth_nodes(owner_id,status);
create index if not exists fresh_bandwidth_earnings_owner_status_idx on public.fresh_bandwidth_contributor_earnings(owner_id,status);
create index if not exists fresh_payments_owner_status_idx on public.fresh_commerce_payments(owner_id,status);
create index if not exists fresh_refunds_requester_status_idx on public.fresh_refund_requests(requester_id,status);
create index if not exists fresh_payouts_payee_status_idx on public.fresh_payout_requests(payee_id,status);

do $rls$
declare t text;
begin
 foreach t in array array[
  'fresh_action_approval_nonces','fresh_action_previews','fresh_commerce_plans','fresh_commerce_invoices',
  'fresh_commerce_subscriptions','fresh_commerce_payments','fresh_commission_entries','fresh_creator_earnings',
  'fresh_partner_connections','fresh_commerce_usage_events','fresh_bandwidth_nodes','fresh_bandwidth_contributor_earnings',
  'fresh_payment_reconciliation','fresh_refund_requests','fresh_payout_requests'
 ] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon,authenticated,public',t);
  execute format('grant all on public.%I to service_role',t);
 end loop;
end;
$rls$;
),
 user_id uuid not null references auth.users(id) on delete cascade,
 tool_id text not null,
 action_name text not null,
 payload_digest text not null check(payload_digest ~ '^[0-9a-f]{64}

create table if not exists public.fresh_action_previews (
 request_id uuid primary key,
 task_id uuid not null unique,
 user_id uuid not null references auth.users(id) on delete cascade,
 tool_id text not null,
 action_name text not null,
 payload_digest text not null check(payload_digest ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz not null,
 consumed_at timestamptz,
 created_at timestamptz not null default now(),
 check(expires_at>created_at)
);
alter table public.fresh_action_previews enable row level security;
revoke all on public.fresh_action_previews from anon,authenticated,public;
grant all on public.fresh_action_previews to service_role;

create or replace function public.consume_fresh_action_preview(
 p_request_id uuid,p_task_id uuid,p_user_id uuid,p_tool_id text,p_action_name text,p_payload_digest text
) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $preview$
declare n integer;
begin
 update public.fresh_action_previews set consumed_at=now()
 where request_id=p_request_id and task_id=p_task_id and user_id=p_user_id
 and tool_id=p_tool_id and action_name=p_action_name and payload_digest=p_payload_digest
 and expires_at>now() and consumed_at is null;
 get diagnostics n=row_count;
 return n=1;
end;
$preview$;
revoke all on function public.consume_fresh_action_preview(uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.consume_fresh_action_preview(uuid,uuid,uuid,text,text,text) to service_role;

create table if not exists public.fresh_commerce_plans (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 plan_key text,
 product_kind text check(product_kind in ('subscription','api_usage','bandwidth','connectivity','storage')),
 plan_kind text not null check(plan_kind in ('subscription','api_usage','bandwidth')),
 name text not null,
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 price_minor bigint not null check(price_minor>=0),
 price_minor_per_1000_requests bigint check(price_minor_per_1000_requests>=0),
 interval_unit text check(interval_unit in ('day','week','month','year')),
 included_requests bigint not null default 0 check(included_requests>=0),
 included_bytes bigint not null default 0 check(included_bytes>=0),
 validity_days integer check(validity_days>0),
 active boolean not null default false,
 status text not null default 'draft' check(status in ('draft','active','archived')),
 idempotency_key text,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(owner_id,plan_key),
 unique(owner_id,idempotency_key)
);
alter table public.fresh_commerce_plans add column if not exists plan_kind text;
alter table public.fresh_commerce_plans add column if not exists active boolean not null default false;
update public.fresh_commerce_plans
 set plan_kind=coalesce(plan_kind,product_kind),
     active=coalesce(active,status='active')
 where plan_kind is null or active is distinct from (status='active');

create table if not exists public.fresh_commerce_invoices (
 id uuid primary key default gen_random_uuid(),
 seller_id uuid not null references auth.users(id) on delete restrict,
 buyer_id uuid not null references auth.users(id) on delete restrict,
 amount_minor bigint not null check(amount_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 description text not null,
 status text not null check(status in ('issued','paid','void','refunded','disputed')),
 verified boolean not null default false,
 paid_at timestamptz,
 idempotency_key text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(buyer_id,idempotency_key)
);

create table if not exists public.fresh_commerce_subscriptions (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 plan_id uuid not null references public.fresh_commerce_plans(id),
 invoice_id uuid references public.fresh_commerce_invoices(id),
 last_paid_invoice_id uuid references public.fresh_commerce_invoices(id),
 status text not null check(status in ('pending_payment','active','past_due','cancelled','expired')),
 payment_status text not null default 'unpaid' check(payment_status in ('unpaid','paid','settled','failed','refunded')),
 period_start timestamptz,
 period_end timestamptz,
 current_period_start timestamptz,
 current_period_end timestamptz,
 provider_reference text,
 provider_subscription_id text,
 idempotency_key text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(owner_id,idempotency_key)
);
alter table public.fresh_commerce_subscriptions add column if not exists invoice_id uuid references public.fresh_commerce_invoices(id);
alter table public.fresh_commerce_subscriptions add column if not exists last_paid_invoice_id uuid references public.fresh_commerce_invoices(id);
alter table public.fresh_commerce_subscriptions add column if not exists period_start timestamptz;
alter table public.fresh_commerce_subscriptions add column if not exists period_end timestamptz;
alter table public.fresh_commerce_subscriptions add column if not exists provider_subscription_id text;

create table if not exists public.fresh_commerce_payments (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 provider text not null,
 provider_payment_id text not null,
 invoice_id uuid references public.fresh_commerce_invoices(id),
 amount_minor bigint not null check(amount_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in ('pending','paid','settled','partially_refunded','refunded','disputed')),
 verified boolean not null default false,
 refunded_minor bigint not null default 0 check(refunded_minor>=0),
 paid_at timestamptz,
 settled_at timestamptz,
 idempotency_key text not null,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 unique(provider,provider_payment_id),
 unique(provider,idempotency_key)
);

create table if not exists public.fresh_commission_entries (
 id uuid primary key default gen_random_uuid(),
 seller_id uuid not null references auth.users(id) on delete restrict,
 buyer_id uuid references auth.users(id) on delete restrict,
 source_order_id text not null,
 gross_minor bigint not null check(gross_minor>=0),
 commission_bps integer not null check(commission_bps between 0 and 10000),
 commission_minor bigint not null check(commission_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 provider_payout_id text,
 paid_at timestamptz,
 status text not null check(status in ('pending_payment','earned','reversed','paid','settled')),
 idempotency_key text not null unique,
 created_at timestamptz not null default now(),
 unique(seller_id,source_order_id)
);

create table if not exists public.fresh_creator_earnings (
 id uuid primary key default gen_random_uuid(),
 creator_id uuid not null references auth.users(id) on delete restrict,
 source_event_id text not null,
 gross_minor bigint not null check(gross_minor>=0),
 platform_fee_minor bigint not null check(platform_fee_minor>=0),
 net_minor bigint not null check(net_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in ('pending_verification','earned','reversed','paid','settled')),
 idempotency_key text not null unique,
 provider_payout_id text,
 paid_at timestamptz,
 created_at timestamptz not null default now(),
 unique(creator_id,source_event_id)
);

create table if not exists public.fresh_partner_connections (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 provider text not null,
 service_kind text not null check(service_kind in ('connectivity','bandwidth','api','storage')),
 status text not null check(status in ('draft','pending_verification','active','suspended','disabled')),
 credential_reference text,
 region_code char(2),
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(owner_id,provider,service_kind)
);

create table if not exists public.fresh_commerce_usage_events (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 service_kind text not null check(service_kind in ('api','bandwidth','storage','connectivity')),
 source_provider text not null,
 source_event_id text not null,
 quantity bigint not null check(quantity>=0),
 unit text not null,
 currency char(3),
 amount_minor bigint check(amount_minor>=0),
 status text not null check(status in ('measured','rated','invoiced','paid','settled','disputed','reversed')),
 occurred_at timestamptz not null,
 idempotency_key text not null,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 unique(idempotency_key),
 unique(source_provider,source_event_id)
);

create table if not exists public.fresh_bandwidth_nodes (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 node_id text not null unique,
 provider_id text not null,
 region_code char(2) not null,
 monthly_cap_bytes bigint not null check(monthly_cap_bytes>0),
 consent_version text not null,
 consent_granted_at timestamptz not null,
 isp_sharing_permitted_at timestamptz not null,
 device_permission_granted_at timestamptz not null,
 status text not null check(status in ('active','disabled','suspended')),
 revoked_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists public.fresh_bandwidth_contributor_earnings (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 node_id text not null references public.fresh_bandwidth_nodes(node_id),
 usage_event_id uuid not null references public.fresh_commerce_usage_events(id),
 gross_minor bigint not null check(gross_minor>=0),
 contributor_bps integer not null check(contributor_bps between 0 and 10000),
 contributor_minor bigint not null check(contributor_minor>=0),
 platform_bps integer not null default 0 check(platform_bps between 0 and 10000),
 platform_minor bigint not null default 0 check(platform_minor>=0),
 partner_bps integer not null default 0 check(partner_bps between 0 and 10000),
 partner_minor bigint not null default 0 check(partner_minor>=0),
 remainder_minor bigint not null default 0 check(remainder_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in ('pending_verification','earned','reversed','paid','settled')),
 idempotency_key text not null unique,
 provider_payout_id text,
 paid_at timestamptz,
 created_at timestamptz not null default now(),
 unique(usage_event_id)
);

create table if not exists public.fresh_payment_reconciliation (
 id uuid primary key default gen_random_uuid(),
 provider text not null,
 provider_event_id text not null,
 local_reference text,
 amount_minor bigint not null check(amount_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 provider_status text not null,
 local_status text not null,
 result text not null check(result in ('matched','amount_mismatch','currency_mismatch','missing_local','missing_provider','status_mismatch','pending_review')),
 idempotency_key text not null unique,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 unique(provider,provider_event_id)
);

create table if not exists public.fresh_refund_requests (
 id uuid primary key default gen_random_uuid(),
 requester_id uuid not null references auth.users(id) on delete restrict,
 payment_reference text not null,
 amount_minor bigint not null check(amount_minor>0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 reason text not null,
 status text not null check(status in ('requested','eligible','submitted_to_provider','refunded','rejected','failed')),
 provider_refund_id text,
 metadata jsonb not null default '{}'::jsonb,
 idempotency_key text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(requester_id,idempotency_key)
);

create table if not exists public.fresh_payout_requests (
 id uuid primary key default gen_random_uuid(),
 payee_id uuid not null references auth.users(id) on delete restrict,
 amount_minor bigint not null check(amount_minor>0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in ('requested','eligible','held','submitted','paid','rejected','failed')),
 provider_payout_id text,
 eligibility_snapshot jsonb not null default '{}'::jsonb,
 idempotency_key text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(payee_id,idempotency_key)
);

create or replace function public.request_fresh_refund(
 p_user_id uuid,p_payment_reference text,p_amount_minor bigint,p_currency text,p_reason text,p_idempotency_key text,p_window_days integer
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $refund_request$
declare payment_row public.fresh_commerce_payments%rowtype; pending_minor bigint; remaining_minor bigint; within_window boolean; eligible boolean; new_status text; refund_id uuid;
begin
 if p_amount_minor<=0 or p_window_days<1 then raise exception 'Invalid refund amount or policy window'; end if;
 select * into payment_row from public.fresh_commerce_payments where owner_id=p_user_id and provider_payment_id=p_payment_reference for update;
 if not found or payment_row.verified is not true or payment_row.status not in ('paid','settled','partially_refunded') then raise exception 'Verified payment not found for this account'; end if;
 if payment_row.currency<>p_currency then raise exception 'Refund currency differs from original payment'; end if;
 select coalesce(sum(amount_minor),0) into pending_minor from public.fresh_refund_requests
 where requester_id=p_user_id and payment_reference=p_payment_reference and status in ('requested','eligible','submitted_to_provider');
 remaining_minor:=payment_row.amount_minor-payment_row.refunded_minor-pending_minor;
 if p_amount_minor>remaining_minor then raise exception 'Requested refund exceeds remaining refundable amount'; end if;
 within_window:=payment_row.paid_at is not null and now()<=payment_row.paid_at+make_interval(days=>p_window_days);
 eligible:=payment_row.status in ('paid','settled','partially_refunded') and within_window;
 new_status:=case when eligible then 'eligible' else 'requested' end;
 insert into public.fresh_refund_requests(requester_id,payment_reference,amount_minor,currency,reason,status,metadata,idempotency_key)
 values(p_user_id,p_payment_reference,p_amount_minor,p_currency,left(p_reason,1000),new_status,
 jsonb_build_object('withinPolicyWindow',within_window,'paymentStatus',payment_row.status,'maximumRefundMinor',remaining_minor),p_idempotency_key)
 returning id into refund_id;
 return jsonb_build_object('id',refund_id,'status',new_status,'eligible',eligible,'maximumRefundMinor',remaining_minor);
end;
$refund_request$;
revoke all on function public.request_fresh_refund(uuid,text,bigint,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.request_fresh_refund(uuid,text,bigint,text,text,text,integer) to service_role;

create or replace function public.settle_fresh_refund(p_refund_request_id uuid,p_provider_refund_id text,p_amount_minor bigint,p_currency text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $refund_settle$
declare refund_row public.fresh_refund_requests%rowtype; payment_row public.fresh_commerce_payments%rowtype; new_refunded bigint; new_status text;
begin
 select * into refund_row from public.fresh_refund_requests where id=p_refund_request_id for update;
 if not found or refund_row.status not in ('eligible','submitted_to_provider') then raise exception 'Refund request is not eligible for settlement'; end if;
 if refund_row.amount_minor<>p_amount_minor or refund_row.currency<>p_currency then raise exception 'Provider refund amount or currency does not match the approved refund'; end if;
 select * into payment_row from public.fresh_commerce_payments where owner_id=refund_row.requester_id and provider_payment_id=refund_row.payment_reference for update;
 if not found or payment_row.verified is not true then raise exception 'Original verified payment was not found'; end if;
 new_refunded:=payment_row.refunded_minor+refund_row.amount_minor;
 if new_refunded>payment_row.amount_minor then raise exception 'Refund exceeds original payment'; end if;
 new_status:=case when new_refunded=payment_row.amount_minor then 'refunded' else 'partially_refunded' end;
 update public.fresh_commerce_payments set refunded_minor=new_refunded,status=new_status where id=payment_row.id;
 update public.fresh_refund_requests set status='refunded',provider_refund_id=p_provider_refund_id,updated_at=now() where id=refund_row.id;
 return jsonb_build_object('refundRequestId',refund_row.id,'paymentStatus',new_status,'refundedMinor',new_refunded);
end;
$refund_settle$;
revoke all on function public.settle_fresh_refund(uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.settle_fresh_refund(uuid,text,bigint,text) to service_role;

create or replace function public.settle_fresh_payout(p_payout_request_id uuid,p_provider_payout_id text,p_amount_minor bigint,p_currency text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $payout_settle$
declare payout_row public.fresh_payout_requests%rowtype;
begin
 update public.fresh_payout_requests set status='paid',provider_payout_id=p_provider_payout_id,updated_at=now()
 where id=p_payout_request_id and status='submitted' and amount_minor=p_amount_minor and currency=p_currency returning * into payout_row;
 if not found then raise exception 'Payout request is not submitted or provider amount/currency does not match'; end if;
 return jsonb_build_object('payoutRequestId',payout_row.id,'status',payout_row.status,'amountMinor',payout_row.amount_minor,'currency',payout_row.currency);
end;
$payout_settle$;
revoke all on function public.settle_fresh_payout(uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.settle_fresh_payout(uuid,text,bigint,text) to service_role;

create or replace function public.record_fresh_bandwidth_usage(
 p_owner_id uuid,p_node_id text,p_provider_id text,p_event_id text,p_bytes bigint,p_service_class text,p_consent_version text,p_occurred_at timestamptz
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $bandwidth_usage$
declare node_row public.fresh_bandwidth_nodes%rowtype; existing public.fresh_commerce_usage_events%rowtype; used_bytes bigint; inserted public.fresh_commerce_usage_events%rowtype;
begin
 if p_bytes<=0 or p_service_class not in ('managed-cdn','approved-api-egress','managed-edge-cache') then raise exception 'Invalid bandwidth usage measurement'; end if;
 if p_occurred_at<date_trunc('month',now()) or p_occurred_at>now()+interval '5 minutes' then raise exception 'Usage timestamp is outside the current metering window'; end if;
 select * into node_row from public.fresh_bandwidth_nodes where owner_id=p_owner_id and node_id=p_node_id and provider_id=p_provider_id for update;
 if not found or node_row.status<>'active' or node_row.revoked_at is not null or node_row.consent_version<>p_consent_version then raise exception 'Active matching bandwidth consent is required'; end if;
 if not exists(select 1 from public.fresh_partner_connections pc where pc.owner_id=p_owner_id and pc.provider=p_provider_id and pc.service_kind in ('connectivity','bandwidth') and pc.status='active') then raise exception 'Verified active connectivity partner is required before bandwidth relay usage can be recorded'; end if;
 select * into existing from public.fresh_commerce_usage_events where idempotency_key=p_event_id;
 if found then
  if existing.owner_id<>p_owner_id or existing.source_provider<>p_provider_id or existing.source_event_id<>p_event_id or existing.quantity<>p_bytes or existing.metadata->>'nodeId' is distinct from p_node_id then raise exception 'Bandwidth usage idempotency conflict'; end if;
  return to_jsonb(existing);
 end if;
 select coalesce(sum(quantity),0) into used_bytes from public.fresh_commerce_usage_events
 where owner_id=p_owner_id and service_kind='connectivity' and metadata->>'nodeId'=p_node_id
 and occurred_at>=date_trunc('month',p_occurred_at) and occurred_at<date_trunc('month',p_occurred_at)+interval '1 month'
 and status in ('measured','rated','invoiced','paid','settled');
 if used_bytes+p_bytes>node_row.monthly_cap_bytes then raise exception 'Monthly consented bandwidth cap exceeded'; end if;
 insert into public.fresh_commerce_usage_events(owner_id,service_kind,source_provider,source_event_id,quantity,unit,status,occurred_at,idempotency_key,metadata)
 values(p_owner_id,'connectivity',p_provider_id,p_event_id,p_bytes,'byte','measured',p_occurred_at,p_event_id,jsonb_build_object('nodeId',p_node_id,'serviceClass',p_service_class,'consentVersion',p_consent_version))
 returning * into inserted;
 return to_jsonb(inserted);
end;
$bandwidth_usage$;
revoke all on function public.record_fresh_bandwidth_usage(uuid,text,text,text,bigint,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.record_fresh_bandwidth_usage(uuid,text,text,text,bigint,text,text,timestamptz) to service_role;

create or replace function public.record_fresh_bandwidth_revenue(
 p_usage_event_id uuid,p_event_id text,p_gross_minor bigint,p_contributor_bps integer,p_platform_bps integer,p_partner_bps integer,p_currency text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $bandwidth_revenue$
declare usage_row public.fresh_commerce_usage_events%rowtype; existing public.fresh_bandwidth_contributor_earnings%rowtype; node_id_value text; contributor_minor bigint; platform_minor bigint; partner_minor bigint; remainder_minor bigint; earning_id uuid;
begin
 if p_gross_minor<0 or p_contributor_bps<0 or p_platform_bps<0 or p_partner_bps<0 or p_contributor_bps+p_platform_bps+p_partner_bps>10000 or p_currency !~ '^[A-Z]{3}$' then raise exception 'Invalid bandwidth revenue allocation'; end if;
 select * into usage_row from public.fresh_commerce_usage_events where id=p_usage_event_id and service_kind='connectivity' for update;
 if not found then raise exception 'Bandwidth usage event not found'; end if;
 select * into existing from public.fresh_bandwidth_contributor_earnings where usage_event_id=p_usage_event_id;
 if found then
  if existing.gross_minor<>p_gross_minor or existing.contributor_bps<>p_contributor_bps or existing.platform_bps<>p_platform_bps or existing.partner_bps<>p_partner_bps or existing.currency<>p_currency then raise exception 'Bandwidth revenue idempotency conflict'; end if;
  return jsonb_build_object('earningId',existing.id,'contributorMinor',existing.contributor_minor,'platformMinor',existing.platform_minor,'partnerMinor',existing.partner_minor,'remainderMinor',existing.remainder_minor,'currency',existing.currency,'status',existing.status);
 end if;
 if usage_row.status<>'measured' then raise exception 'Only measured, unrated usage can be revenue-rated'; end if;
 node_id_value:=usage_row.metadata->>'nodeId';
 if node_id_value is null then raise exception 'Bandwidth usage is missing node provenance'; end if;
 contributor_minor:=floor(p_gross_minor::numeric*p_contributor_bps/10000);
 platform_minor:=floor(p_gross_minor::numeric*p_platform_bps/10000);
 partner_minor:=floor(p_gross_minor::numeric*p_partner_bps/10000);
 remainder_minor:=p_gross_minor-contributor_minor-platform_minor-partner_minor;
 insert into public.fresh_bandwidth_contributor_earnings(owner_id,node_id,usage_event_id,gross_minor,contributor_bps,contributor_minor,platform_bps,platform_minor,partner_bps,partner_minor,remainder_minor,currency,status,idempotency_key)
 values(usage_row.owner_id,node_id_value,usage_row.id,p_gross_minor,p_contributor_bps,contributor_minor,p_platform_bps,platform_minor,p_partner_bps,partner_minor,remainder_minor,p_currency,'earned',p_event_id)
 returning id into earning_id;
 update public.fresh_commerce_usage_events set amount_minor=p_gross_minor,currency=p_currency,status='rated' where id=usage_row.id;
 return jsonb_build_object('earningId',earning_id,'contributorMinor',contributor_minor,'platformMinor',platform_minor,'partnerMinor',partner_minor,'remainderMinor',remainder_minor,'currency',p_currency,'status','earned');
end;
$bandwidth_revenue$;
revoke all on function public.record_fresh_bandwidth_revenue(uuid,text,bigint,integer,integer,integer,text) from public,anon,authenticated;
grant execute on function public.record_fresh_bandwidth_revenue(uuid,text,bigint,integer,integer,integer,text) to service_role;

create index if not exists fresh_subscriptions_owner_status_idx on public.fresh_commerce_subscriptions(owner_id,status);
create index if not exists fresh_usage_owner_time_idx on public.fresh_commerce_usage_events(owner_id,occurred_at desc);
create index if not exists fresh_creator_earnings_status_idx on public.fresh_creator_earnings(creator_id,status);
create index if not exists fresh_commissions_seller_status_idx on public.fresh_commission_entries(seller_id,status);
create index if not exists fresh_bandwidth_nodes_owner_status_idx on public.fresh_bandwidth_nodes(owner_id,status);
create index if not exists fresh_bandwidth_earnings_owner_status_idx on public.fresh_bandwidth_contributor_earnings(owner_id,status);
create index if not exists fresh_payments_owner_status_idx on public.fresh_commerce_payments(owner_id,status);
create index if not exists fresh_refunds_requester_status_idx on public.fresh_refund_requests(requester_id,status);
create index if not exists fresh_payouts_payee_status_idx on public.fresh_payout_requests(payee_id,status);

do $rls$
declare t text;
begin
 foreach t in array array[
  'fresh_action_approval_nonces','fresh_action_previews','fresh_commerce_plans','fresh_commerce_invoices',
  'fresh_commerce_subscriptions','fresh_commerce_payments','fresh_commission_entries','fresh_creator_earnings',
  'fresh_partner_connections','fresh_commerce_usage_events','fresh_bandwidth_nodes','fresh_bandwidth_contributor_earnings',
  'fresh_payment_reconciliation','fresh_refund_requests','fresh_payout_requests'
 ] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon,authenticated,public',t);
  execute format('grant all on public.%I to service_role',t);
 end loop;
end;
$rls$;
),
 request_id uuid not null,
 task_id uuid not null,
 expires_at timestamptz not null,
 used_at timestamptz,
 created_at timestamptz not null default now(),
 unique(request_id,task_id)
);
alter table public.fresh_action_approval_nonces add column if not exists tool_id text;
alter table public.fresh_action_approval_nonces add column if not exists action_name text;
alter table public.fresh_action_approval_nonces add column if not exists payload_digest text;
alter table public.fresh_action_approval_nonces add column if not exists request_id uuid;
alter table public.fresh_action_approval_nonces add column if not exists task_id uuid;
update public.fresh_action_approval_nonces set used_at=coalesce(used_at,now()), tool_id=coalesce(tool_id,'legacy-invalid'), action_name=coalesce(action_name,'legacy-invalid'), payload_digest=coalesce(payload_digest,repeat('0',64)), request_id=coalesce(request_id,gen_random_uuid()), task_id=coalesce(task_id,gen_random_uuid()) where tool_id is null or action_name is null or payload_digest is null or request_id is null or task_id is null;
alter table public.fresh_action_approval_nonces alter column tool_id set not null;
alter table public.fresh_action_approval_nonces alter column action_name set not null;
alter table public.fresh_action_approval_nonces alter column payload_digest set not null;
alter table public.fresh_action_approval_nonces alter column request_id set not null;
alter table public.fresh_action_approval_nonces alter column task_id set not null;
create unique index if not exists fresh_action_approval_nonce_request_task_uidx on public.fresh_action_approval_nonces(request_id,task_id);
alter table public.fresh_action_approval_nonces enable row level security;
revoke all on public.fresh_action_approval_nonces from anon,authenticated,public;
grant all on public.fresh_action_approval_nonces to service_role;
drop function if exists public.consume_fresh_action_approval_nonce(text,uuid,timestamptz);
create or replace function public.consume_fresh_action_approval_nonce(p_nonce_hash text,p_user_id uuid,p_tool_id text,p_action_name text,p_payload_digest text,p_request_id uuid,p_task_id uuid,p_expires_at timestamptz)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $nonce$
declare n integer;
begin
 update public.fresh_action_approval_nonces set used_at=now()
 where nonce_hash=p_nonce_hash and user_id=p_user_id and tool_id=p_tool_id and action_name=p_action_name and payload_digest=p_payload_digest and request_id=p_request_id and task_id=p_task_id and expires_at=p_expires_at and expires_at>now() and used_at is null;
 get diagnostics n=row_count;
 return n=1;
end;
$nonce$;
revoke all on function public.consume_fresh_action_approval_nonce(text,uuid,text,text,text,uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.consume_fresh_action_approval_nonce(text,uuid,text,text,text,uuid,uuid,timestamptz) to service_role;

create table if not exists public.fresh_action_previews (
 request_id uuid primary key,
 task_id uuid not null unique,
 user_id uuid not null references auth.users(id) on delete cascade,
 tool_id text not null,
 action_name text not null,
 payload_digest text not null check(payload_digest ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz not null,
 consumed_at timestamptz,
 created_at timestamptz not null default now(),
 check(expires_at>created_at)
);
alter table public.fresh_action_previews enable row level security;
revoke all on public.fresh_action_previews from anon,authenticated,public;
grant all on public.fresh_action_previews to service_role;

create or replace function public.consume_fresh_action_preview(
 p_request_id uuid,p_task_id uuid,p_user_id uuid,p_tool_id text,p_action_name text,p_payload_digest text
) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $preview$
declare n integer;
begin
 update public.fresh_action_previews set consumed_at=now()
 where request_id=p_request_id and task_id=p_task_id and user_id=p_user_id
 and tool_id=p_tool_id and action_name=p_action_name and payload_digest=p_payload_digest
 and expires_at>now() and consumed_at is null;
 get diagnostics n=row_count;
 return n=1;
end;
$preview$;
revoke all on function public.consume_fresh_action_preview(uuid,uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.consume_fresh_action_preview(uuid,uuid,uuid,text,text,text) to service_role;

create table if not exists public.fresh_commerce_plans (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 plan_key text,
 product_kind text check(product_kind in ('subscription','api_usage','bandwidth','connectivity','storage')),
 plan_kind text not null check(plan_kind in ('subscription','api_usage','bandwidth')),
 name text not null,
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 price_minor bigint not null check(price_minor>=0),
 price_minor_per_1000_requests bigint check(price_minor_per_1000_requests>=0),
 interval_unit text check(interval_unit in ('day','week','month','year')),
 included_requests bigint not null default 0 check(included_requests>=0),
 included_bytes bigint not null default 0 check(included_bytes>=0),
 validity_days integer check(validity_days>0),
 active boolean not null default false,
 status text not null default 'draft' check(status in ('draft','active','archived')),
 idempotency_key text,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(owner_id,plan_key),
 unique(owner_id,idempotency_key)
);
alter table public.fresh_commerce_plans add column if not exists plan_kind text;
alter table public.fresh_commerce_plans add column if not exists active boolean not null default false;
update public.fresh_commerce_plans
 set plan_kind=coalesce(plan_kind,product_kind),
     active=coalesce(active,status='active')
 where plan_kind is null or active is distinct from (status='active');

create table if not exists public.fresh_commerce_invoices (
 id uuid primary key default gen_random_uuid(),
 seller_id uuid not null references auth.users(id) on delete restrict,
 buyer_id uuid not null references auth.users(id) on delete restrict,
 amount_minor bigint not null check(amount_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 description text not null,
 status text not null check(status in ('issued','paid','void','refunded','disputed')),
 verified boolean not null default false,
 paid_at timestamptz,
 idempotency_key text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(buyer_id,idempotency_key)
);

create table if not exists public.fresh_commerce_subscriptions (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 plan_id uuid not null references public.fresh_commerce_plans(id),
 invoice_id uuid references public.fresh_commerce_invoices(id),
 last_paid_invoice_id uuid references public.fresh_commerce_invoices(id),
 status text not null check(status in ('pending_payment','active','past_due','cancelled','expired')),
 payment_status text not null default 'unpaid' check(payment_status in ('unpaid','paid','settled','failed','refunded')),
 period_start timestamptz,
 period_end timestamptz,
 current_period_start timestamptz,
 current_period_end timestamptz,
 provider_reference text,
 provider_subscription_id text,
 idempotency_key text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(owner_id,idempotency_key)
);
alter table public.fresh_commerce_subscriptions add column if not exists invoice_id uuid references public.fresh_commerce_invoices(id);
alter table public.fresh_commerce_subscriptions add column if not exists last_paid_invoice_id uuid references public.fresh_commerce_invoices(id);
alter table public.fresh_commerce_subscriptions add column if not exists period_start timestamptz;
alter table public.fresh_commerce_subscriptions add column if not exists period_end timestamptz;
alter table public.fresh_commerce_subscriptions add column if not exists provider_subscription_id text;

create table if not exists public.fresh_commerce_payments (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 provider text not null,
 provider_payment_id text not null,
 invoice_id uuid references public.fresh_commerce_invoices(id),
 amount_minor bigint not null check(amount_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in ('pending','paid','settled','partially_refunded','refunded','disputed')),
 verified boolean not null default false,
 refunded_minor bigint not null default 0 check(refunded_minor>=0),
 paid_at timestamptz,
 settled_at timestamptz,
 idempotency_key text not null,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 unique(provider,provider_payment_id),
 unique(provider,idempotency_key)
);

create table if not exists public.fresh_commission_entries (
 id uuid primary key default gen_random_uuid(),
 seller_id uuid not null references auth.users(id) on delete restrict,
 buyer_id uuid references auth.users(id) on delete restrict,
 source_order_id text not null,
 gross_minor bigint not null check(gross_minor>=0),
 commission_bps integer not null check(commission_bps between 0 and 10000),
 commission_minor bigint not null check(commission_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 provider_payout_id text,
 paid_at timestamptz,
 status text not null check(status in ('pending_payment','earned','reversed','paid','settled')),
 idempotency_key text not null unique,
 created_at timestamptz not null default now(),
 unique(seller_id,source_order_id)
);

create table if not exists public.fresh_creator_earnings (
 id uuid primary key default gen_random_uuid(),
 creator_id uuid not null references auth.users(id) on delete restrict,
 source_event_id text not null,
 gross_minor bigint not null check(gross_minor>=0),
 platform_fee_minor bigint not null check(platform_fee_minor>=0),
 net_minor bigint not null check(net_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in ('pending_verification','earned','reversed','paid','settled')),
 idempotency_key text not null unique,
 provider_payout_id text,
 paid_at timestamptz,
 created_at timestamptz not null default now(),
 unique(creator_id,source_event_id)
);

create table if not exists public.fresh_partner_connections (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 provider text not null,
 service_kind text not null check(service_kind in ('connectivity','bandwidth','api','storage')),
 status text not null check(status in ('draft','pending_verification','active','suspended','disabled')),
 credential_reference text,
 region_code char(2),
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(owner_id,provider,service_kind)
);

create table if not exists public.fresh_commerce_usage_events (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 service_kind text not null check(service_kind in ('api','bandwidth','storage','connectivity')),
 source_provider text not null,
 source_event_id text not null,
 quantity bigint not null check(quantity>=0),
 unit text not null,
 currency char(3),
 amount_minor bigint check(amount_minor>=0),
 status text not null check(status in ('measured','rated','invoiced','paid','settled','disputed','reversed')),
 occurred_at timestamptz not null,
 idempotency_key text not null,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 unique(idempotency_key),
 unique(source_provider,source_event_id)
);

create table if not exists public.fresh_bandwidth_nodes (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 node_id text not null unique,
 provider_id text not null,
 region_code char(2) not null,
 monthly_cap_bytes bigint not null check(monthly_cap_bytes>0),
 consent_version text not null,
 consent_granted_at timestamptz not null,
 isp_sharing_permitted_at timestamptz not null,
 device_permission_granted_at timestamptz not null,
 status text not null check(status in ('active','disabled','suspended')),
 revoked_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists public.fresh_bandwidth_contributor_earnings (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 node_id text not null references public.fresh_bandwidth_nodes(node_id),
 usage_event_id uuid not null references public.fresh_commerce_usage_events(id),
 gross_minor bigint not null check(gross_minor>=0),
 contributor_bps integer not null check(contributor_bps between 0 and 10000),
 contributor_minor bigint not null check(contributor_minor>=0),
 platform_bps integer not null default 0 check(platform_bps between 0 and 10000),
 platform_minor bigint not null default 0 check(platform_minor>=0),
 partner_bps integer not null default 0 check(partner_bps between 0 and 10000),
 partner_minor bigint not null default 0 check(partner_minor>=0),
 remainder_minor bigint not null default 0 check(remainder_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in ('pending_verification','earned','reversed','paid','settled')),
 idempotency_key text not null unique,
 provider_payout_id text,
 paid_at timestamptz,
 created_at timestamptz not null default now(),
 unique(usage_event_id)
);

create table if not exists public.fresh_payment_reconciliation (
 id uuid primary key default gen_random_uuid(),
 provider text not null,
 provider_event_id text not null,
 local_reference text,
 amount_minor bigint not null check(amount_minor>=0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 provider_status text not null,
 local_status text not null,
 result text not null check(result in ('matched','amount_mismatch','currency_mismatch','missing_local','missing_provider','status_mismatch','pending_review')),
 idempotency_key text not null unique,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 unique(provider,provider_event_id)
);

create table if not exists public.fresh_refund_requests (
 id uuid primary key default gen_random_uuid(),
 requester_id uuid not null references auth.users(id) on delete restrict,
 payment_reference text not null,
 amount_minor bigint not null check(amount_minor>0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 reason text not null,
 status text not null check(status in ('requested','eligible','submitted_to_provider','refunded','rejected','failed')),
 provider_refund_id text,
 metadata jsonb not null default '{}'::jsonb,
 idempotency_key text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(requester_id,idempotency_key)
);

create table if not exists public.fresh_payout_requests (
 id uuid primary key default gen_random_uuid(),
 payee_id uuid not null references auth.users(id) on delete restrict,
 amount_minor bigint not null check(amount_minor>0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 status text not null check(status in ('requested','eligible','held','submitted','paid','rejected','failed')),
 provider_payout_id text,
 eligibility_snapshot jsonb not null default '{}'::jsonb,
 idempotency_key text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(payee_id,idempotency_key)
);

create or replace function public.request_fresh_refund(
 p_user_id uuid,p_payment_reference text,p_amount_minor bigint,p_currency text,p_reason text,p_idempotency_key text,p_window_days integer
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $refund_request$
declare payment_row public.fresh_commerce_payments%rowtype; pending_minor bigint; remaining_minor bigint; within_window boolean; eligible boolean; new_status text; refund_id uuid;
begin
 if p_amount_minor<=0 or p_window_days<1 then raise exception 'Invalid refund amount or policy window'; end if;
 select * into payment_row from public.fresh_commerce_payments where owner_id=p_user_id and provider_payment_id=p_payment_reference for update;
 if not found or payment_row.verified is not true or payment_row.status not in ('paid','settled','partially_refunded') then raise exception 'Verified payment not found for this account'; end if;
 if payment_row.currency<>p_currency then raise exception 'Refund currency differs from original payment'; end if;
 select coalesce(sum(amount_minor),0) into pending_minor from public.fresh_refund_requests
 where requester_id=p_user_id and payment_reference=p_payment_reference and status in ('requested','eligible','submitted_to_provider');
 remaining_minor:=payment_row.amount_minor-payment_row.refunded_minor-pending_minor;
 if p_amount_minor>remaining_minor then raise exception 'Requested refund exceeds remaining refundable amount'; end if;
 within_window:=payment_row.paid_at is not null and now()<=payment_row.paid_at+make_interval(days=>p_window_days);
 eligible:=payment_row.status in ('paid','settled','partially_refunded') and within_window;
 new_status:=case when eligible then 'eligible' else 'requested' end;
 insert into public.fresh_refund_requests(requester_id,payment_reference,amount_minor,currency,reason,status,metadata,idempotency_key)
 values(p_user_id,p_payment_reference,p_amount_minor,p_currency,left(p_reason,1000),new_status,
 jsonb_build_object('withinPolicyWindow',within_window,'paymentStatus',payment_row.status,'maximumRefundMinor',remaining_minor),p_idempotency_key)
 returning id into refund_id;
 return jsonb_build_object('id',refund_id,'status',new_status,'eligible',eligible,'maximumRefundMinor',remaining_minor);
end;
$refund_request$;
revoke all on function public.request_fresh_refund(uuid,text,bigint,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.request_fresh_refund(uuid,text,bigint,text,text,text,integer) to service_role;

create or replace function public.settle_fresh_refund(p_refund_request_id uuid,p_provider_refund_id text,p_amount_minor bigint,p_currency text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $refund_settle$
declare refund_row public.fresh_refund_requests%rowtype; payment_row public.fresh_commerce_payments%rowtype; new_refunded bigint; new_status text;
begin
 select * into refund_row from public.fresh_refund_requests where id=p_refund_request_id for update;
 if not found or refund_row.status not in ('eligible','submitted_to_provider') then raise exception 'Refund request is not eligible for settlement'; end if;
 if refund_row.amount_minor<>p_amount_minor or refund_row.currency<>p_currency then raise exception 'Provider refund amount or currency does not match the approved refund'; end if;
 select * into payment_row from public.fresh_commerce_payments where owner_id=refund_row.requester_id and provider_payment_id=refund_row.payment_reference for update;
 if not found or payment_row.verified is not true then raise exception 'Original verified payment was not found'; end if;
 new_refunded:=payment_row.refunded_minor+refund_row.amount_minor;
 if new_refunded>payment_row.amount_minor then raise exception 'Refund exceeds original payment'; end if;
 new_status:=case when new_refunded=payment_row.amount_minor then 'refunded' else 'partially_refunded' end;
 update public.fresh_commerce_payments set refunded_minor=new_refunded,status=new_status where id=payment_row.id;
 update public.fresh_refund_requests set status='refunded',provider_refund_id=p_provider_refund_id,updated_at=now() where id=refund_row.id;
 return jsonb_build_object('refundRequestId',refund_row.id,'paymentStatus',new_status,'refundedMinor',new_refunded);
end;
$refund_settle$;
revoke all on function public.settle_fresh_refund(uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.settle_fresh_refund(uuid,text,bigint,text) to service_role;

create or replace function public.settle_fresh_payout(p_payout_request_id uuid,p_provider_payout_id text,p_amount_minor bigint,p_currency text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $payout_settle$
declare payout_row public.fresh_payout_requests%rowtype;
begin
 update public.fresh_payout_requests set status='paid',provider_payout_id=p_provider_payout_id,updated_at=now()
 where id=p_payout_request_id and status='submitted' and amount_minor=p_amount_minor and currency=p_currency returning * into payout_row;
 if not found then raise exception 'Payout request is not submitted or provider amount/currency does not match'; end if;
 return jsonb_build_object('payoutRequestId',payout_row.id,'status',payout_row.status,'amountMinor',payout_row.amount_minor,'currency',payout_row.currency);
end;
$payout_settle$;
revoke all on function public.settle_fresh_payout(uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.settle_fresh_payout(uuid,text,bigint,text) to service_role;

create or replace function public.record_fresh_bandwidth_usage(
 p_owner_id uuid,p_node_id text,p_provider_id text,p_event_id text,p_bytes bigint,p_service_class text,p_consent_version text,p_occurred_at timestamptz
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $bandwidth_usage$
declare node_row public.fresh_bandwidth_nodes%rowtype; existing public.fresh_commerce_usage_events%rowtype; used_bytes bigint; inserted public.fresh_commerce_usage_events%rowtype;
begin
 if p_bytes<=0 or p_service_class not in ('managed-cdn','approved-api-egress','managed-edge-cache') then raise exception 'Invalid bandwidth usage measurement'; end if;
 if p_occurred_at<date_trunc('month',now()) or p_occurred_at>now()+interval '5 minutes' then raise exception 'Usage timestamp is outside the current metering window'; end if;
 select * into node_row from public.fresh_bandwidth_nodes where owner_id=p_owner_id and node_id=p_node_id and provider_id=p_provider_id for update;
 if not found or node_row.status<>'active' or node_row.revoked_at is not null or node_row.consent_version<>p_consent_version then raise exception 'Active matching bandwidth consent is required'; end if;
 if not exists(select 1 from public.fresh_partner_connections pc where pc.owner_id=p_owner_id and pc.provider=p_provider_id and pc.service_kind in ('connectivity','bandwidth') and pc.status='active') then raise exception 'Verified active connectivity partner is required before bandwidth relay usage can be recorded'; end if;
 select * into existing from public.fresh_commerce_usage_events where idempotency_key=p_event_id;
 if found then
  if existing.owner_id<>p_owner_id or existing.source_provider<>p_provider_id or existing.source_event_id<>p_event_id or existing.quantity<>p_bytes or existing.metadata->>'nodeId' is distinct from p_node_id then raise exception 'Bandwidth usage idempotency conflict'; end if;
  return to_jsonb(existing);
 end if;
 select coalesce(sum(quantity),0) into used_bytes from public.fresh_commerce_usage_events
 where owner_id=p_owner_id and service_kind='connectivity' and metadata->>'nodeId'=p_node_id
 and occurred_at>=date_trunc('month',p_occurred_at) and occurred_at<date_trunc('month',p_occurred_at)+interval '1 month'
 and status in ('measured','rated','invoiced','paid','settled');
 if used_bytes+p_bytes>node_row.monthly_cap_bytes then raise exception 'Monthly consented bandwidth cap exceeded'; end if;
 insert into public.fresh_commerce_usage_events(owner_id,service_kind,source_provider,source_event_id,quantity,unit,status,occurred_at,idempotency_key,metadata)
 values(p_owner_id,'connectivity',p_provider_id,p_event_id,p_bytes,'byte','measured',p_occurred_at,p_event_id,jsonb_build_object('nodeId',p_node_id,'serviceClass',p_service_class,'consentVersion',p_consent_version))
 returning * into inserted;
 return to_jsonb(inserted);
end;
$bandwidth_usage$;
revoke all on function public.record_fresh_bandwidth_usage(uuid,text,text,text,bigint,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.record_fresh_bandwidth_usage(uuid,text,text,text,bigint,text,text,timestamptz) to service_role;

create or replace function public.record_fresh_bandwidth_revenue(
 p_usage_event_id uuid,p_event_id text,p_gross_minor bigint,p_contributor_bps integer,p_platform_bps integer,p_partner_bps integer,p_currency text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $bandwidth_revenue$
declare usage_row public.fresh_commerce_usage_events%rowtype; existing public.fresh_bandwidth_contributor_earnings%rowtype; node_id_value text; contributor_minor bigint; platform_minor bigint; partner_minor bigint; remainder_minor bigint; earning_id uuid;
begin
 if p_gross_minor<0 or p_contributor_bps<0 or p_platform_bps<0 or p_partner_bps<0 or p_contributor_bps+p_platform_bps+p_partner_bps>10000 or p_currency !~ '^[A-Z]{3}$' then raise exception 'Invalid bandwidth revenue allocation'; end if;
 select * into usage_row from public.fresh_commerce_usage_events where id=p_usage_event_id and service_kind='connectivity' for update;
 if not found then raise exception 'Bandwidth usage event not found'; end if;
 select * into existing from public.fresh_bandwidth_contributor_earnings where usage_event_id=p_usage_event_id;
 if found then
  if existing.gross_minor<>p_gross_minor or existing.contributor_bps<>p_contributor_bps or existing.platform_bps<>p_platform_bps or existing.partner_bps<>p_partner_bps or existing.currency<>p_currency then raise exception 'Bandwidth revenue idempotency conflict'; end if;
  return jsonb_build_object('earningId',existing.id,'contributorMinor',existing.contributor_minor,'platformMinor',existing.platform_minor,'partnerMinor',existing.partner_minor,'remainderMinor',existing.remainder_minor,'currency',existing.currency,'status',existing.status);
 end if;
 if usage_row.status<>'measured' then raise exception 'Only measured, unrated usage can be revenue-rated'; end if;
 node_id_value:=usage_row.metadata->>'nodeId';
 if node_id_value is null then raise exception 'Bandwidth usage is missing node provenance'; end if;
 contributor_minor:=floor(p_gross_minor::numeric*p_contributor_bps/10000);
 platform_minor:=floor(p_gross_minor::numeric*p_platform_bps/10000);
 partner_minor:=floor(p_gross_minor::numeric*p_partner_bps/10000);
 remainder_minor:=p_gross_minor-contributor_minor-platform_minor-partner_minor;
 insert into public.fresh_bandwidth_contributor_earnings(owner_id,node_id,usage_event_id,gross_minor,contributor_bps,contributor_minor,platform_bps,platform_minor,partner_bps,partner_minor,remainder_minor,currency,status,idempotency_key)
 values(usage_row.owner_id,node_id_value,usage_row.id,p_gross_minor,p_contributor_bps,contributor_minor,p_platform_bps,platform_minor,p_partner_bps,partner_minor,remainder_minor,p_currency,'earned',p_event_id)
 returning id into earning_id;
 update public.fresh_commerce_usage_events set amount_minor=p_gross_minor,currency=p_currency,status='rated' where id=usage_row.id;
 return jsonb_build_object('earningId',earning_id,'contributorMinor',contributor_minor,'platformMinor',platform_minor,'partnerMinor',partner_minor,'remainderMinor',remainder_minor,'currency',p_currency,'status','earned');
end;
$bandwidth_revenue$;
revoke all on function public.record_fresh_bandwidth_revenue(uuid,text,bigint,integer,integer,integer,text) from public,anon,authenticated;
grant execute on function public.record_fresh_bandwidth_revenue(uuid,text,bigint,integer,integer,integer,text) to service_role;

create index if not exists fresh_subscriptions_owner_status_idx on public.fresh_commerce_subscriptions(owner_id,status);
create index if not exists fresh_usage_owner_time_idx on public.fresh_commerce_usage_events(owner_id,occurred_at desc);
create index if not exists fresh_creator_earnings_status_idx on public.fresh_creator_earnings(creator_id,status);
create index if not exists fresh_commissions_seller_status_idx on public.fresh_commission_entries(seller_id,status);
create index if not exists fresh_bandwidth_nodes_owner_status_idx on public.fresh_bandwidth_nodes(owner_id,status);
create index if not exists fresh_bandwidth_earnings_owner_status_idx on public.fresh_bandwidth_contributor_earnings(owner_id,status);
create index if not exists fresh_payments_owner_status_idx on public.fresh_commerce_payments(owner_id,status);
create index if not exists fresh_refunds_requester_status_idx on public.fresh_refund_requests(requester_id,status);
create index if not exists fresh_payouts_payee_status_idx on public.fresh_payout_requests(payee_id,status);

do $rls$
declare t text;
begin
 foreach t in array array[
  'fresh_action_approval_nonces','fresh_action_previews','fresh_commerce_plans','fresh_commerce_invoices',
  'fresh_commerce_subscriptions','fresh_commerce_payments','fresh_commission_entries','fresh_creator_earnings',
  'fresh_partner_connections','fresh_commerce_usage_events','fresh_bandwidth_nodes','fresh_bandwidth_contributor_earnings',
  'fresh_payment_reconciliation','fresh_refund_requests','fresh_payout_requests'
 ] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon,authenticated,public',t);
  execute format('grant all on public.%I to service_role',t);
 end loop;
end;
$rls$;
