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

-- Provider-signed invoice/payment lifecycle. A checkout or usage quote is never
-- promoted to paid/settled without a matching provider event and local records.
create or replace function public.fresh_process_invoice_payment_webhook(
 p_provider_event_id text,
 p_provider_id text,
 p_event_type text,
 p_invoice_id uuid,
 p_provider_payment_id text,
 p_amount_minor bigint,
 p_currency text,
 p_external_reference text,
 p_refund_id uuid,
 p_raw_digest text
) returns jsonb
language plpgsql
security definer
set search_path=pg_catalog,public
as $fresh_invoice_webhook$
declare
 v_invoice public.fresh_commerce_invoices%rowtype;
 v_payment public.fresh_commerce_payments%rowtype;
 v_refund public.fresh_refund_requests%rowtype;
 v_owner uuid;
 v_count integer;
begin
 if p_provider_event_id is null or length(p_provider_event_id)<1 or p_provider_id is null
    or p_provider_payment_id is null or p_amount_minor<0 or p_currency !~ '^[A-Z]{3}$'
    or p_raw_digest !~ '^[a-f0-9]{64}$' then
  raise exception 'Invalid provider invoice event fields';
 end if;

 select * into v_invoice from public.fresh_commerce_invoices
  where id=p_invoice_id for update;
 if found then v_owner:=v_invoice.buyer_id; end if;

 insert into public.fresh_commerce_provider_events(provider_event_id,owner_id,event_id,provider_id,event_type,raw_digest,status)
 values(p_provider_event_id,v_owner,coalesce(p_invoice_id::text,'missing-invoice'),p_provider_id,p_event_type,p_raw_digest,'received')
 on conflict(provider_event_id) do nothing;
 get diagnostics v_count=row_count;
 if v_count=0 then return jsonb_build_object('status','duplicate'); end if;

 if v_owner is null then
  update public.fresh_commerce_provider_events set status='review_required' where provider_event_id=p_provider_event_id;
  insert into public.fresh_payment_reconciliation(provider,provider_event_id,local_reference,amount_minor,currency,provider_status,local_status,result,idempotency_key,details)
  values(p_provider_id,p_provider_event_id,p_invoice_id::text,p_amount_minor,p_currency,p_event_type,'missing_invoice','missing_local',p_provider_event_id,jsonb_build_object('rawDigest',p_raw_digest))
  on conflict(provider,provider_event_id) do nothing;
  return jsonb_build_object('status','review_required','reason','invoice not found');
 end if;

 select * into v_payment from public.fresh_commerce_payments
  where provider=p_provider_id and provider_payment_id=p_provider_payment_id
    and invoice_id=p_invoice_id and owner_id=v_owner for update;
 if not found then
  update public.fresh_commerce_provider_events set status='review_required' where provider_event_id=p_provider_event_id;
  insert into public.fresh_payment_reconciliation(provider,provider_event_id,local_reference,amount_minor,currency,provider_status,local_status,result,idempotency_key,details)
  values(p_provider_id,p_provider_event_id,p_provider_payment_id,p_amount_minor,p_currency,p_event_type,'missing_payment','missing_local',p_provider_event_id,jsonb_build_object('invoiceId',p_invoice_id,'rawDigest',p_raw_digest))
  on conflict(provider,provider_event_id) do nothing;
  return jsonb_build_object('status','review_required','reason','matching local payment not found');
 end if;

 if v_invoice.amount_minor<>p_amount_minor or v_payment.amount_minor<>p_amount_minor then
  update public.fresh_commerce_provider_events set status='review_required' where provider_event_id=p_provider_event_id;
  insert into public.fresh_payment_reconciliation(provider,provider_event_id,local_reference,amount_minor,currency,provider_status,local_status,result,idempotency_key,details)
  values(p_provider_id,p_provider_event_id,p_provider_payment_id,p_amount_minor,p_currency,p_event_type,v_payment.status,'amount_mismatch',p_provider_event_id,
   jsonb_build_object('invoiceAmountMinor',v_invoice.amount_minor,'paymentAmountMinor',v_payment.amount_minor,'rawDigest',p_raw_digest))
  on conflict(provider,provider_event_id) do nothing;
  return jsonb_build_object('status','review_required','reason','provider amount does not match invoice and payment');
 end if;
 if v_invoice.currency<>p_currency or v_payment.currency<>p_currency then
  update public.fresh_commerce_provider_events set status='review_required' where provider_event_id=p_provider_event_id;
  insert into public.fresh_payment_reconciliation(provider,provider_event_id,local_reference,amount_minor,currency,provider_status,local_status,result,idempotency_key,details)
  values(p_provider_id,p_provider_event_id,p_provider_payment_id,p_amount_minor,p_currency,p_event_type,v_payment.status,'currency_mismatch',p_provider_event_id,
   jsonb_build_object('invoiceCurrency',v_invoice.currency,'paymentCurrency',v_payment.currency,'rawDigest',p_raw_digest))
  on conflict(provider,provider_event_id) do nothing;
  return jsonb_build_object('status','review_required','reason','provider currency does not match invoice and payment');
 end if;

 if p_event_type='invoice.paid' then
  if v_invoice.status='issued' and v_payment.status='pending' then
   update public.fresh_commerce_payments set status='paid',verified=true,paid_at=coalesce(p_external_reference::timestamptz,now())
    where id=v_payment.id;
   update public.fresh_commerce_invoices set status='paid',verified=true,paid_at=now(),updated_at=now()
    where id=v_invoice.id;
  elsif v_invoice.status not in ('paid','partially_refunded','refunded') or v_payment.status not in ('paid','settled','partially_refunded','refunded') or v_payment.verified is not true then
   update public.fresh_commerce_provider_events set status='review_required' where provider_event_id=p_provider_event_id;
   return jsonb_build_object('status','review_required','reason','invalid invoice paid state transition');
  end if;
 elsif p_event_type='settlement.completed' then
  if v_invoice.verified is not true or v_invoice.status not in ('paid','partially_refunded','refunded')
     or v_payment.verified is not true or v_payment.status not in ('paid','settled','partially_refunded','refunded') then
   update public.fresh_commerce_provider_events set status='review_required' where provider_event_id=p_provider_event_id;
   return jsonb_build_object('status','review_required','reason','settlement requires a verified paid invoice and payment');
  end if;
  update public.fresh_commerce_payments set status=case when refunded_minor>0 then status else 'settled' end,settled_at=coalesce(settled_at,now())
   where id=v_payment.id;
 elsif p_event_type='refund.completed' then
  if p_refund_id is null then
   update public.fresh_commerce_provider_events set status='review_required' where provider_event_id=p_provider_event_id;
   return jsonb_build_object('status','review_required','reason','refund request id is required');
  end if;
  select * into v_refund from public.fresh_refund_requests
   where id=p_refund_id and requester_id=v_owner and payment_reference=p_provider_payment_id
     and status='submitted_to_provider' for update;
  if not found or v_refund.amount_minor<>p_amount_minor or v_refund.currency<>p_currency then
   update public.fresh_commerce_provider_events set status='review_required' where provider_event_id=p_provider_event_id;
   return jsonb_build_object('status','review_required','reason','provider refund does not match submitted local refund');
  end if;
  if v_payment.refunded_minor+v_refund.amount_minor>v_payment.amount_minor then
   update public.fresh_commerce_provider_events set status='review_required' where provider_event_id=p_provider_event_id;
   return jsonb_build_object('status','review_required','reason','refund exceeds remaining refundable amount');
  end if;
  update public.fresh_refund_requests set status='refunded',provider_refund_id=p_external_reference,updated_at=now() where id=v_refund.id;
  update public.fresh_commerce_payments set refunded_minor=refunded_minor+v_refund.amount_minor,
    status=case when refunded_minor+v_refund.amount_minor>=amount_minor then 'refunded' else 'partially_refunded' end
    where id=v_payment.id;
  update public.fresh_commerce_invoices set status=case when v_payment.refunded_minor+v_refund.amount_minor>=v_payment.amount_minor then 'refunded' else 'partially_refunded' end,updated_at=now()
    where id=v_invoice.id;
 else
  update public.fresh_commerce_provider_events set status='review_required' where provider_event_id=p_provider_event_id;
  return jsonb_build_object('status','review_required','reason','unsupported provider event type');
 end if;

 update public.fresh_commerce_provider_events set status='processed' where provider_event_id=p_provider_event_id;
 return jsonb_build_object('status','processed','invoiceId',p_invoice_id,'paymentId',v_payment.id,'eventType',p_event_type);
end;
$fresh_invoice_webhook$;

revoke all on function public.fresh_process_invoice_payment_webhook(text,text,text,uuid,text,bigint,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.fresh_process_invoice_payment_webhook(text,text,text,uuid,text,bigint,text,text,uuid,text) to service_role;
