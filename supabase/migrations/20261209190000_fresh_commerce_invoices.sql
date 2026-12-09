-- Fresh Tech invoice records connect issued commercial obligations to verified provider payments.
-- Feature branch only: this migration has NOT been applied to production.
create table if not exists public.fresh_commerce_invoices (
 id uuid primary key default gen_random_uuid(),
 seller_id uuid not null references auth.users(id) on delete restrict,
 buyer_id uuid not null references auth.users(id) on delete restrict,
 amount_minor bigint not null check(amount_minor>0),
 currency char(3) not null check(currency ~ '^[A-Z]{3}$'),
 description text not null,
 status text not null check(status in ('draft','issued','paid','partially_refunded','refunded','void')),
 verified boolean not null default false,
 due_at timestamptz,
 paid_at timestamptz,
 idempotency_key text not null unique,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.fresh_commerce_payments add column if not exists invoice_id uuid references public.fresh_commerce_invoices(id);
alter table public.fresh_commerce_payments add column if not exists verified boolean not null default false;
alter table public.fresh_commerce_subscriptions add column if not exists invoice_id uuid references public.fresh_commerce_invoices(id);
alter table public.fresh_commerce_subscriptions add column if not exists last_paid_invoice_id uuid references public.fresh_commerce_invoices(id);
create index if not exists fresh_commerce_invoices_seller_status_idx on public.fresh_commerce_invoices(seller_id,status);
create index if not exists fresh_commerce_invoices_buyer_status_idx on public.fresh_commerce_invoices(buyer_id,status);
create index if not exists fresh_commerce_payments_invoice_idx on public.fresh_commerce_payments(invoice_id,status);
alter table public.fresh_commerce_invoices enable row level security;
revoke all on public.fresh_commerce_invoices from anon,authenticated;
grant select,insert,update,delete on public.fresh_commerce_invoices to service_role;
