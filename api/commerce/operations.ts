import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createVercelNodeHandler } from "../../src/server/vercelNodeAdapter.js";
import { createFreshSubscriptionPlan,createFreshApiUsagePlan,createFreshBandwidthPackage,startFreshSubscription,calculateFreshSellerCommission,calculateFreshCreatorEarning,evaluateFreshPayoutEligibility,evaluateFreshRefund,summarizeFreshEarnings } from "../../src/core/revenue/freshCommerceEngine.mjs";
import { quoteFreshApiUsage } from "../../src/core/revenue/freshRevenueEngine.mjs";

type Body={operation?:string;[key:string]:unknown};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
function clients(){const url=process.env.VITE_SUPABASE_URL||process.env.SUPABASE_URL,anon=process.env.VITE_SUPABASE_ANON_KEY||process.env.SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SECRET_KEY_FRESHWEBLITE||process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!anon||!service)throw new Error("Fresh Commerce database credentials are not configured.");return{auth:createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}}),admin:createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}})};}
async function userFor(req:Request){const bearer=(req.headers.get("authorization")??"").match(/^Bearer\s+(.+)$/i)?.[1];if(!bearer)return null;const{auth}=clients(),r=await auth.auth.getUser(bearer);return r.error?null:r.data.user??null;}
const required=(v:unknown,n:string)=>{if(typeof v!=="string"||!v.trim())throw new Error(n+" is required.");return v.trim();};
const integer=(v:unknown,n:string,min=0)=>{if(!Number.isSafeInteger(v)||Number(v)<min)throw new Error(n+" must be a safe integer >= "+min+".");return Number(v);};
async function insertEvent(admin:any,ownerId:string,event:any){const r=await admin.from("fresh_commerce_events").insert({event_id:event.eventId,owner_id:ownerId,stream:event.stream,source_id:event.sourceId,quantity:event.quantity??null,unit:event.unit??null,amount_minor:event.amountMinor??null,currency:event.currency??null,status:event.status,occurred_at:event.occurredAt??new Date().toISOString(),metadata:event.metadata??{}});if(r.error)throw new Error("Commerce event was not recorded: "+r.error.message);return event;}
export async function POST(req:Request):Promise<Response>{
 let body:Body;try{body=await req.json() as Body;}catch{return json({error:"Invalid JSON body."},400);}
 try{
  const user=await userFor(req);if(!user)return json({error:"Authentication required."},401);
  const{admin}=clients(),ownerId=user.id,op=required(body.operation,"operation");
  if(op==="create_plan"){
   const kind=required(body.productKind,"productKind"),id=required(body.planKey,"planKey"),name=required(body.name,"name"),currency=required(body.currency,"currency"),priceMinor=integer(body.priceMinor??0,"priceMinor");
   let plan:any,dbKind=kind,pricePer1000:number|null=null,intervalUnit:string|null=null,validityDays:number|null=null,includedRequests=0,includedBytes=0;
   if(kind==="subscription"){plan=createFreshSubscriptionPlan({id,name,currency,priceMinor,intervalUnit:body.intervalUnit,includedRequests:body.includedRequests??0,includedBytes:body.includedBytes??0});intervalUnit=plan.intervalUnit;includedRequests=plan.includedRequests;includedBytes=plan.includedBytes;}
   else if(kind==="api_usage"){plan=createFreshApiUsagePlan({id,name,currency,priceMinorPer1000Requests:integer(body.priceMinorPer1000Requests,"priceMinorPer1000Requests"),includedRequests:body.includedRequests??0});pricePer1000=plan.priceMinorPer1000Requests;includedRequests=plan.includedRequests;}
   else if(["bandwidth","connectivity","storage"].includes(kind)){plan=createFreshBandwidthPackage({id,name,currency,priceMinor,includedBytes:body.includedBytes,validityDays:body.validityDays,serviceKind:kind==="connectivity"?"connectivity":kind==="storage"?"storage":"bandwidth"});includedBytes=plan.includedBytes;validityDays=plan.validityDays;}
   else return json({error:"Unsupported productKind."},400);
   const key=required(body.idempotencyKey,"idempotencyKey");
   const saved=await admin.from("fresh_commerce_plans").insert({owner_id:ownerId,plan_key:plan.id,product_kind:dbKind,name:plan.name,currency:plan.currency,price_minor:kind==="api_usage"?0:plan.priceMinor,interval_unit:intervalUnit,included_requests:includedRequests,included_bytes:includedBytes,price_minor_per_1000_requests:pricePer1000,validity_days:validityDays,status:"draft",idempotency_key:key,metadata:{commercialStatus:"draft",createdBy:"owner"}}).select("*").single();
   if(saved.error)return json({error:saved.error.code==="23505"?"Plan key or idempotency key already exists.":saved.error.message},409);
   return json({plan:saved.data,commercialStatus:"draft; not published or purchasable"},201);
  }
  if(op==="list_plans"){
   const result=await admin.from("fresh_commerce_plans").select("id,plan_key,product_kind,name,currency,price_minor,interval_unit,included_requests,included_bytes,price_minor_per_1000_requests,validity_days,status,created_at").eq("owner_id",ownerId).order("created_at",{ascending:false}).limit(100);
   if(result.error)throw result.error;return json({plans:result.data??[]});
  }
  if(op==="list_subscriptions"){
   const result=await admin.from("fresh_commerce_subscriptions").select("id,plan_id,status,payment_status,idempotency_key,current_period_start,current_period_end,provider_reference,created_at,updated_at").eq("owner_id",ownerId).order("created_at",{ascending:false}).limit(100);
   if(result.error)throw result.error;return json({subscriptions:result.data??[]});
  }
  if(op==="cancel_subscription"){
   const subscriptionId=required(body.subscriptionId,"subscriptionId");
   const result=await admin.from("fresh_commerce_subscriptions").update({status:"cancelled",updated_at:new Date().toISOString()}).eq("id",subscriptionId).eq("owner_id",ownerId).in("status",["pending_payment","active"]).select("id,status,payment_status").maybeSingle();
   if(result.error)throw result.error;if(!result.data)return json({error:"Subscription not found or already closed."},404);
   return json({subscription:result.data,refund:"not_automatic; request separately if eligible"});
  }
  if(op==="record_reconciliation_review"){
   const eventId=required(body.eventId,"eventId"),providerReference=required(body.providerReference,"providerReference");
   const local=await admin.from("fresh_commerce_events").select("amount_minor,currency,external_reference,status").eq("event_id",eventId).eq("owner_id",ownerId).maybeSingle();
   if(local.error||!local.data)return json({error:"Local commerce event not found."},404);
   const saved=await admin.from("fresh_commerce_reconciliation").insert({owner_id:ownerId,event_id:eventId,provider_reference:providerReference,local_reference:local.data.external_reference,status:"review_required",local_amount_minor:Number(local.data.amount_minor),provider_amount_minor:Number.isSafeInteger(body.providerAmountMinor)?Number(body.providerAmountMinor):null,currency:typeof body.providerCurrency==="string"?body.providerCurrency:null,details:{sourceTrust:"untrusted_manual_submission",providerStatus:typeof body.providerStatus==="string"?body.providerStatus:null,localStatus:local.data.status,reviewRequired:true}}).select("*").single();
   if(saved.error)throw saved.error;return json({reconciliation:saved.data,status:"review_required",note:"Manual provider details cannot mark income paid or settled."},201);
  }
  if(op==="quote_subscription"){
   const planId=required(body.planId,"planId"),key=required(body.idempotencyKey,"idempotencyKey");
   const found=await admin.from("fresh_commerce_plans").select("*").eq("id",planId).eq("owner_id",ownerId).eq("product_kind","subscription").eq("status","active").maybeSingle();
   if(found.error||!found.data)return json({error:"An active subscription plan owned by this account was not found."},404);
   const quote=startFreshSubscription({userId:ownerId,plan:{id:found.data.id,priceMinor:Number(found.data.price_minor),currency:found.data.currency,intervalUnit:found.data.interval_unit,status:"active"},idempotencyKey:key});
   const saved=await admin.from("fresh_commerce_subscriptions").insert({owner_id:ownerId,plan_id:found.data.id,status:"pending_payment",payment_status:"unpaid",idempotency_key:key}).select("*").single();
   if(saved.error)return json({error:saved.error.code==="23505"?"Subscription idempotency key already used.":saved.error.message},409);
   let event:any;try{event=await insertEvent(admin,ownerId,{eventId:"sub-"+randomUUID(),stream:"subscription",sourceId:saved.data.id,amountMinor:quote.priceMinor,currency:quote.currency,status:"quoted",metadata:{paymentStatus:"unpaid",idempotencyKey:key,planId:found.data.id}});}catch(error){await admin.from("fresh_commerce_subscriptions").update({status:"expired"}).eq("id",saved.data.id).eq("owner_id",ownerId);throw error;}
   return json({subscription:saved.data,quote,event,status:"quoted_not_paid"},201);
  }
  if(op==="quote_seller_commission"||op==="quote_creator_earning"){
   const grossMinor=integer(body.grossMinor,"grossMinor",1),currency=required(body.currency,"currency"),sourceId=required(body.sourceId,"sourceId");
   const quote=op==="quote_seller_commission"?calculateFreshSellerCommission({grossMinor,commissionBps:integer(body.commissionBps,"commissionBps"),currency}):calculateFreshCreatorEarning({grossMinor,platformFeeBps:integer(body.platformFeeBps,"platformFeeBps"),currency});
   const amountMinor=op==="quote_seller_commission"?quote.commissionMinor:quote.creatorNetMinor;
   const event=await insertEvent(admin,ownerId,{eventId:"earn-"+randomUUID(),stream:op==="quote_seller_commission"?"commission":"creator",sourceId,amountMinor,currency,status:"quoted",metadata:{grossMinor,quote}});
   return json({quote,event,status:"quoted_not_paid"},201);
  }
  if(op==="quote_api_usage"){
   const planId=required(body.planId,"planId"),requests=integer(body.requests,"requests");
   const found=await admin.from("fresh_commerce_plans").select("*").eq("id",planId).eq("owner_id",ownerId).eq("product_kind","api_usage").eq("status","active").maybeSingle();
   if(found.error||!found.data)return json({error:"An active API usage plan owned by this account was not found."},404);
   const quote=quoteFreshApiUsage({requests,includedRequests:Number(found.data.included_requests),priceMinorPer1000Requests:Number(found.data.price_minor_per_1000_requests),currency:found.data.currency});
   const event=await insertEvent(admin,ownerId,{eventId:"api-"+randomUUID(),stream:"ai_usage",sourceId:planId,quantity:requests,unit:"request",amountMinor:quote.amountMinor,currency:quote.currency,status:"quoted",metadata:quote});
   return json({quote,event,status:"quoted_not_paid"},201);
  }
  if(op==="quote_bandwidth_package"){
   const planId=required(body.planId,"planId"),bytes=integer(body.bytes,"bytes");
   const found=await admin.from("fresh_commerce_plans").select("*").eq("id",planId).eq("owner_id",ownerId).in("product_kind",["bandwidth","connectivity","storage"]).eq("status","active").maybeSingle();
   if(found.error||!found.data)return json({error:"An active bandwidth/connectivity/storage package owned by this account was not found."},404);
   if(bytes>Number(found.data.included_bytes))return json({error:"Usage exceeds the included package allowance; no overage rate is configured for this plan."},409);
   const event=await insertEvent(admin,ownerId,{eventId:"bw-"+randomUUID(),stream:found.data.product_kind==="connectivity"?"bandwidth_connectivity":"bandwidth_cloud_api_storage",sourceId:planId,quantity:bytes,unit:"byte",amountMinor:Number(found.data.price_minor),currency:found.data.currency,status:"quoted",metadata:{includedBytes:Number(found.data.included_bytes),validityDays:found.data.validity_days}});
   return json({package:found.data,event,status:"quoted_not_paid"},201);
  }
  if(op==="request_refund"){
   const eventId=required(body.eventId,"eventId"),key=required(body.idempotencyKey,"idempotencyKey"),requested=integer(body.requestedAmountMinor,"requestedAmountMinor",1);
   const found=await admin.from("fresh_commerce_events").select("*").eq("event_id",eventId).eq("owner_id",ownerId).in("status",["paid","settled"]).maybeSingle();
   if(found.error||!found.data)return json({error:"Only a verified paid or settled event can be considered for refund."},404);
   const prior=await admin.from("fresh_commerce_refunds").select("requested_amount_minor").eq("owner_id",ownerId).eq("event_id",eventId).in("status",["eligible","requested","approved","processing","refunded"]);
   const already=(prior.data??[]).reduce((sum:any,row:any)=>sum+Number(row.requested_amount_minor),0);
   const age=Date.now()-new Date(found.data.occurred_at).getTime(),withinPolicyWindow=Number.isFinite(age)&&age>=0&&age<=30*24*60*60*1000;
   const decision=evaluateFreshRefund({paidAmountMinor:Number(found.data.amount_minor),alreadyRefundedMinor:already,requestedAmountMinor:requested,paymentStatus:found.data.status,withinPolicyWindow});
   const saved=await admin.from("fresh_commerce_refunds").insert({owner_id:ownerId,event_id:eventId,requested_amount_minor:requested,status:decision.eligible?"eligible":"rejected",idempotency_key:key,reason:decision.reason}).select("*").single();
   if(saved.error)return json({error:saved.error.code==="23505"?"Refund idempotency key already used.":saved.error.message},409);
   return json({decision,refund:saved.data,providerAction:"not_performed"},decision.eligible?201:409);
  }
  if(op==="payout_eligibility"){
   const currency=required(body.currency,"currency");
   const events=await admin.from("fresh_commerce_events").select("amount_minor,status").eq("owner_id",ownerId).eq("currency",currency).in("status",["paid","settled","refund_pending","refunded"]);
   if(events.error)throw events.error;
   const balance=(events.data??[]).filter((x:any)=>x.status==="paid"||x.status==="settled").reduce((sum:number,x:any)=>sum+Number(x.amount_minor??0),0);
   const reversals=(events.data??[]).filter((x:any)=>x.status==="refunded").reduce((sum:number,x:any)=>sum+Number(x.amount_minor??0),0);
   const verification=await admin.from("fresh_commerce_payout_verifications").select("*").eq("owner_id",ownerId).maybeSingle();
   const v=verification.data??{identity_verified:false,sanctions_cleared:false,disputes_open:true};
   const minimum=Number(process.env.FRESH_MINIMUM_PAYOUT_MINOR??"0");
   const result=evaluateFreshPayoutEligibility({balanceMinor:Math.max(0,balance-reversals),minimumPayoutMinor:minimum,pendingMinor:0,identityVerified:v.identity_verified===true,sanctionsCleared:v.sanctions_cleared===true,disputesOpen:v.disputes_open!==false,currency});
   return json({eligibility:result,notice:"Eligibility only. No payout was initiated."});
  }
  if(op==="earnings_summary"){
   const rows=await admin.from("fresh_commerce_events").select("currency,amount_minor,status").eq("owner_id",ownerId).not("amount_minor","is",null).limit(2000);
   if(rows.error)throw rows.error;
   const entries=(rows.data??[]).map((x:any)=>({currency:x.currency,amountMinor:Number(x.amount_minor),status:x.status==="refunded"?"reversed":x.status}));
   return json({earnings:summarizeFreshEarnings(entries),incomeDefinition:"verified business income = paid + settled - reversed; quotes and measurements are excluded"});
  }
  return json({error:"Unsupported commerce operation."},400);
 }catch(error){return json({error:error instanceof Error?error.message:"Fresh Commerce operation failed."},400);}
}
export default createVercelNodeHandler({POST});
