import { createClient } from "@supabase/supabase-js";
import { createVercelNodeHandler } from "../src/server/vercelNodeAdapter.js";
import { quoteFreshSellerCommission,createFreshCreatorEarning,activateFreshSubscription,reconcileFreshPayment } from "../src/core/business/freshCommerceEngine.mjs";
import { verifyFreshCommerceEventSignature } from "../src/core/revenue/freshCommerceEventSecurity.mjs";
import { validateFreshBandwidthRelayUsage, calculateFreshBandwidthContributorShare } from "../src/core/revenue/freshBandwidthNetwork.mjs";
const json=(v:unknown,s=200)=>Response.json(v,{status:s,headers:{"cache-control":"no-store"}});
function env(n:string){const v=process.env[n];if(!v)throw new Error("Missing server environment variable: "+n);return v;}
function admin(){return createClient(env("VITE_SUPABASE_URL"),process.env.SUPABASE_SECRET_KEY_FRESHWEBLITE||env("SUPABASE_SECRET_KEY"),{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});}
function validEventId(v:unknown):v is string{return typeof v==="string"&&v.length>=8&&v.length<=128&&/^[A-Za-z0-9._:-]+$/.test(v);}
export async function POST(req:Request):Promise<Response>{
 const raw=await req.text();if(Buffer.byteLength(raw,"utf8")>32*1024)return json({error:"Event payload exceeds 32 KB."},413);
 let event:any;try{event=JSON.parse(raw);}catch{return json({error:"Invalid event JSON."},400);}
 if(!event||typeof event!=="object"||!validEventId(event.eventId)||typeof event.type!=="string")return json({error:"eventId and event type are required."},400);
 const providerEvents=new Set(["payment.paid","payment.settled","subscription.payment.settled","marketplace_order.paid","creator_revenue.paid","refund.settled","payout.settled","payment.reconciled"]);
 if(providerEvents.has(event.type)){
  const provider=typeof event.provider==="string"?event.provider:"";
  if(!/^[A-Za-z0-9_-]{2,64}$/.test(provider))return json({error:"A valid provider ID is required for provider events."},400);
  const secretName="FRESH_COMMERCE_WEBHOOK_SECRET_"+provider.toUpperCase().replace(/[^A-Z0-9]/g,"_");
  const providerSecret=process.env[secretName]||(process.env.FRESH_PAYMENT_PROVIDER_ID===provider?process.env.FRESH_PAYMENT_PROVIDER_WEBHOOK_SECRET:undefined);
  if(!providerSecret||providerSecret.length<32||!verifyFreshCommerceEventSignature({rawBody:raw,signature:req.headers.get("x-fresh-commerce-signature")??"",secret:providerSecret}))return json({error:"Provider-specific webhook signature is missing or invalid."},401);
 }else{
  const secret=process.env.FRESH_COMMERCE_EVENT_SECRET;
  if(!secret||secret.length<32||!verifyFreshCommerceEventSignature({rawBody:raw,signature:req.headers.get("x-fresh-event-signature")??"",secret}))return json({error:"Trusted commerce event signature is missing or invalid."},401);
 }
 let db;try{db=admin();}catch{return json({error:"Commerce event storage is not configured."},503);}
 try{
  if(event.type==="bandwidth.relay.usage"){
   if(!event.ownerId||!event.nodeId||!event.providerId||!validEventId(event.eventId)||!Number.isSafeInteger(event.bytes)||event.bytes<=0||!event.serviceClass||!event.consentVersion||!event.occurredAt)return json({error:"Owner, node, provider, event ID, bytes, service class, consent version and occurredAt are required."},400);
   const found=await db.from("fresh_bandwidth_nodes").select("owner_id,node_id,provider_id,region_code,monthly_cap_bytes,consent_version,status,revoked_at").eq("owner_id",event.ownerId).eq("node_id",event.nodeId).eq("provider_id",event.providerId).eq("status","active").maybeSingle();
   if(found.error)throw found.error;if(!found.data)return json({error:"No active opted-in relay node matches this usage event."},403);
   const node={ownerId:found.data.owner_id,nodeId:found.data.node_id,providerId:found.data.provider_id,regionCode:found.data.region_code,monthlyCapBytes:Number(found.data.monthly_cap_bytes),consentVersion:found.data.consent_version,status:found.data.status,revokedAt:found.data.revoked_at};
   validateFreshBandwidthRelayUsage({node,bytes:event.bytes,serviceClass:event.serviceClass,monthlyUsedBytes:0,occurredAt:event.occurredAt});
   const r=await db.rpc("record_fresh_bandwidth_usage",{p_owner_id:event.ownerId,p_node_id:event.nodeId,p_provider_id:event.providerId,p_event_id:event.eventId,p_bytes:event.bytes,p_service_class:event.serviceClass,p_consent_version:event.consentVersion,p_occurred_at:event.occurredAt});
   if(r.error)throw r.error;return json({ok:true,usage:r.data});
  }
  if(event.type==="bandwidth.relay.revenue.earned"){
   if(!validEventId(event.usageEventId)||!Number.isSafeInteger(event.grossMinor)||!Number.isSafeInteger(event.contributorBps)||!Number.isSafeInteger(event.platformBps)||!Number.isSafeInteger(event.partnerBps)||typeof event.currency!=="string")return json({error:"Usage event, gross amount, revenue shares and currency are required."},400);
   const split=calculateFreshBandwidthContributorShare({grossMinor:event.grossMinor,contributorBps:event.contributorBps,platformBps:event.platformBps,partnerBps:event.partnerBps,currency:event.currency});
   const r=await db.rpc("record_fresh_bandwidth_revenue",{p_usage_event_id:event.usageEventId,p_event_id:event.eventId,p_gross_minor:event.grossMinor,p_contributor_bps:event.contributorBps,p_platform_bps:event.platformBps,p_partner_bps:event.partnerBps,p_currency:event.currency});
   if(r.error)throw r.error;return json({ok:true,allocation:split,earning:r.data});
  }
  if(event.type==="payment.paid"){
   if(!event.ownerId||!event.invoiceId||!event.provider||!event.providerPaymentId||!Number.isSafeInteger(event.amountMinor)||event.amountMinor<=0||typeof event.currency!=="string"||!/^[A-Z]{3}$/.test(event.currency)||typeof event.paidAt!=="string"||!Number.isFinite(Date.parse(event.paidAt)))return json({error:"Owner, invoice, provider, payment reference, positive amount, currency and paidAt are required."},400);
   const invoice=await db.from("fresh_commerce_invoices").select("id,buyer_id,amount_minor,currency,status,verified").eq("id",event.invoiceId).eq("buyer_id",event.ownerId).maybeSingle();
   if(invoice.error)throw invoice.error;
   if(!invoice.data||Number(invoice.data.amount_minor)!==event.amountMinor||invoice.data.currency!==event.currency)return json({error:"Payment must exactly match the invoice owned by this buyer."},403);
   if(invoice.data.status==="paid"&&invoice.data.verified===true){
    const existing=await db.from("fresh_commerce_payments").select("owner_id,invoice_id,amount_minor,currency,status").eq("provider",event.provider).eq("provider_payment_id",event.providerPaymentId).maybeSingle();
    if(existing.error)throw existing.error;
    if(existing.data&&existing.data.owner_id===event.ownerId&&existing.data.invoice_id===event.invoiceId&&Number(existing.data.amount_minor)===event.amountMinor&&existing.data.currency===event.currency&&["paid","settled","partially_refunded","refunded","disputed"].includes(existing.data.status)){
     const usagePaid=await db.from("fresh_commerce_usage_events").update({status:"paid"}).eq("invoice_id",event.invoiceId).eq("status","invoiced");
     if(usagePaid.error)throw usagePaid.error;
     return json({ok:true,recorded:false,replayed:true,kind:event.type,status:"paid",invoiceId:event.invoiceId});
    }
    return json({error:"Invoice already has a verified payment; a different payment reference cannot be accepted."},409);
   }
   if(invoice.data.status!=="issued"||invoice.data.verified!==false)return json({error:"Invoice is not eligible for a new payment."},409);
   const r=await db.from("fresh_commerce_payments").insert({owner_id:event.ownerId,provider:event.provider,provider_payment_id:event.providerPaymentId,invoice_id:event.invoiceId,amount_minor:event.amountMinor,currency:event.currency,status:"paid",verified:true,paid_at:event.paidAt,idempotency_key:event.eventId,metadata:event.metadata??{}});
   if(r.error&&r.error.code!=="23505")throw r.error;
   if(r.error?.code==="23505"){
    const existing=await db.from("fresh_commerce_payments").select("owner_id,invoice_id,amount_minor,currency,status").eq("provider",event.provider).eq("provider_payment_id",event.providerPaymentId).maybeSingle();
    if(existing.error)throw existing.error;
    if(!existing.data||existing.data.owner_id!==event.ownerId||existing.data.invoice_id!==event.invoiceId||Number(existing.data.amount_minor)!==event.amountMinor||existing.data.currency!==event.currency)return json({error:"Duplicate payment event conflicts with the original payment record."},409);
   }
   const updated=await db.from("fresh_commerce_invoices").update({status:"paid",verified:true,paid_at:event.paidAt,updated_at:new Date().toISOString()}).eq("id",event.invoiceId).eq("status","issued").select("id").maybeSingle();
   if(updated.error)throw updated.error;
   if(!updated.data){const current=await db.from("fresh_commerce_invoices").select("status,verified").eq("id",event.invoiceId).maybeSingle();if(current.error)throw current.error;if(current.data?.status!=="paid"||current.data?.verified!==true)return json({error:"Invoice state changed before payment confirmation."},409);}
   const usagePaid=await db.from("fresh_commerce_usage_events").update({status:"paid"}).eq("invoice_id",event.invoiceId).eq("status","invoiced");
   if(usagePaid.error)throw usagePaid.error;
   return json({ok:true,recorded:!r.error,kind:event.type,status:"paid",invoiceId:event.invoiceId});
  }
  if(event.type==="payment.settled"){
   if(!event.provider||!event.providerPaymentId||!event.settledAt||!Number.isFinite(Date.parse(event.settledAt))||!Number.isSafeInteger(event.amountMinor)||event.amountMinor<0||typeof event.currency!=="string"||!/^[A-Z]{3}$/.test(event.currency))return json({error:"Provider, payment reference, settlement time, exact amount and currency are required."},400);
   const payment=await db.from("fresh_commerce_payments").select("id,invoice_id,amount_minor,currency,status,verified").eq("provider",event.provider).eq("provider_payment_id",event.providerPaymentId).maybeSingle();
   if(payment.error)throw payment.error;
   if(!payment.data||Number(payment.data.amount_minor)!==event.amountMinor||payment.data.currency!==event.currency)return json({error:"Provider settlement does not match the original payment amount and currency."},409);
   if(payment.data.status==="settled"&&payment.data.verified===true){const usageSettled=await db.from("fresh_commerce_usage_events").update({status:"settled"}).eq("invoice_id",payment.data.invoice_id).eq("status","paid");if(usageSettled.error)throw usageSettled.error;return json({ok:true,status:"settled",invoiceId:payment.data.invoice_id,replayed:true});}
   if(payment.data.status!=="paid")return json({error:"Only a previously verified paid payment can be settled."},409);
   const r=await db.from("fresh_commerce_payments").update({status:"settled",verified:true,settled_at:event.settledAt}).eq("id",payment.data.id).eq("status","paid").eq("amount_minor",event.amountMinor).eq("currency",event.currency).select("id,invoice_id").maybeSingle();
   if(r.error)throw r.error;if(!r.data)return json({error:"Payment state changed before settlement was recorded."},409);
   const usageSettled=await db.from("fresh_commerce_usage_events").update({status:"settled"}).eq("invoice_id",r.data.invoice_id).eq("status","paid");
   if(usageSettled.error)throw usageSettled.error;
   return json({ok:true,status:"settled",invoiceId:r.data.invoice_id});
  }
  if(event.type==="subscription.payment.settled"){
   if(!validEventId(event.subscriptionId)||!event.provider||!event.providerPaymentId)return json({error:"Subscription ID, provider and settled payment reference are required."},400);
   const subscription=await db.from("fresh_commerce_subscriptions").select("id,owner_id,plan_id,invoice_id,last_paid_invoice_id,status").eq("id",event.subscriptionId).maybeSingle();
   if(subscription.error)throw subscription.error;if(!subscription.data||!subscription.data.invoice_id)return json({error:"Subscription with an issued invoice not found."},404);if(!["pending_payment","active"].includes(subscription.data.status))return json({error:"Subscription is not eligible for payment activation."},409);
   const [plan,payment,invoice]=await Promise.all([
    db.from("fresh_commerce_plans").select("plan_kind,price_minor,currency,interval_unit,metadata").eq("id",subscription.data.plan_id).maybeSingle(),
    db.from("fresh_commerce_payments").select("id,invoice_id,amount_minor,currency,status,verified,owner_id,provider,settled_at").eq("provider_payment_id",event.providerPaymentId).maybeSingle(),
    db.from("fresh_commerce_invoices").select("id,buyer_id,amount_minor,currency,status,verified").eq("id",subscription.data.invoice_id).maybeSingle()
   ]);
   if(plan.error)throw plan.error;if(payment.error)throw payment.error;if(invoice.error)throw invoice.error;
   if(!plan.data||!payment.data||!invoice.data||payment.data.owner_id!==subscription.data.owner_id||payment.data.provider!==event.provider||payment.data.invoice_id!==invoice.data.id||payment.data.status!=="settled"||payment.data.verified!==true||Number(payment.data.amount_minor)!==Number(invoice.data.amount_minor)||payment.data.currency!==invoice.data.currency||Number(invoice.data.amount_minor)!==Number(plan.data.price_minor)||invoice.data.currency!==plan.data.currency)return json({error:"Subscription activation requires a verified settled payment matching the exact invoice and published plan amount/currency."},403);
   if(subscription.data.status==="active"&&subscription.data.last_paid_invoice_id===invoice.data.id)return json({ok:true,status:"active",replayed:true});
   if(subscription.data.status!=="pending_payment")return json({error:"Subscription state changed before activation."},409);
   const metadata=(plan.data as any).metadata??{};
   let activation:any;
   if(plan.data.plan_kind==="bandwidth"){
    const days=Number(metadata.validityDays);if(!Number.isSafeInteger(days)||days<1)return json({error:"Bandwidth package validity is missing or invalid."},403);
    const start=new Date(payment.data.settled_at);if(!Number.isFinite(start.getTime()))return json({error:"Payment settlement timestamp is invalid."},403);
    const end=new Date(start);end.setUTCDate(end.getUTCDate()+days);
    activation={currentPeriodStart:start.toISOString(),currentPeriodEnd:end.toISOString()};
   }else{
    activation=activateFreshSubscription(
     {id:subscription.data.id,userId:subscription.data.owner_id,amountMinor:Number(plan.data.price_minor),currency:plan.data.currency,interval:plan.data.interval_unit??metadata.intervalUnit,status:"pending_payment"},
     {id:invoice.data.id,userId:invoice.data.buyer_id,amountMinor:Number(invoice.data.amount_minor),currency:invoice.data.currency,status:invoice.data.status,verified:invoice.data.verified},
     {id:payment.data.id,invoiceId:payment.data.invoice_id,amountMinor:Number(payment.data.amount_minor),currency:payment.data.currency,status:payment.data.status,verified:payment.data.verified,settledAt:payment.data.settled_at}
    );
   }
   const r=await db.from("fresh_commerce_subscriptions").update({status:"active",period_start:activation.currentPeriodStart,period_end:activation.currentPeriodEnd,last_paid_invoice_id:invoice.data.id,provider_subscription_id:event.providerSubscriptionId??null,updated_at:new Date().toISOString()}).eq("id",event.subscriptionId).eq("status","pending_payment").select("id").maybeSingle();
   if(r.error)throw r.error;if(!r.data)return json({error:"Subscription state changed before activation."},409);return json({ok:true,status:"active",periodStart:activation.currentPeriodStart,periodEnd:activation.currentPeriodEnd});
  }
  if(event.type==="marketplace_order.paid"){
   if(!event.sellerId||!event.orderId||!event.invoiceId||!event.paymentReference||!event.buyerId||!Number.isSafeInteger(event.grossMinor)||!Number.isSafeInteger(event.commissionBps)||!event.currency)return json({error:"Seller, buyer, paid invoice, payment reference, order, gross amount, commission and currency are required."},400);
   const [invoice,payment]=await Promise.all([
    db.from("fresh_commerce_invoices").select("id,seller_id,buyer_id,amount_minor,currency,status,verified").eq("id",event.invoiceId).maybeSingle(),
    db.from("fresh_commerce_payments").select("invoice_id,owner_id,amount_minor,currency,status,provider").eq("provider_payment_id",event.paymentReference).maybeSingle()
   ]);
   if(invoice.error)throw invoice.error;if(payment.error)throw payment.error;
   if(!invoice.data||invoice.data.seller_id!==event.sellerId||invoice.data.buyer_id!==event.buyerId||invoice.data.status!=="paid"||invoice.data.verified!==true||Number(invoice.data.amount_minor)!==event.grossMinor||invoice.data.currency!==event.currency||!payment.data||payment.data.invoice_id!==invoice.data.id||payment.data.owner_id!==event.buyerId||payment.data.provider!==event.provider||!["paid","settled"].includes(payment.data.status)||Number(payment.data.amount_minor)!==event.grossMinor||payment.data.currency!==event.currency)return json({error:"Marketplace commission requires a matching verified paid invoice and provider payment."},403);
   const calc=quoteFreshSellerCommission({grossMinor:event.grossMinor,platformFeeBps:event.commissionBps,sellerId:event.sellerId,orderId:event.orderId,currency:event.currency});
   const r=await db.from("fresh_commission_entries").insert({seller_id:event.sellerId,buyer_id:event.buyerId??null,source_order_id:event.orderId,gross_minor:calc.grossMinor,commission_bps:calc.platformFeeBps,commission_minor:calc.platformFeeMinor,seller_net_minor:calc.recipientShareMinor,currency:calc.currency,status:"earned",idempotency_key:event.eventId});
   if(r.error&&r.error.code!=="23505")throw r.error;return json({ok:true,recorded:!r.error,kind:event.type,commissionMinor:calc.platformFeeMinor,currency:calc.currency,status:"paid"});
  }
  if(event.type==="creator_revenue.paid"){
   if(!event.creatorId||!event.sourceEventId||!event.invoiceId||!event.paymentReference||!event.buyerId||!Number.isSafeInteger(event.grossMinor)||!Number.isSafeInteger(event.platformFeeBps)||!event.currency)return json({error:"Creator, buyer, verified paid invoice, payment reference, source event, gross amount, fee and currency are required."},400);
   const [invoiceRow,payment]=await Promise.all([
    db.from("fresh_commerce_invoices").select("id,buyer_id,amount_minor,currency,status,verified").eq("id",event.invoiceId).maybeSingle(),
    db.from("fresh_commerce_payments").select("invoice_id,owner_id,amount_minor,currency,status,provider").eq("provider_payment_id",event.paymentReference).maybeSingle()
   ]);
   if(invoiceRow.error)throw invoiceRow.error;if(payment.error)throw payment.error;
   if(!invoiceRow.data||invoiceRow.data.buyer_id!==event.buyerId||invoiceRow.data.status!=="paid"||invoiceRow.data.verified!==true||Number(invoiceRow.data.amount_minor)!==event.grossMinor||invoiceRow.data.currency!==event.currency||!payment.data||payment.data.invoice_id!==invoiceRow.data.id||payment.data.owner_id!==event.buyerId||payment.data.provider!==event.provider||!["paid","settled"].includes(payment.data.status)||Number(payment.data.amount_minor)!==event.grossMinor||payment.data.currency!==event.currency)return json({error:"Creator earnings require a matching verified paid invoice and provider payment."},403);
   const invoice={id:invoiceRow.data.id,userId:invoiceRow.data.buyer_id,status:invoiceRow.data.status,verified:invoiceRow.data.verified,amountMinor:Number(invoiceRow.data.amount_minor),currency:invoiceRow.data.currency};
   const commission=quoteFreshSellerCommission({grossMinor:event.grossMinor,platformFeeBps:event.platformFeeBps,sellerId:event.creatorId,orderId:event.sourceEventId,currency:event.currency});
   const earning=createFreshCreatorEarning({id:event.eventId,creatorId:event.creatorId,invoice,commission,createdAt:event.occurredAt??new Date().toISOString()});
   const r=await db.from("fresh_creator_earnings").insert({creator_id:event.creatorId,source_event_id:event.sourceEventId,gross_minor:event.grossMinor,platform_fee_minor:commission.platformFeeMinor,net_minor:earning.amountMinor,currency:event.currency,status:"earned",idempotency_key:event.eventId});
   if(r.error&&r.error.code!=="23505")throw r.error;return json({ok:true,recorded:!r.error,kind:event.type,creatorNetMinor:earning.amountMinor,currency:event.currency,status:"paid"});
  }
  if(event.type==="usage.measured"){
   if(!event.ownerId||!event.provider||!["api","bandwidth","storage","connectivity"].includes(event.serviceKind)||!Number.isSafeInteger(event.quantity)||event.quantity<0||typeof event.unit!=="string"||!event.occurredAt)return json({error:"Owner, provider, service kind, quantity, unit and occurredAt are required."},400);
   const r=await db.from("fresh_commerce_usage_events").insert({owner_id:event.ownerId,service_kind:event.serviceKind,source_provider:event.provider,source_event_id:event.eventId,quantity:event.quantity,unit:event.unit,currency:null,amount_minor:null,status:"measured",occurred_at:event.occurredAt,idempotency_key:event.eventId,metadata:event.metadata??{}});
   if(r.error&&r.error.code!=="23505")throw r.error;return json({ok:true,recorded:!r.error,kind:event.type,status:"measured"});
  }
  if(event.type==="revenue.paid"){
   if(!["commission","creator","bandwidth_contributor"].includes(event.sourceKind)||!validEventId(event.sourceEventId)||!validEventId(event.providerPayoutId)||typeof event.paidAt!=="string"||!Number.isFinite(Date.parse(event.paidAt))||!Number.isSafeInteger(event.amountMinor)||event.amountMinor<0||typeof event.currency!=="string"||!/^[A-Z]{3}$/.test(event.currency))return json({error:"Source kind, earning event, provider payout reference, exact amount, currency and paidAt are required."},400);
   const table=event.sourceKind==="commission"?"fresh_commission_entries":event.sourceKind==="creator"?"fresh_creator_earnings":"fresh_bandwidth_contributor_earnings";
   const amountColumn=event.sourceKind==="commission"?"seller_net_minor":event.sourceKind==="creator"?"net_minor":"contributor_minor";
   const current=await db.from(table).select("id,currency,status").eq("idempotency_key",event.sourceEventId).maybeSingle();
   if(current.error)throw current.error;if(!current.data||current.data.status!=="earned"||current.data.currency!==event.currency)return json({error:"No matching earned event with the expected currency was found."},404);
   const updated=await db.from(table).update({status:"paid",provider_payout_id:event.providerPayoutId,paid_at:new Date(event.paidAt).toISOString()}).eq("idempotency_key",event.sourceEventId).eq("status","earned").eq(amountColumn,event.amountMinor).eq("currency",event.currency).select("id").maybeSingle();
   if(updated.error)throw updated.error;if(!updated.data)return json({error:"Provider payout amount does not match the earned event; nothing was marked paid."},409);
   return json({ok:true,kind:event.type,status:"paid"});
  }
  if(event.type==="revenue.settled"){
   if(!["commission","creator","bandwidth_contributor"].includes(event.sourceKind)||!validEventId(event.sourceEventId))return json({error:"A commission or creator sourceEventId is required."},400);
   const table=event.sourceKind==="commission"?"fresh_commission_entries":event.sourceKind==="creator"?"fresh_creator_earnings":"fresh_bandwidth_contributor_earnings",column="idempotency_key";
   const r=await db.from(table).update({status:"settled"}).eq(column,event.sourceEventId).eq("status","paid").select("id").maybeSingle();
   if(r.error)throw r.error;if(!r.data)return json({error:"No matching eligible revenue event was found; nothing was marked settled."},404);
   return json({ok:true,kind:event.type,status:"settled"});
  }
  if(event.type==="usage.invoice.paid"||event.type==="usage.settled"){
   return json({error:"Usage payment states are derived only from matching verified invoice and provider payment events."},409);
  }
  if(event.type==="revenue.reversed"){
   if(!["commission","creator","bandwidth_contributor"].includes(event.sourceKind)||!validEventId(event.sourceEventId))return json({error:"Revenue source kind and source event ID are required."},400);
   const table=event.sourceKind==="commission"?"fresh_commission_entries":event.sourceKind==="creator"?"fresh_creator_earnings":"fresh_bandwidth_contributor_earnings";
   const r=await db.from(table).update({status:"reversed"}).eq("idempotency_key",event.sourceEventId).in("status",["earned","paid","settled"]).select("id").maybeSingle();
   if(r.error)throw r.error;if(!r.data)return json({error:"No paid or settled revenue event was available to reverse."},404);return json({ok:true,status:"reversed"});
  }
  if(event.type==="refund.settled"){
   if(!event.refundRequestId||!event.providerRefundId||!Number.isSafeInteger(event.amountMinor)||event.amountMinor<=0||typeof event.currency!=="string"||!/^[A-Z]{3}$/.test(event.currency))return json({error:"Refund request, provider reference, exact amount and currency are required."},400);
   const r=await db.rpc("settle_fresh_refund",{p_refund_request_id:event.refundRequestId,p_provider_refund_id:event.providerRefundId,p_amount_minor:event.amountMinor,p_currency:event.currency});
   if(r.error)throw r.error;return json({ok:true,refund:r.data});
  }
  if(event.type==="payout.settled"){
   if(!event.payoutRequestId||!event.providerPayoutId||!Number.isSafeInteger(event.amountMinor)||event.amountMinor<=0||typeof event.currency!=="string"||!/^[A-Z]{3}$/.test(event.currency))return json({error:"Payout request, provider reference, exact amount and currency are required."},400);
   const r=await db.rpc("settle_fresh_payout",{p_payout_request_id:event.payoutRequestId,p_provider_payout_id:event.providerPayoutId,p_amount_minor:event.amountMinor,p_currency:event.currency});
   if(r.error)throw r.error;return json({ok:true,payout:r.data});
  }
  if(event.type==="payment.reconciled"){
   if(!event.provider||!event.invoiceId||!event.providerPaymentId||!validEventId(event.eventId))return json({error:"Provider, invoice ID, provider payment ID and event ID are required."},400);
   const [invoice,payment]=await Promise.all([
    db.from("fresh_commerce_invoices").select("id,amount_minor,currency,status,verified").eq("id",event.invoiceId).maybeSingle(),
    db.from("fresh_commerce_payments").select("id,invoice_id,amount_minor,currency,status,verified,settled_at").eq("provider",event.provider).eq("provider_payment_id",event.providerPaymentId).maybeSingle()
   ]);
   if(invoice.error)throw invoice.error;if(payment.error)throw payment.error;if(!invoice.data||!payment.data)return json({error:"Invoice or payment reference not found."},404);
   const result=reconcileFreshPayment({invoice:{id:invoice.data.id,status:invoice.data.status,verified:invoice.data.verified,amountMinor:Number(invoice.data.amount_minor),currency:invoice.data.currency},payment:{id:payment.data.id,invoiceId:payment.data.invoice_id,amountMinor:Number(payment.data.amount_minor),currency:payment.data.currency,status:payment.data.status,verified:payment.data.verified,settledAt:payment.data.settled_at}});
   const classification=result.verified?"matched":!result.amountMatches?"amount_mismatch":!result.currencyMatches?"currency_mismatch":!result.referenceMatches?"missing_provider":"status_mismatch";
   const r=await db.from("fresh_payment_reconciliation").insert({provider:event.provider,provider_event_id:event.eventId,local_reference:event.invoiceId,amount_minor:Number(payment.data.amount_minor),currency:payment.data.currency,provider_status:payment.data.status,local_status:invoice.data.status,result:classification,idempotency_key:event.eventId,details:{...result,classification}});
   if(r.error&&r.error.code!=="23505")throw r.error;return json({ok:true,reconciliation:result});
  }
  return json({error:"Unsupported commerce event type."},400);
 }catch(e){return json({error:e instanceof Error?e.message:"Commerce event failed."},400);}
}
export default createVercelNodeHandler({POST});