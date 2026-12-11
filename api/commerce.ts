import { createClient } from "@supabase/supabase-js";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createVercelNodeHandler } from "../src/server/vercelNodeAdapter.js";
import { summarizeFreshEarnings } from "../src/core/revenue/freshCommerceEngine.mjs";
import { createFreshSubscriptionPlan,createFreshApiUsagePlan,createFreshBandwidthPackage,startFreshSubscription,buildFreshEarningsReport } from "../src/core/business/freshCommerceEngine.mjs";
import { digestFreshActionPayload,hashFreshApprovalNonce,issueFreshActionApproval,verifyAndConsumeFreshActionApproval } from "../src/core/ara6/freshActionApproval.mjs";
import { createFreshBandwidthNodeConsent } from "../src/core/revenue/freshBandwidthNetwork.mjs";
import { createFreshActionExecutionReceiptEvent } from "../src/core/ara6/freshActionExecutionReceipt.mjs";
import { POST as handleFreshCommerceEvents } from "../src/server/routes/commerce/events.js";
import { POST as handleFreshCommercePartner } from "../src/server/routes/commerce/partner.js";
type Body={operation?:string;action?:string;actionInput?:Record<string,unknown>;requestId?:string;taskId?:string;approval?:Record<string,unknown>};
const json=(v:unknown,s=200)=>Response.json(v,{status:s,headers:{"cache-control":"no-store"}});
function env(n:string){const v=process.env[n];if(!v)throw new Error("Missing server environment variable: "+n);return v;}
async function userFor(req:Request){const h=req.headers.get("authorization")??"",t=h.startsWith("Bearer ")?h.slice(7).trim():"";if(!t)return null;const c=createClient(env("VITE_SUPABASE_URL"),env("VITE_SUPABASE_ANON_KEY"),{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});const r=await c.auth.getUser(t);return r.error?null:r.data.user??null;}
function admin(){return createClient(env("VITE_SUPABASE_URL"),process.env.SUPABASE_SECRET_KEY_FRESHWEBLITE||env("SUPABASE_SECRET_KEY"),{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});}
async function readAllRows(query:any,maxRows=10000){
 const rows:any[]=[],pageSize=500;
 for(let offset=0;offset<maxRows;offset+=pageSize){
  const result=await query.range(offset,Math.min(offset+pageSize-1,maxRows-1));
  if(result.error)throw result.error;
  const page=result.data??[];rows.push(...page);
  if(page.length<pageSize)return{data:rows,truncated:false};
 }
 return{data:rows,truncated:true};
}
const id=(v:unknown):v is string=>typeof v==="string"&&v.length>=8&&v.length<=128&&/^[A-Za-z0-9._:-]+$/.test(v);
const MUTATIONS=["create_invoice","create_plan","publish_plan","subscribe","purchase_bandwidth","purchase_api_plan","invoice_usage","request_partner_connection","cancel_subscription","request_refund","request_payout","enroll_bandwidth_node","revoke_bandwidth_node"];
async function perform(db:any,userId:string,action:string,x:Record<string,unknown>){
 switch(action){
  case "invoice_usage":{
   if(!id(x.planId)||!["api","bandwidth","storage","connectivity"].includes(String(x.serviceKind))||typeof x.from!=="string"||typeof x.to!=="string"||!Number.isFinite(Date.parse(x.from))||!Number.isFinite(Date.parse(x.to))||Date.parse(x.to)<=Date.parse(x.from)||!id(x.idempotencyKey))throw new Error("An active plan, supported service kind, valid usage period and idempotency key are required.");
   const rated=await db.rpc("create_fresh_usage_invoice",{p_owner_id:userId,p_plan_id:x.planId,p_service_kind:x.serviceKind,p_from:new Date(x.from).toISOString(),p_to:new Date(x.to).toISOString(),p_idempotency_key:x.idempotencyKey});
   if(rated.error)throw rated.error;
   return{usageInvoice:rated.data,note:"Usage is rated against the active plan. Any invoice remains unpaid until a matching provider payment is verified and settled."};
  }
  case "create_invoice":{
   if(!id(x.buyerId)||x.buyerId===userId||!id(x.idempotencyKey)||!Number.isSafeInteger(x.amountMinor)||Number(x.amountMinor)<=0||typeof x.currency!=="string"||!/^[A-Z]{3}$/.test(x.currency)||typeof x.description!=="string"||!x.description.trim()||x.description.length>500)throw new Error("A different buyer, positive amount, currency, description and idempotency key are required.");
   const r=await db.from("fresh_commerce_invoices").insert({seller_id:userId,buyer_id:x.buyerId,amount_minor:x.amountMinor,currency:x.currency,description:x.description.trim(),status:"issued",verified:false,idempotency_key:x.idempotencyKey}).select("id,seller_id,buyer_id,amount_minor,currency,description,status,verified,created_at").single();if(r.error)throw r.error;return{invoice:r.data,note:"Invoice issued, not paid. Only a signed provider payment event can mark it verified and paid."};
  }
  case "enroll_bandwidth_node":{
   const consent=createFreshBandwidthNodeConsent({ownerId:userId,nodeId:x.nodeId,providerId:x.providerId,regionCode:x.regionCode,monthlyCapBytes:x.monthlyCapBytes,consentVersion:x.consentVersion,consentGranted:x.consentGranted,ispSharingPermitted:x.ispSharingPermitted,devicePermissionGranted:x.devicePermissionGranted});
   const r=await db.from("fresh_bandwidth_nodes").insert({owner_id:userId,node_id:consent.nodeId,provider_id:consent.providerId,region_code:consent.regionCode,monthly_cap_bytes:consent.monthlyCapBytes,consent_version:consent.consentVersion,consent_granted_at:consent.consentGrantedAt,isp_sharing_permitted_at:consent.ispSharingPermittedAt,device_permission_granted_at:consent.devicePermissionGrantedAt,status:"active"}).select("node_id,provider_id,region_code,monthly_cap_bytes,consent_version,status").single();if(r.error)throw r.error;
   return{node:r.data,note:"Opt-in consent is recorded. No traffic is relayed until a verified partner and relay client are configured."};
  }
  case "revoke_bandwidth_node":{
   if(!id(x.nodeId))throw new Error("Node ID is required.");
   const now=new Date().toISOString();const r=await db.from("fresh_bandwidth_nodes").update({status:"disabled",revoked_at:now,updated_at:now}).eq("owner_id",userId).eq("node_id",x.nodeId).eq("status","active").select("node_id,status,revoked_at").maybeSingle();
   if(r.error)throw r.error;if(!r.data)throw new Error("Active bandwidth node was not found for this account.");return{node:r.data,note:"Node consent revoked; new relay usage must be refused."};
  }
  case "create_plan":{
   if(!["subscription","api_usage","bandwidth"].includes(String(x.planKind)))throw new Error("Unsupported plan kind.");
   const planName=typeof x.name==="string"?x.name.trim():"";const currency=typeof x.currency==="string"?x.currency.toUpperCase():"";if(!planName||planName.length>120||!/^[A-Z]{3}$/.test(currency))throw new Error("A plan name and ISO 4217 currency code are required.");
   const planId=randomUUID();let plan:any;
   if(x.planKind==="subscription")plan=createFreshSubscriptionPlan({id:planId,name:planName,currency,amountMinor:x.priceMinor,interval:x.intervalUnit,entitlements:Array.isArray(x.entitlements)?x.entitlements:["subscription"],active:false});
   else if(x.planKind==="api_usage"){
    if(!["day","week","month","year"].includes(String(x.intervalUnit)))throw new Error("API usage plans require an explicit billing interval.");
    plan=createFreshApiUsagePlan({id:planId,name:planName,currency,priceMinorPer1000Requests:x.priceMinorPer1000Requests,includedRequests:x.includedRequests??0,includedBytes:x.includedBytes??0,priceMinorPerGiB:x.priceMinorPerGiB??0,active:false});
   }else{
    const product=typeof x.product==="string"?x.product:(x.serviceKind==="connectivity"?"partner_connectivity":x.serviceKind==="storage"?"storage_egress":"cloud_egress");
    plan=createFreshBandwidthPackage({id:planId,name:planName,currency,priceMinor:x.priceMinor,includedBytes:x.includedBytes,validityDays:x.validityDays,product,partnerId:x.partnerId??null,region:x.region??x.regionCode,priceMinorPerGiB:x.priceMinorPerGiB??0,active:false});
   }
   const row={owner_id:userId,plan_key:planId,product_kind:x.planKind,plan_kind:x.planKind,name:plan.name,currency:plan.currency,price_minor:x.planKind==="subscription"?plan.amountMinor:x.planKind==="api_usage"?plan.priceMinorPer1000Requests:plan.priceMinor,price_minor_per_1000_requests:x.planKind==="api_usage"?plan.priceMinorPer1000Requests:null,validity_days:plan.validityDays??null,interval_unit:x.planKind==="subscription"?plan.interval:x.planKind==="api_usage"?x.intervalUnit:null,included_requests:plan.includedRequests??0,included_bytes:plan.includedBytes??0,active:false,status:"draft",idempotency_key:randomUUID(),metadata:{entitlements:plan.entitlements??[],validityDays:plan.validityDays??null,product:plan.product??null,partnerId:plan.partnerId??null,region:plan.region??null,priceMinorPerGiB:plan.priceMinorPerGiB??x.priceMinorPerGiB??0,pricingModel:x.planKind==="api_usage"?"per_1000_requests":"fixed_allowance"}};
   const r=await db.from("fresh_commerce_plans").insert(row).select("id,plan_kind,name,currency,price_minor,interval_unit,included_requests,included_bytes,active").single();if(r.error)throw r.error;
   return{plan:r.data,status:"draft",note:"Draft only. Publishing and collecting payments require a separate owner-authorized action."};
  }
  case "publish_plan":{
   if(!id(x.planId))throw new Error("Plan ID is required.");
   const r=await db.from("fresh_commerce_plans").update({active:true,status:"active",updated_at:new Date().toISOString()}).eq("id",x.planId).eq("owner_id",userId).eq("active",false).select("id,plan_kind,name,currency,price_minor,active").maybeSingle();
   if(r.error)throw r.error;if(!r.data)throw new Error("Draft plan not found or not owned by this account.");return{plan:r.data,note:"Plan is now published. No payment provider or fulfilment partner is implied."};
  }
  case "subscribe":case "purchase_bandwidth":{
   if(!id(x.planId)||!id(x.idempotencyKey))throw new Error("planId and a strong idempotencyKey are required.");
   const found=await db.from("fresh_commerce_plans").select("id,owner_id,plan_kind,name,price_minor,currency,interval_unit,active,metadata").eq("id",x.planId).eq("active",true).maybeSingle();if(found.error)throw found.error;if(!found.data)throw new Error("Plan is unavailable or unpublished.");
   if(action==="subscribe"&&!["subscription","api_usage"].includes(found.data.plan_kind))throw new Error("Selected plan is not a subscription or API usage plan.");
   if(action==="purchase_bandwidth"&&found.data.plan_kind!=="bandwidth")throw new Error("Selected plan is not a bandwidth package.");
   const existing=await db.from("fresh_commerce_subscriptions").select("id,plan_id,invoice_id,status,period_start,period_end").eq("owner_id",userId).eq("idempotency_key",x.idempotencyKey).maybeSingle();
   if(existing.error)throw existing.error;if(existing.data){if(existing.data.plan_id!==found.data.id)throw new Error("Idempotency key was already used for a different plan.");return{subscription:existing.data,note:"Existing idempotent purchase returned; no duplicate invoice was created."};}
   let draft:any;
   if(action==="subscribe"){
    const metadata=(found.data as any).metadata??{};
    const plan={id:found.data.id,amountMinor:Number(found.data.price_minor),currency:found.data.currency,interval:found.data.interval_unit??metadata.intervalUnit,active:true,entitlements:metadata.entitlements??[]};
    draft=startFreshSubscription({id:randomUUID(),userId,plan});
   }else{
    draft={id:randomUUID(),userId,planId:found.data.id,amountMinor:Number(found.data.price_minor),currency:found.data.currency,status:"pending_payment",paymentStatus:"unpaid",product:(found.data as any).metadata?.product??"cloud_egress"};
   }
   const invoice=await db.from("fresh_commerce_invoices").insert({seller_id:found.data.owner_id,buyer_id:userId,amount_minor:draft.amountMinor,currency:draft.currency,description:String(found.data.name)+" purchase",status:"issued",verified:false,idempotency_key:String(x.idempotencyKey)}).select("id,seller_id,buyer_id,amount_minor,currency,status,verified").single();
   if(invoice.error)throw invoice.error;
   const r=await db.from("fresh_commerce_subscriptions").insert({id:draft.id,owner_id:userId,plan_id:found.data.id,invoice_id:invoice.data.id,status:"pending_payment",idempotency_key:x.idempotencyKey});
   if(r.error)throw r.error;
   return{subscription:{...draft,invoiceId:invoice.data.id},invoice:invoice.data,note:"Invoice issued but unpaid. Entitlements remain disabled until a matching provider payment is verified and settled."};
  }
  case "purchase_api_plan":{
   if(!id(x.planId)||!id(x.idempotencyKey))throw new Error("planId and idempotencyKey are required.");
   const found=await db.from("fresh_commerce_plans").select("id,owner_id,name,plan_kind,price_minor,currency,included_requests,active").eq("id",x.planId).eq("active",true).maybeSingle();
   if(found.error)throw found.error;if(!found.data||found.data.plan_kind!=="api_usage")throw new Error("An active API usage plan is required.");
   const existing=await db.from("fresh_commerce_subscriptions").select("id,plan_id,invoice_id,status").eq("owner_id",userId).eq("idempotency_key",x.idempotencyKey).maybeSingle();
   if(existing.error)throw existing.error;if(existing.data){if(existing.data.plan_id!==found.data.id)throw new Error("Idempotency key was already used for a different API plan.");return{apiPlanPurchase:existing.data,note:"Existing idempotent API plan purchase returned."};}
   const invoice=await db.from("fresh_commerce_invoices").insert({seller_id:found.data.owner_id,buyer_id:userId,amount_minor:found.data.price_minor,currency:found.data.currency,description:String(found.data.name)+" API usage plan",status:"issued",verified:false,idempotency_key:String(x.idempotencyKey)}).select("id,amount_minor,currency,status").single();
   if(invoice.error)throw invoice.error;
   const r=await db.from("fresh_commerce_subscriptions").insert({owner_id:userId,plan_id:found.data.id,invoice_id:invoice.data.id,status:"pending_payment",idempotency_key:x.idempotencyKey});
   if(r.error)throw r.error;
   return{apiPlanPurchase:{planId:found.data.id,invoiceId:invoice.data.id,priceMinorPer1000Requests:Number(found.data.price_minor),includedRequests:Number(found.data.included_requests),currency:found.data.currency,status:"pending_payment",paymentStatus:"unpaid"},invoice:invoice.data,note:"API usage plan invoice is issued but unpaid. Metered access remains disabled until verified payment and quota provisioning."};
  }
  case "request_partner_connection":{
   if(typeof x.provider!=="string"||!x.provider.trim()||x.provider.length>120||!["connectivity","bandwidth","api","storage"].includes(String(x.serviceKind))||typeof x.regionCode!=="string"||!/^[A-Z]{2}$/.test(x.regionCode))throw new Error("Provider, supported service kind and two-letter region code are required.");
   const r=await db.from("fresh_partner_connections").insert({owner_id:userId,provider:x.provider.trim(),service_kind:x.serviceKind,status:"pending_verification",region_code:x.regionCode,metadata:{requestedAt:new Date().toISOString(),integrationMode:"documented-adapter-required"}}).select("id,provider,service_kind,status,region_code,created_at").single();
   if(r.error)throw r.error;
   return{partnerConnection:r.data,note:"Partnership request recorded. It is not active; supplier agreement, credentials, endpoint documentation and compliance review are required before provisioning or relay."};
  }
  case "cancel_subscription":{
   if(!id(x.subscriptionId))throw new Error("Subscription ID is required.");
   const r=await db.from("fresh_commerce_subscriptions").update({status:"cancelled",updated_at:new Date().toISOString()}).eq("id",x.subscriptionId).eq("owner_id",userId).in("status",["pending_payment","active"]).select("id,status").maybeSingle();
   if(r.error)throw r.error;if(!r.data)throw new Error("Subscription not found or cannot be cancelled.");return{subscription:r.data,note:"Cancellation recorded. Any provider billing cancellation must be confirmed separately."};
  }
  case "request_refund":{
   if(!id(x.invoiceId)||!id(x.paymentReference)||!id(x.idempotencyKey)||!Number.isSafeInteger(x.amountMinor)||Number(x.amountMinor)<=0||typeof x.currency!=="string"||!/^[A-Z]{3}$/.test(x.currency)||typeof x.reason!=="string"||!x.reason.trim())throw new Error("Invoice, payment reference, positive amount, currency, reason and idempotency key are required.");
   const invoice=await db.from("fresh_commerce_invoices").select("id,buyer_id,amount_minor,currency,status,verified").eq("id",x.invoiceId).eq("buyer_id",userId).maybeSingle();
   if(invoice.error)throw invoice.error;if(!invoice.data||invoice.data.status!=="paid"||invoice.data.verified!==true||invoice.data.currency!==x.currency)throw new Error("Refunds require an invoice verified as paid by this account.");
   const payment=await db.from("fresh_commerce_payments").select("invoice_id,status").eq("provider_payment_id",x.paymentReference).eq("owner_id",userId).maybeSingle();
   if(payment.error)throw payment.error;if(!payment.data||payment.data.invoice_id!==invoice.data.id||!["paid","settled","partially_refunded"].includes(payment.data.status))throw new Error("Payment does not match the verified invoice or is not refundable.");
   const windowDays=Number(process.env.FRESH_REFUND_WINDOW_DAYS);if(!Number.isSafeInteger(windowDays)||windowDays<1)throw new Error("Refund policy window is not configured.");
   const r=await db.rpc("request_fresh_refund",{p_user_id:userId,p_payment_reference:x.paymentReference,p_amount_minor:x.amountMinor,p_currency:x.currency,p_reason:x.reason,p_idempotency_key:x.idempotencyKey,p_window_days:windowDays});
   if(r.error)throw r.error;return{refund:r.data,note:"Refund eligibility is recorded for review only. No provider refund was submitted."};
  }
  case "request_payout":{
   if(!id(x.idempotencyKey)||!Number.isSafeInteger(x.amountMinor)||Number(x.amountMinor)<=0||typeof x.currency!=="string"||!/^[A-Z]{3}$/.test(x.currency))throw new Error("Positive amount, supported currency and idempotency key are required.");
   const minimum=Number(process.env.FRESH_MINIMUM_PAYOUT_MINOR);if(!Number.isSafeInteger(minimum)||minimum<1)throw new Error("Minimum payout policy is not configured.");
   const requested=await db.rpc("request_fresh_payout",{p_payee_id:userId,p_amount_minor:x.amountMinor,p_currency:x.currency,p_minimum_minor:minimum,p_idempotency_key:x.idempotencyKey});
   if(requested.error)throw requested.error;
   return{payout:requested.data,note:"Payout eligibility is calculated atomically against verified earned balances and existing reservations. Held or rejected requests are not payouts; only a matching provider settlement confirms payment."};
  }
  default:throw new Error("Unsupported commerce mutation.");
 }
}
export async function POST(req:Request):Promise<Response>{
 const routeFlags=new URL(req.url).searchParams;
 if(routeFlags.has("__fresh_commerce_events"))return handleFreshCommerceEvents(req);
 if(routeFlags.has("__fresh_commerce_partner"))return handleFreshCommercePartner(req);
 let body:Body;try{const raw=await req.text();if(Buffer.byteLength(raw,"utf8")>24*1024)return json({error:"Request body exceeds 24 KB."},413);body=JSON.parse(raw) as Body;}catch{return json({error:"Invalid JSON body."},400);}
 const user=await userFor(req);if(!user)return json({error:"Authentication required."},401);
 let db;try{db=admin();}catch{return json({error:"Commerce persistence is not configured."},503);}
 const secret=process.env.FRESH_ACTION_APPROVAL_SECRET;if(!secret||Buffer.byteLength(secret,"utf8")<32)return json({error:"Action approval signing secret is not configured."},503);
 try{
  if(body.operation==="prepare_action"){
   if(!body.action||!MUTATIONS.includes(body.action)||!body.actionInput||typeof body.actionInput!=="object"||Array.isArray(body.actionInput))return json({error:"A supported action and exact actionInput are required."},400);
   if(Buffer.byteLength(JSON.stringify(body.actionInput),"utf8")>16*1024)return json({error:"Action payload exceeds 16 KB."},413);
   const requestId=randomUUID(),taskId=randomUUID(),expiresAt=new Date(Date.now()+5*60*1000).toISOString();
   const payloadDigest=await digestFreshActionPayload({userId:user.id,toolId:"commerce",action:body.action,input:body.actionInput,requestId,taskId});
   const preview=await db.from("fresh_action_previews").insert({request_id:requestId,task_id:taskId,user_id:user.id,tool_id:"commerce",action_name:body.action,payload_digest:payloadDigest,expires_at:expiresAt});
   if(preview.error)return json({error:"Could not persist the exact preview. Apply the reviewed feature-branch migration before approving commerce actions."},503);
   return json({ok:true,requiresExplicitConfirmation:true,exactAction:{toolId:"commerce",action:body.action,input:body.actionInput,requestId,taskId},requestId,taskId,expiresAt,approvalWindowSeconds:300,note:"Review this persisted exact action. Do not call approve_action until the signed-in user explicitly confirms it."});
  }
  if(body.operation==="approve_action"){
   if(!body.action||!MUTATIONS.includes(body.action)||!body.actionInput||typeof body.actionInput!=="object"||Array.isArray(body.actionInput)||!id(body.requestId)||!id(body.taskId))return json({error:"A supported action, exact actionInput, requestId and taskId are required."},400);
   if(Buffer.byteLength(JSON.stringify(body.actionInput),"utf8")>16*1024)return json({error:"Action payload exceeds 16 KB."},413);
   const payloadDigest=await digestFreshActionPayload({userId:user.id,toolId:"commerce",action:body.action,input:body.actionInput,requestId:body.requestId,taskId:body.taskId});
   const preview=await db.rpc("consume_fresh_action_preview",{p_request_id:body.requestId,p_task_id:body.taskId,p_user_id:user.id,p_tool_id:"commerce",p_action_name:body.action,p_payload_digest:payloadDigest});
   if(preview.error||preview.data!==true)return json({error:"The exact preview is missing, expired, already approved or does not match this action."},403);
   const nonce=randomBytes(32).toString("hex"),approval=await issueFreshActionApproval({secret,userId:user.id,toolId:"commerce",action:body.action,input:body.actionInput,requestId:body.requestId,taskId:body.taskId,nonce});
   const stored=await db.from("fresh_action_approval_nonces").insert({nonce_hash:await hashFreshApprovalNonce(nonce),user_id:user.id,tool_id:"commerce",action_name:body.action,payload_digest:approval.payloadDigest,request_id:body.requestId,task_id:body.taskId,expires_at:new Date(approval.expiresAt).toISOString()});
   if(stored.error)return json({error:"Durable approval store is not available. Apply the reviewed feature-branch migration before enabling commerce writes."},503);
   return json({ok:true,approval,exactAction:{toolId:"commerce",action:body.action,input:body.actionInput,requestId:body.requestId,taskId:body.taskId},expiresAt:new Date(approval.expiresAt).toISOString()});
  }
  if(body.operation==="execute_action"){
   if(!body.action||!MUTATIONS.includes(body.action)||!body.actionInput||typeof body.actionInput!=="object"||Array.isArray(body.actionInput)||!id(body.requestId)||!id(body.taskId)||!body.approval)return json({error:"Action, exact payload, signed approval, requestId and taskId are required."},400);
   const verified=await verifyAndConsumeFreshActionApproval({secret,approval:body.approval,expected:{userId:user.id,toolId:"commerce",action:body.action,input:body.actionInput,requestId:body.requestId,taskId:body.taskId},consumeNonce:async record=>{const r=await db.rpc("consume_fresh_action_approval_nonce",{p_nonce_hash:record.nonceHash,p_user_id:record.userId,p_tool_id:record.toolId,p_action_name:record.action,p_payload_digest:record.payloadDigest,p_request_id:record.requestId,p_task_id:record.taskId,p_expires_at:record.expiresAt});return !r.error&&r.data===true;}});
   if(!verified.allowed)return json({error:verified.reason??"Approval refused."},403);
   const receiptBase={p_user_id:user.id,p_request_id:body.requestId,p_task_id:body.taskId,p_tool_id:"commerce",p_action_name:body.action,p_payload_digest:verified.payloadDigest,p_nonce_hash:verified.nonceHash,p_approval_expires_at:verified.expiresAt};
   const authorization=await db.rpc("append_fresh_action_execution_receipt",{p_id:randomUUID(),p_event_type:"authorized",...receiptBase,p_outcome:"authorized",p_summary:{approvalSource:"commerce-api",approvalVersion:1}});
   if(authorization.error||typeof authorization.data!=="string")return json({error:"Durable authorization evidence could not be recorded; the side-effect handler was not invoked."},503);
   const operationIntentId=randomUUID();
   const idempotencyKeyHash=createHash("sha256").update(user.id+":commerce:"+body.action+":"+body.requestId+":"+body.taskId,"utf8").digest("hex");
   const reserved=await db.rpc("reserve_fresh_action_operation_intent",{p_id:operationIntentId,p_user_id:user.id,p_request_id:body.requestId,p_task_id:body.taskId,p_tool_id:"commerce",p_action_name:body.action,p_payload_digest:verified.payloadDigest,p_idempotency_key_hash:idempotencyKeyHash});
   if(reserved.error||reserved.data!==true)return json({error:"A matching operation intent already exists or durable reservation failed. The side-effect handler was not invoked; reconcile the existing intent before any new approval."},409);
   const startedAt=Date.now();
   let result:unknown;
   try{
    result=await perform(db,user.id,body.action,body.actionInput);
   }catch(error){
    const failure={status:"reconciliation-required",durationMs:Date.now()-startedAt,output:{error:error instanceof Error?error.message:"Commerce action failed without authoritative outcome."}};
    const event=createFreshActionExecutionReceiptEvent(failure);
    const resolved=await db.rpc("resolve_fresh_action_operation_intent",{p_id:operationIntentId,p_state:"reconciliation-required",p_output_digest:null,p_provider_reference:event.providerReference,p_authoritative_confirmation:false});
    const completion=await db.rpc("append_fresh_action_execution_receipt",{p_id:event.eventId,p_event_type:"completed",...receiptBase,p_outcome:event.outcome,p_output_digest:event.outputDigest,p_provider_reference:event.providerReference,p_summary:event.summary});
    return json({ok:false,status:"reconciliation-required",operationIntentId,authorizationReceiptId:authorization.data,operationIntentResolved:!resolved.error&&resolved.data===true,completionReceiptRecorded:!completion.error&&typeof completion.data==="string",note:"The action outcome is ambiguous. Do not retry until the underlying database/provider state is reconciled."},502);
   }
   const completedEvent=createFreshActionExecutionReceiptEvent({status:"completed",durationMs:Date.now()-startedAt,output:result});
   const resolved=await db.rpc("resolve_fresh_action_operation_intent",{p_id:operationIntentId,p_state:"completed",p_output_digest:completedEvent.outputDigest,p_provider_reference:completedEvent.providerReference,p_authoritative_confirmation:false});
   if(resolved.error||resolved.data!==true){
    const event=createFreshActionExecutionReceiptEvent({status:"reconciliation-required",durationMs:Date.now()-startedAt,output:result});
    const completion=await db.rpc("append_fresh_action_execution_receipt",{p_id:event.eventId,p_event_type:"completed",...receiptBase,p_outcome:event.outcome,p_output_digest:event.outputDigest,p_provider_reference:event.providerReference,p_summary:event.summary});
    return json({ok:false,status:"reconciliation-required",result,operationIntentId,authorizationReceiptId:authorization.data,completionReceiptRecorded:!completion.error&&typeof completion.data==="string",note:"The handler returned, but the durable operation intent could not be resolved. Do not retry until reconciled."},503);
   }
   const completion=await db.rpc("append_fresh_action_execution_receipt",{p_id:completedEvent.eventId,p_event_type:"completed",...receiptBase,p_outcome:completedEvent.outcome,p_output_digest:completedEvent.outputDigest,p_provider_reference:completedEvent.providerReference,p_summary:completedEvent.summary});
   if(completion.error||typeof completion.data!=="string")return json({ok:false,status:"reconciliation-required",result,operationIntentId,operationIntentResolved:true,note:"The handler returned and the operation intent was completed, but its completion receipt could not be appended. Do not retry."},503);
   return json({ok:true,result,execution:{status:"completed",operationIntentId,authorizationReceiptId:authorization.data,completionReceiptId:completion.data,authoritativeProviderConfirmation:false}},201);
  }
  if(body.operation==="list_plans"){
   const r=await db.from("fresh_commerce_plans").select("id,plan_kind,name,currency,price_minor,interval_unit,included_requests,included_bytes,active").eq("active",true).order("created_at",{ascending:false}).limit(100);if(r.error)throw r.error;return json({ok:true,plans:r.data??[]});
  }
  if(body.operation==="my_bandwidth_nodes"){
   const r=await db.from("fresh_bandwidth_nodes").select("node_id,provider_id,region_code,monthly_cap_bytes,consent_version,status,consent_granted_at,revoked_at").eq("owner_id",user.id).order("created_at",{ascending:false}).limit(100);if(r.error)throw r.error;return json({ok:true,nodes:r.data??[]});
  }
  if(body.operation==="my_partner_connections"){
   const r=await db.from("fresh_partner_connections").select("id,provider,service_kind,status,region_code,created_at,updated_at").eq("owner_id",user.id).order("created_at",{ascending:false}).limit(100);if(r.error)throw r.error;return json({ok:true,partners:r.data??[]});
  }
  if(body.operation==="my_invoices"){
   const r=await db.from("fresh_commerce_invoices").select("id,seller_id,buyer_id,amount_minor,currency,description,status,verified,paid_at,created_at").or("seller_id.eq."+user.id+",buyer_id.eq."+user.id).order("created_at",{ascending:false}).limit(100);if(r.error)throw r.error;return json({ok:true,invoices:r.data??[]});
  }
  if(body.operation==="my_plans"){
   const r=await db.from("fresh_commerce_plans").select("id,plan_kind,name,currency,price_minor,interval_unit,included_requests,included_bytes,active,created_at").eq("owner_id",user.id).order("created_at",{ascending:false}).limit(100);if(r.error)throw r.error;return json({ok:true,plans:r.data??[]});
  }
  if(body.operation==="my_subscriptions"){
   const r=await db.from("fresh_commerce_subscriptions").select("id,plan_id,status,period_start,period_end,created_at,updated_at").eq("owner_id",user.id).order("created_at",{ascending:false}).limit(100);if(r.error)throw r.error;return json({ok:true,subscriptions:r.data??[]});
  }
  if(body.operation==="earnings"){
   const [commissions,creators,usage,bandwidth,payouts,invoices]=await Promise.all([
    readAllRows(db.from("fresh_commission_entries").select("seller_net_minor,currency,status,created_at,id").eq("seller_id",user.id).order("created_at",{ascending:true}).order("id",{ascending:true})),
    readAllRows(db.from("fresh_creator_earnings").select("net_minor,currency,status,created_at,id").eq("creator_id",user.id).order("created_at",{ascending:true}).order("id",{ascending:true})),
    readAllRows(db.from("fresh_commerce_usage_events").select("amount_minor,currency,status,occurred_at,id").eq("owner_id",user.id).order("occurred_at",{ascending:true}).order("id",{ascending:true})),
    readAllRows(db.from("fresh_bandwidth_contributor_earnings").select("contributor_minor,currency,status,created_at,id").eq("owner_id",user.id).order("created_at",{ascending:true}).order("id",{ascending:true})),
    readAllRows(db.from("fresh_payout_requests").select("amount_minor,currency,status,provider_payout_id,settled_at,created_at,id").eq("payee_id",user.id).order("created_at",{ascending:true}).order("id",{ascending:true})),
    readAllRows(db.from("fresh_commerce_invoices").select("id,amount_minor,currency,status,verified,created_at").eq("seller_id",user.id).order("created_at",{ascending:true}).order("id",{ascending:true}))
   ]);
   const truncatedSources:string[]=[];
   if(commissions.truncated)truncatedSources.push("seller_commissions");if(creators.truncated)truncatedSources.push("creator_earnings");
   if(usage.truncated)truncatedSources.push("usage_events");if(bandwidth.truncated)truncatedSources.push("bandwidth_earnings");
   if(payouts.truncated)truncatedSources.push("payout_requests");if(invoices.truncated)truncatedSources.push("seller_invoices");
   const invoiceIds=(invoices.data??[]).map((x:any)=>x.id);let payments:any[]=[];let refunds:any[]=[];
   for(let offset=0;offset<invoiceIds.length;offset+=100){
    const paid=await readAllRows(db.from("fresh_commerce_payments").select("id,invoice_id,amount_minor,currency,status,verified,settled_at,provider_payment_id,created_at").in("invoice_id",invoiceIds.slice(offset,offset+100)).order("created_at",{ascending:true}).order("id",{ascending:true}));
    payments.push(...paid.data);if(paid.truncated)truncatedSources.push("invoice_payments");
   }
   const paymentRefs=payments.map((x:any)=>x.provider_payment_id).filter(Boolean);
   for(let offset=0;offset<paymentRefs.length;offset+=100){
    const refunded=await readAllRows(db.from("fresh_refund_requests").select("amount_minor,currency,status,provider_refund_id,created_at,id").in("payment_reference",paymentRefs.slice(offset,offset+100)).order("created_at",{ascending:true}).order("id",{ascending:true}));
    refunds.push(...refunded.data);if(refunded.truncated)truncatedSources.push("refund_requests");
   }
   const rows=[...(commissions.data??[]).map((x:any)=>({amountMinor:Number(x.seller_net_minor),currency:x.currency,status:x.status==="paid"?"paid":x.status==="settled"?"settled":x.status==="reversed"?"reversed":x.status==="earned"?"earned":"quoted"})),...(creators.data??[]).map((x:any)=>({amountMinor:Number(x.net_minor),currency:x.currency,status:x.status==="paid"?"paid":x.status==="settled"?"settled":x.status==="reversed"?"reversed":x.status==="earned"?"measured":"quoted"})),...(usage.data??[]).filter((x:any)=>x.amount_minor!==null&&x.currency).map((x:any)=>({amountMinor:Number(x.amount_minor),currency:x.currency,status:x.status==="paid"?"paid":x.status==="settled"?"settled":x.status==="reversed"?"reversed":"measured"})),...(bandwidth.data??[]).map((x:any)=>({amountMinor:Number(x.contributor_minor),currency:x.currency,status:x.status}))];
   const earnings=summarizeFreshEarnings(rows);
   const earningBreakdown={
    sellerCommissions:summarizeFreshEarnings((commissions.data??[]).map((x:any)=>({amountMinor:Number(x.seller_net_minor),currency:x.currency,status:["paid","settled","reversed","earned"].includes(x.status)?x.status:"quoted"}))),
    creatorEarnings:summarizeFreshEarnings((creators.data??[]).map((x:any)=>({amountMinor:Number(x.net_minor),currency:x.currency,status:["paid","settled","reversed","earned"].includes(x.status)?x.status:"quoted"}))),
    bandwidthContributors:summarizeFreshEarnings((bandwidth.data??[]).map((x:any)=>({amountMinor:Number(x.contributor_minor),currency:x.currency,status:["paid","settled","reversed","earned"].includes(x.status)?x.status:"quoted"})))
   };
   const report=buildFreshEarningsReport({
    invoices:(invoices.data??[]).map((x:any)=>({id:x.id,amountMinor:Number(x.amount_minor),currency:x.currency,status:x.status,verified:x.verified})),
    payments:payments.map((x:any)=>({id:x.id,invoiceId:x.invoice_id,amountMinor:Number(x.amount_minor),currency:x.currency,status:x.status,verified:x.verified,settledAt:x.settled_at})),
    usage:(usage.data??[]).map((x:any)=>({status:x.status==="measured"?"measured_unbilled":x.status})),
    earnings:(creators.data??[]).map((x:any)=>({id:x.id,creatorId:user.id,amountMinor:Number(x.net_minor),currency:x.currency,status:x.status,settlementVerified:x.status==="settled"})),
    refunds:refunds.map((x:any)=>({amountMinor:Number(x.amount_minor),currency:x.currency,status:x.status,verified:x.status==="refunded"&&Boolean(x.provider_refund_id)}))
   });
   const payoutPosition=earnings.map((entry:any)=>{const reserved=(payouts.data??[]).filter((x:any)=>x.currency===entry.currency&&["requested","eligible","submitted","paid","settled"].includes(x.status)).reduce((sum:number,x:any)=>sum+Number(x.amount_minor),0);return{currency:entry.currency,settledEarningsMinor:entry.settledMinor,earnedForPayoutMinor:entry.earnedMinor,reservedOrPaidOutMinor:reserved,availableForPayoutMinor:Math.max(0,entry.earnedMinor-reserved)};});
   const payoutHistory=(payouts.data??[]).map((x:any)=>({id:x.id,amountMinor:Number(x.amount_minor),currency:x.currency,status:x.status,providerPayoutId:x.provider_payout_id??null,createdAt:x.created_at,settledAt:x.settled_at??null}));
   return json({ok:true,earnings,earningBreakdown,report,payoutPosition,payoutHistory,reportCompleteness:{complete:truncatedSources.length===0,truncatedSources,maximumRowsPerQuery:10000},rule:"Quoted and measured usage are not income. Paid invoices and verified settled cash are shown separately; verified refunds and revenue reversals reduce the corresponding totals."});
  }
  return json({error:"Unsupported commerce operation."},400);
 }catch(e){const message=e instanceof Error?e.message:"Commerce operation failed.";if(/does not exist|schema cache/i.test(message))return json({error:"Commerce schema is prepared in this feature branch but has not been applied. No database changes were made."},503);return json({error:message},400);}
}
export default createVercelNodeHandler({POST});