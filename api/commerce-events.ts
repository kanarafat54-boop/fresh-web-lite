import { createClient } from "@supabase/supabase-js";
import { createVercelNodeHandler } from "../src/server/vercelNodeAdapter.js";
import { classifyFreshReconciliation } from "../src/core/revenue/freshCommerceEngine.mjs";
import { quoteFreshSellerCommission,createFreshCreatorEarning } from "../src/core/business/freshCommerceEngine.mjs";
import { verifyFreshCommerceEventSignature } from "../src/core/revenue/freshCommerceEventSecurity.mjs";
import { validateFreshBandwidthRelayUsage, calculateFreshBandwidthContributorShare } from "../src/core/revenue/freshBandwidthNetwork.mjs";
const json=(v:unknown,s=200)=>Response.json(v,{status:s,headers:{"cache-control":"no-store"}});
function env(n:string){const v=process.env[n];if(!v)throw new Error("Missing server environment variable: "+n);return v;}
function admin(){return createClient(env("VITE_SUPABASE_URL"),process.env.SUPABASE_SECRET_KEY_FRESHWEBLITE||env("SUPABASE_SECRET_KEY"),{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});}
function validEventId(v:unknown):v is string{return typeof v==="string"&&v.length>=8&&v.length<=128&&/^[A-Za-z0-9._:-]+$/.test(v);}
export async function POST(req:Request):Promise<Response>{
 const raw=await req.text();if(Buffer.byteLength(raw,"utf8")>32*1024)return json({error:"Event payload exceeds 32 KB."},413);
 const secret=process.env.FRESH_COMMERCE_EVENT_SECRET;if(!secret)return json({error:"Commerce event ingress is not configured."},503);
 if(!verifyFreshCommerceEventSignature({rawBody:raw,signature:req.headers.get("x-fresh-event-signature")??"",secret}))return json({error:"Invalid commerce event signature."},401);
 let event:any;try{event=JSON.parse(raw);}catch{return json({error:"Invalid event JSON."},400);}
 if(!event||typeof event!=="object"||!validEventId(event.eventId)||typeof event.type!=="string")return json({error:"eventId and event type are required."},400);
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
   if(!event.ownerId||!event.provider||!event.providerPaymentId||!Number.isSafeInteger(event.amountMinor)||event.amountMinor<0||typeof event.currency!=="string"||!/^[A-Z]{3}$/.test(event.currency)||!event.paidAt)return json({error:"Owner, provider, providerPaymentId, non-negative amount, currency and paidAt are required."},400);
   const r=await db.from("fresh_commerce_payments").insert({owner_id:event.ownerId,provider:event.provider,provider_payment_id:event.providerPaymentId,amount_minor:event.amountMinor,currency:event.currency,status:"paid",paid_at:event.paidAt,idempotency_key:event.eventId,metadata:event.metadata??{}});
   if(r.error&&r.error.code!=="23505")throw r.error;return json({ok:true,recorded:!r.error,kind:event.type,status:"paid"});
  }
  if(event.type==="payment.settled"){
   if(!event.provider||!event.providerPaymentId||!event.settledAt)return json({error:"Provider, providerPaymentId and settledAt are required."},400);
   const r=await db.from("fresh_commerce_payments").update({status:"settled",settled_at:event.settledAt}).eq("provider",event.provider).eq("provider_payment_id",event.providerPaymentId).eq("status","paid").select("id").maybeSingle();
   if(r.error)throw r.error;if(!r.data)return json({error:"No matching paid payment was found; nothing was marked settled."},404);return json({ok:true,status:"settled"});
  }
  if(event.type==="subscription.payment.settled"){
   if(!validEventId(event.subscriptionId)||!event.provider||!event.providerPaymentId||!event.periodStart||!event.periodEnd||!Number.isFinite(Date.parse(event.periodStart))||!Number.isFinite(Date.parse(event.periodEnd))||Date.parse(event.periodEnd)<=Date.parse(event.periodStart)||!event.providerSubscriptionId)return json({error:"Subscription ID, provider, settled payment, valid period and provider subscription ID are required."},400);
   const subscription=await db.from("fresh_commerce_subscriptions").select("id,owner_id,plan_id,status").eq("id",event.subscriptionId).eq("status","pending_payment").maybeSingle();
   if(subscription.error)throw subscription.error;if(!subscription.data)return json({error:"Pending subscription not found."},404);
   const [plan,payment]=await Promise.all([
    db.from("fresh_commerce_plans").select("price_minor,currency").eq("id",subscription.data.plan_id).maybeSingle(),
    db.from("fresh_commerce_payments").select("amount_minor,currency,status,owner_id,provider").eq("provider_payment_id",event.providerPaymentId).maybeSingle()
   ]);
   if(plan.error)throw plan.error;if(payment.error)throw payment.error;
   if(!plan.data||!payment.data||payment.data.owner_id!==subscription.data.owner_id||payment.data.provider!==event.provider||payment.data.status!=="settled"||Number(payment.data.amount_minor)!==Number(plan.data.price_minor)||payment.data.currency!==plan.data.currency)return json({error:"Subscription activation requires a matching, verified settled payment."},403);
   const r=await db.from("fresh_commerce_subscriptions").update({status:"active",period_start:event.periodStart,period_end:event.periodEnd,provider_subscription_id:event.providerSubscriptionId,updated_at:new Date().toISOString()}).eq("id",event.subscriptionId).eq("status","pending_payment").select("id").maybeSingle();
   if(r.error)throw r.error;if(!r.data)return json({error:"Subscription state changed before activation."},409);return json({ok:true,status:"active"});
  }
  if(event.type==="marketplace_order.paid"){
   if(!event.sellerId||!event.orderId||!event.paymentReference||!event.buyerId||!Number.isSafeInteger(event.grossMinor)||!Number.isSafeInteger(event.commissionBps)||!event.currency)return json({error:"Seller, buyer, paid payment reference, order, gross amount, commission and currency are required."},400);
   const payment=await db.from("fresh_commerce_payments").select("owner_id,amount_minor,currency,status,provider").eq("provider_payment_id",event.paymentReference).maybeSingle();
   if(payment.error)throw payment.error;if(!payment.data||payment.data.owner_id!==event.buyerId||payment.data.provider!==event.provider||!["paid","settled"].includes(payment.data.status)||Number(payment.data.amount_minor)!==event.grossMinor||payment.data.currency!==event.currency)return json({error:"Marketplace commission requires a matching verified paid payment."},403);
   const calc=quoteFreshSellerCommission({grossMinor:event.grossMinor,platformFeeBps:event.commissionBps,sellerId:event.sellerId,orderId:event.orderId,currency:event.currency});
   const r=await db.from("fresh_commission_entries").insert({seller_id:event.sellerId,buyer_id:event.buyerId??null,source_order_id:event.orderId,gross_minor:calc.grossMinor,commission_bps:calc.platformFeeBps,commission_minor:calc.platformFeeMinor,currency:calc.currency,status:"paid",idempotency_key:event.eventId});
   if(r.error&&r.error.code!=="23505")throw r.error;return json({ok:true,recorded:!r.error,kind:event.type,commissionMinor:calc.platformFeeMinor,currency:calc.currency,status:"paid"});
  }
  if(event.type==="creator_revenue.paid"){
   if(!event.creatorId||!event.sourceEventId||!event.paymentReference||!event.buyerId||!Number.isSafeInteger(event.grossMinor)||!Number.isSafeInteger(event.platformFeeBps)||!event.currency)return json({error:"Creator, buyer, paid payment reference, source event, gross amount, fee and currency are required."},400);
   const payment=await db.from("fresh_commerce_payments").select("owner_id,amount_minor,currency,status,provider").eq("provider_payment_id",event.paymentReference).maybeSingle();
   if(payment.error)throw payment.error;if(!payment.data||payment.data.owner_id!==event.buyerId||payment.data.provider!==event.provider||!["paid","settled"].includes(payment.data.status)||Number(payment.data.amount_minor)!==event.grossMinor||payment.data.currency!==event.currency)return json({error:"Creator earnings require a matching verified paid payment."},403);
   const invoice={id:event.paymentReference,userId:event.buyerId,status:"paid",verified:true,amountMinor:event.grossMinor,currency:event.currency};
   const commission=quoteFreshSellerCommission({grossMinor:event.grossMinor,platformFeeBps:event.platformFeeBps,sellerId:event.creatorId,orderId:event.sourceEventId,currency:event.currency});
   const earning=createFreshCreatorEarning({id:event.eventId,creatorId:event.creatorId,invoice,commission,createdAt:event.occurredAt??new Date().toISOString()});
   const r=await db.from("fresh_creator_earnings").insert({creator_id:event.creatorId,source_event_id:event.sourceEventId,gross_minor:event.grossMinor,platform_fee_minor:commission.platformFeeMinor,net_minor:earning.amountMinor,currency:event.currency,status:"paid",idempotency_key:event.eventId});
   if(r.error&&r.error.code!=="23505")throw r.error;return json({ok:true,recorded:!r.error,kind:event.type,creatorNetMinor:earning.amountMinor,currency:event.currency,status:"paid"});
  }
  if(event.type==="usage.measured"){
   if(!event.ownerId||!event.provider||!["api","bandwidth","storage","connectivity"].includes(event.serviceKind)||!Number.isSafeInteger(event.quantity)||event.quantity<0||typeof event.unit!=="string"||!event.occurredAt)return json({error:"Owner, provider, service kind, quantity, unit and occurredAt are required."},400);
   const r=await db.from("fresh_commerce_usage_events").insert({owner_id:event.ownerId,service_kind:event.serviceKind,source_provider:event.provider,source_event_id:event.eventId,quantity:event.quantity,unit:event.unit,currency:null,amount_minor:null,status:"measured",occurred_at:event.occurredAt,idempotency_key:event.eventId,metadata:event.metadata??{}});
   if(r.error&&r.error.code!=="23505")throw r.error;return json({ok:true,recorded:!r.error,kind:event.type,status:"measured"});
  }
  if(event.type==="revenue.paid"){
   if(!["commission","creator"].includes(event.sourceKind)||!validEventId(event.sourceEventId)||!validEventId(event.providerPayoutId)||typeof event.paidAt!=="string"||!Number.isFinite(Date.parse(event.paidAt)))return json({error:"Source kind, earning event, provider payout reference and paidAt are required."},400);
   const table=event.sourceKind==="commission"?"fresh_commission_entries":"fresh_creator_earnings";
   const r=await db.from(table).update({status:"paid",provider_payout_id:event.providerPayoutId,paid_at:new Date(event.paidAt).toISOString()}).eq("idempotency_key",event.sourceEventId).eq("status","earned").select("id").maybeSingle();
   if(r.error)throw r.error;if(!r.data)return json({error:"No matching earned revenue event was found; nothing was marked paid."},404);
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
   if(!validEventId(event.usageEventId)||!Number.isSafeInteger(event.amountMinor)||event.amountMinor<0||typeof event.currency!=="string"||!/^[A-Z]{3}$/.test(event.currency))return json({error:"usageEventId, non-negative amountMinor and currency are required."},400);
   const r=await db.from("fresh_commerce_usage_events").update({status:event.type==="usage.invoice.paid"?"paid":"settled",amount_minor:event.amountMinor,currency:event.currency}).eq("idempotency_key",event.usageEventId).in("status",event.type==="usage.invoice.paid"?["measured","rated","invoiced"]:["paid"]).select("id").maybeSingle();
   if(r.error)throw r.error;if(!r.data)return json({error:"Usage event not found in an eligible prior state."},404);return json({ok:true,status:event.type==="usage.invoice.paid"?"paid":"settled"});
  }
  if(event.type==="revenue.reversed"){
   if(!["commission","creator","bandwidth_contributor"].includes(event.sourceKind)||!validEventId(event.sourceEventId))return json({error:"Revenue source kind and source event ID are required."},400);
   const table=event.sourceKind==="commission"?"fresh_commission_entries":event.sourceKind==="creator"?"fresh_creator_earnings":"fresh_bandwidth_contributor_earnings";
   const r=await db.from(table).update({status:"reversed"}).eq("idempotency_key",event.sourceEventId).in("status",["earned","paid","settled"]).select("id").maybeSingle();
   if(r.error)throw r.error;if(!r.data)return json({error:"No paid or settled revenue event was available to reverse."},404);return json({ok:true,status:"reversed"});
  }
  if(event.type==="refund.settled"){
   if(!event.refundRequestId||!event.providerRefundId)return json({error:"refundRequestId and providerRefundId are required."},400);
   const r=await db.rpc("settle_fresh_refund",{p_refund_request_id:event.refundRequestId,p_provider_refund_id:event.providerRefundId});
   if(r.error)throw r.error;return json({ok:true,refund:r.data});
  }
  if(event.type==="payout.settled"){
   if(!event.payoutRequestId||!event.providerPayoutId)return json({error:"payoutRequestId and providerPayoutId are required."},400);
   const r=await db.rpc("settle_fresh_payout",{p_payout_request_id:event.payoutRequestId,p_provider_payout_id:event.providerPayoutId});
   if(r.error)throw r.error;return json({ok:true,payout:r.data});
  }
  if(event.type==="payment.reconciled"){
   if(!event.provider||!event.localReference||!event.providerReference||!Number.isSafeInteger(event.localAmountMinor)||!Number.isSafeInteger(event.providerAmountMinor)||!event.localCurrency||!event.providerCurrency||!event.localStatus||!event.providerStatus)return json({error:"Provider, references, amounts, currencies and statuses are required."},400);
   const result=classifyFreshReconciliation({localReference:event.localReference,providerReference:event.providerReference,localAmountMinor:event.localAmountMinor,providerAmountMinor:event.providerAmountMinor,localCurrency:event.localCurrency,providerCurrency:event.providerCurrency,localStatus:event.localStatus,providerStatus:event.providerStatus});
   const r=await db.from("fresh_payment_reconciliation").insert({provider:event.provider,provider_event_id:event.eventId,local_reference:event.localReference??null,amount_minor:event.providerAmountMinor,currency:event.providerCurrency,provider_status:event.providerStatus,local_status:event.localStatus,result,idempotency_key:event.eventId,details:event.details??{}});
   if(r.error&&r.error.code!=="23505")throw r.error;return json({ok:true,reconciliation:result});
  }
  return json({error:"Unsupported commerce event type."},400);
 }catch(e){return json({error:e instanceof Error?e.message:"Commerce event failed."},400);}
}
export default createVercelNodeHandler({POST});