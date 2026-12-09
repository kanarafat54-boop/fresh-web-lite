import { createClient } from "@supabase/supabase-js";
import { createVercelNodeHandler } from "../src/server/vercelNodeAdapter.js";
import { createFreshSubscriptionPlan, createFreshApiUsagePlan, createFreshBandwidthPackage, startFreshSubscription, evaluateFreshRefund, evaluateFreshPayoutEligibility, summarizeFreshEarnings } from "../src/core/revenue/freshCommerceEngine.mjs";
type Body = { operation?: string; planId?: string; planKind?: "subscription"|"api_usage"|"bandwidth"; name?: string; currency?: string; priceMinor?: number; intervalUnit?: "day"|"week"|"month"|"year"; includedRequests?: number; includedBytes?: number; priceMinorPer1000Requests?: number; validityDays?: number; serviceKind?: "bandwidth"|"connectivity"|"storage"; idempotencyKey?: string; paymentReference?: string; amountMinor?: number; reason?: string };
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store"}});
function env(name:string){const value=process.env[name];if(!value)throw new Error("Missing server environment variable: "+name);return value;}
async function userFor(req:Request){const header=req.headers.get("authorization")??"",token=header.startsWith("Bearer ")?header.slice(7).trim():"";if(!token)return null;const c=createClient(env("VITE_SUPABASE_URL"),env("VITE_SUPABASE_ANON_KEY"),{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});const r=await c.auth.getUser(token);return r.error?null:r.data.user??null;}
function admin(){return createClient(env("VITE_SUPABASE_URL"),process.env.SUPABASE_SECRET_KEY_FRESHWEBLITE||env("SUPABASE_SECRET_KEY"),{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});}
function idempotency(value:unknown):value is string{return typeof value==="string"&&value.length>=8&&value.length<=128&&/^[A-Za-z0-9._:-]+$/.test(value);}
export async function POST(req:Request):Promise<Response>{
 let body:Body;try{body=await req.json() as Body;}catch{return json({error:"Invalid JSON body."},400);}
 const user=await userFor(req);if(!user)return json({error:"Authentication required."},401);
 let db;try{db=admin();}catch{return json({error:"Commerce persistence is not configured."},503);}
 try{
  switch(body.operation){
   case "list_plans": {
    const r=await db.from("fresh_commerce_plans").select("id,plan_kind,name,currency,price_minor,interval_unit,included_requests,included_bytes,active").eq("active",true).order("created_at",{ascending:false}).limit(100);
    if(r.error)throw r.error;return json({ok:true,plans:r.data??[]});
   }
   case "create_plan": {
    if(!["subscription","api_usage","bandwidth"].includes(body.planKind??""))return json({error:"Unsupported plan kind."},400);
    const id=crypto.randomUUID();
    let plan:any;
    if(body.planKind==="subscription")plan=createFreshSubscriptionPlan({id,name:body.name,currency:body.currency,priceMinor:body.priceMinor,intervalUnit:body.intervalUnit,includedRequests:body.includedRequests,includedBytes:body.includedBytes});
    else if(body.planKind==="api_usage")plan=createFreshApiUsagePlan({id,name:body.name,currency:body.currency,priceMinorPer1000Requests:body.priceMinorPer1000Requests,includedRequests:body.includedRequests});
    else plan=createFreshBandwidthPackage({id,name:body.name,currency:body.currency,priceMinor:body.priceMinor,includedBytes:body.includedBytes,validityDays:body.validityDays,serviceKind:body.serviceKind});
    const row={owner_id:user.id,plan_kind:body.planKind,name:plan.name,currency:plan.currency,price_minor:body.planKind==="api_usage"?plan.priceMinorPer1000Requests:plan.priceMinor,interval_unit:plan.intervalUnit??null,included_requests:plan.includedRequests??0,included_bytes:plan.includedBytes??0,active:false,metadata:{validityDays:plan.validityDays??null,serviceKind:plan.serviceKind??null,pricingModel:body.planKind==="api_usage"?"per_1000_requests":"fixed_allowance"}};
    const r=await db.from("fresh_commerce_plans").insert(row).select("id,plan_kind,name,currency,price_minor,interval_unit,included_requests,included_bytes,active").single();
    if(r.error)throw r.error;return json({ok:true,plan:r.data,status:"draft",note:"Draft only. Publishing and payment collection require a separately approved owner action."},201);
   }
   case "subscribe":
   case "purchase_bandwidth": {
    if(!body.planId||!idempotency(body.idempotencyKey))return json({error:"planId and a strong idempotencyKey are required."},400);
    const planResult=await db.from("fresh_commerce_plans").select("id,plan_kind,name,currency,price_minor,interval_unit,included_requests,included_bytes,active").eq("id",body.planId).eq("active",true).maybeSingle();
    if(planResult.error)throw planResult.error;if(!planResult.data)return json({error:"Plan is unavailable or unpublished."},404);
    if(body.operation==="purchase_bandwidth"&&planResult.data.plan_kind!=="bandwidth")return json({error:"Selected plan is not a bandwidth package."},400);
    if(body.operation==="subscribe"&&planResult.data.plan_kind!=="subscription")return json({error:"Selected plan is not a subscription."},400);
    const plan={id:planResult.data.id,status:"active",priceMinor:Number(planResult.data.price_minor),currency:planResult.data.currency,intervalUnit:planResult.data.interval_unit};
    const draft=startFreshSubscription({userId:user.id,plan,idempotencyKey:body.idempotencyKey});
    const r=await db.from("fresh_commerce_subscriptions").insert({owner_id:user.id,plan_id:plan.id,status:"pending_payment",idempotency_key:body.idempotencyKey});
    if(r.error&&r.error.code!=="23505")throw r.error;
    return json({ok:true,subscription:draft,note:"Payment has not been collected. Subscription remains pending_payment until a verified provider payment event."},201);
   }
   case "request_refund": {
    if(!body.paymentReference||!idempotency(body.idempotencyKey)||!Number.isSafeInteger(body.amountMinor)||!body.reason?.trim())return json({error:"paymentReference, positive amountMinor, reason and idempotencyKey are required."},400);
    const eligibility=evaluateFreshRefund({paidAmountMinor:0,requestedAmountMinor:body.amountMinor!,paymentStatus:"unknown",withinPolicyWindow:false});
    const r=await db.from("fresh_refund_requests").insert({requester_id:user.id,payment_reference:body.paymentReference,amount_minor:body.amountMinor,currency:body.currency??"USD",reason:body.reason.slice(0,1000),status:"requested",idempotency_key:body.idempotencyKey});
    if(r.error)throw r.error;return json({ok:true,status:"requested",eligibility,note:"This records a request only; no provider refund has been initiated."},201);
   }
   case "request_payout": {
    if(!idempotency(body.idempotencyKey)||!Number.isSafeInteger(body.amountMinor)||body.amountMinor!<=0||!body.currency)return json({error:"Positive amountMinor, currency and idempotencyKey are required."},400);
    const minimum=Number(process.env.FRESH_MINIMUM_PAYOUT_MINOR);
    if(!Number.isSafeInteger(minimum)||minimum<1)return json({error:"Minimum payout policy is not configured; request cannot be evaluated."},503);
    const earned=await db.from("fresh_creator_earnings").select("net_minor,currency,status").eq("creator_id",user.id).in("status",["earned","pending_verification"]);
    if(earned.error)throw earned.error;
    const balance=(earned.data??[]).filter(x=>x.status==="earned"&&x.currency===body.currency).reduce((sum,x)=>sum+Number(x.net_minor),0);
    const pending=(earned.data??[]).filter(x=>x.status==="pending_verification"&&x.currency===body.currency).reduce((sum,x)=>sum+Number(x.net_minor),0);
    const eligibility=evaluateFreshPayoutEligibility({balanceMinor:balance,pendingMinor:pending,minimumPayoutMinor:minimum,identityVerified:false,sanctionsCleared:false,currency:body.currency});
    const status=eligibility.eligible&&body.amountMinor!<=eligibility.availableMinor?"eligible":"held";
    const r=await db.from("fresh_payout_requests").insert({payee_id:user.id,amount_minor:body.amountMinor,currency:body.currency,status,eligibility_snapshot:{...eligibility,requestedAmountMinor:body.amountMinor,identityVerification:"not_connected",sanctionsScreening:"not_connected"},idempotency_key:body.idempotencyKey});
    if(r.error)throw r.error;return json({ok:true,status,eligibility,note:"A payout request is not a payout. It remains held until identity, compliance, ledger and provider settlement checks are connected."},201);
   }
   case "earnings": {
    const [commissions,creators,usage]=await Promise.all([
     db.from("fresh_commission_entries").select("commission_minor,currency,status").eq("seller_id",user.id).limit(500),
     db.from("fresh_creator_earnings").select("net_minor,currency,status").eq("creator_id",user.id).limit(500),
     db.from("fresh_commerce_usage_events").select("amount_minor,currency,status").eq("owner_id",user.id).limit(500),
    ]);
    if(commissions.error)throw commissions.error;if(creators.error)throw creators.error;if(usage.error)throw usage.error;
    const rows=[...(commissions.data??[]).map(x=>({amountMinor:Number(x.commission_minor),currency:x.currency,status:x.status==="paid"?"paid":x.status==="settled"?"settled":x.status==="earned"?"measured":"quoted"})),...(creators.data??[]).map(x=>({amountMinor:Number(x.net_minor),currency:x.currency,status:x.status==="paid"?"paid":x.status==="settled"?"settled":x.status==="earned"?"measured":"quoted"})),...(usage.data??[]).filter(x=>x.amount_minor!==null&&x.currency).map(x=>({amountMinor:Number(x.amount_minor),currency:x.currency,status:x.status==="paid"?"paid":x.status==="settled"?"settled":"measured"}))];
    return json({ok:true,earnings:summarizeFreshEarnings(rows),rule:"Paid invoices and settled money are shown separately from quoted and measured values."});
   }
   default:return json({error:"Unsupported commerce operation."},400);
  }
 }catch(error){const message=error instanceof Error?error.message:"Commerce operation failed.";if(/does not exist|schema cache/i.test(message))return json({error:"Commerce schema is prepared in the feature branch but has not been applied. No database changes were made."},503);return json({error:message},400);}
}
export default createVercelNodeHandler({POST});