-- Shared plan/subscription compatibility foundation for the canonical commerce migration.
-- Feature branch only. Not applied to production.
create table if not exists public.fresh_commerce_plans (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 plan_key text,
 product_kind text check(product_kind in ('subscription','api_usage','bandwidth','connectivity','storage')),
 plan_kind text check(plan_kind in ('subscription','api_usage','bandwidth')),
 name text not null,
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 price_minor bigint not null check(price_minor>=0),
 interval_unit text check(interval_unit in ('day','week','month','year')),
 included_requests bigint not null default 0 check(included_requests>=0),
 included_bytes bigint not null default 0 check(included_bytes>=0),
 price_minor_per_1000_requests bigint check(price_minor_per_1000_requests>=0),
 validity_days integer check(validity_days>0),
 status text not null default 'draft' check(status in ('draft','active','archived')),
 active boolean not null default false,
 idempotency_key text,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(owner_id,plan_key),
 unique(owner_id,idempotency_key)
);

create table if not exists public.fresh_commerce_subscriptions (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 plan_id uuid not null references public.fresh_commerce_plans(id),
 status text not null default 'pending_payment' check(status in ('pending_payment','active','past_due','cancelled','expired')),
 payment_status text not null default 'unpaid' check(payment_status in ('unpaid','paid','settled','failed','refunded')),
 idempotency_key text not null unique,
 current_period_start timestamptz,
 current_period_end timestamptz,
 period_start timestamptz,
 period_end timestamptz,
 provider_reference text,
 provider_subscription_id text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
