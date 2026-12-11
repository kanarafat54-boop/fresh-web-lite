import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createVercelNodeHandler } from "../../src/server/vercelNodeAdapter.js";
import "../../src/core/ara6/defaultTools.js";
import { registerFreshPartnerTools } from "../../src/server/freshPartnerTools.js";
import { toolRegistry } from "../../src/core/ara6/toolRegistry.js";
import { createFreshUntrustedContextEnvelope } from "../../src/core/ara6/freshTrustPropagation.mjs";
import { createFreshActionExecutionReceiptEvent } from "../../src/core/ara6/freshActionExecutionReceipt.mjs";
type Body={operation?:string;input?:unknown;requestId?:string;taskId?:string;approval?:Record<string,unknown>};
const json=(x:unknown,s=200)=>Response.json(x,{status:s,headers:{"Cache-Control":"no-store"}});
function clients(){const url=process.env.VITE_SUPABASE_URL||process.env.SUPABASE_URL,anon=process.env.VITE_SUPABASE_ANON_KEY||process.env.SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SECRET_KEY_FRESHWEBLITE||process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!anon||!service)throw new Error("Commerce credentials are not configured.");return{auth:createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}}),admin:createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}})};}
async function getUser(req:Request){const token=(req.headers.get("authorization")??"").match(/^Bearer\s+(.+)$/i)?.[1];if(!token)return null;const{auth}=clients(),r=await auth.auth.getUser(token);return r.error?null:r.data.user??null;}
const operations:Record<string,{toolId:string;action:string;write:boolean}>={quote_bundle:{toolId:"fresh-partner-quote",action:"quote_data_bundle",write:false},read_usage:{toolId:"fresh-partner-usage",action:"read_usage",write:false},provision_bundle:{toolId:"fresh-partner-provision",action:"provision_data_bundle",write:true},reconcile:{toolId:"fresh-partner-reconcile",action:"reconcile_settlements",write:true},refund:{toolId:"fresh-partner-refund",action:"request_refund",write:true}};
export async function POST(req:Request):Promise<Response>{let body:Body;try{const raw=await req.text();if(Buffer.byteLength(raw,"utf8")>16*1024)return json({error:"Partner request exceeds 16 KB."},413);body=JSON.parse(raw) as Body;}catch{return json({error:"Invalid JSON."},400);}try{const user=await getUser(req);if(!user)return json({error:"Authentication required."},401);const setup=registerFreshPartnerTools();if(!setup.configured)return json({error:setup.reason},503);const selected=typeof body.operation==="string"?operations[body.operation]:undefined;if(!selected)return json({error:"Unsupported partner operation."},400);const{admin}=clients();const partnerId=process.env.FRESH_CONNECTIVITY_PARTNER_ID;if(!partnerId)return json({error:"Connectivity partner is not configured."},503);const connection=await admin.from("fresh_partner_connections").select("id,status").eq("owner_id",user.id).eq("provider",partnerId).in("service_kind",["connectivity","bandwidth"]).eq("status","active").maybeSingle();if(connection.error||!connection.data)return json({error:"A verified active connectivity partner agreement is required before partner operations."},403);const requestId=body.requestId??randomUUID(),taskId=body.taskId??randomUUID(),input={action:selected.action,input:body.input??{}};if(!selected.write){const result=await toolRegistry.execute(selected.toolId,input,{agentId:"commerce-api",userId:user.id,requestId,taskId,metadata:{source:"authenticated-partner-read",inputTrust:"untrusted"},untrustedContext:createFreshUntrustedContextEnvelope({stage:"partner-tool-input",value:input,sources:[{source:"partner-operation",text:JSON.stringify(input)}]})});return json({ok:result.status==="completed",result},result.status==="completed"?200:502);}if(!body.approval||!body.requestId||!body.taskId)return json({error:"Provisioning, reconciliation and refunds require a one-time approval for this exact payload."},403);const secret=process.env.FRESH_ACTION_APPROVAL_SECRET;if(!secret||secret.length<32)return json({error:"Approval signing secret is not configured."},503);const result=await toolRegistry.executeWithApproval(
 selected.toolId,input,
 {agentId:"commerce-api",userId:user.id,requestId,taskId,approved:true,idempotencyKey:requestId+":"+taskId+":"+selected.toolId,untrustedContext:createFreshUntrustedContextEnvelope({stage:"partner-tool-input",value:input,sources:[{source:"authenticated-partner-operation",text:JSON.stringify(input)}]})},
 body.approval,
 {
  secret,
  consumeNonce:async record=>{
   const consumed=await admin.rpc("consume_fresh_action_approval_nonce",{p_nonce_hash:record.nonceHash,p_user_id:record.userId,p_tool_id:record.toolId,p_action_name:record.action,p_payload_digest:record.payloadDigest,p_request_id:record.requestId,p_task_id:record.taskId,p_expires_at:record.expiresAt});
   return !consumed.error&&consumed.data===true;
  },
  recordAuthorized:async record=>{
   const receipt=await admin.rpc("append_fresh_action_execution_receipt",{p_id:randomUUID(),p_event_type:"authorized",p_user_id:record.userId,p_request_id:record.requestId,p_task_id:record.taskId,p_tool_id:record.toolId,p_action_name:record.action,p_payload_digest:record.payloadDigest,p_nonce_hash:record.nonceHash,p_approval_expires_at:record.expiresAt,p_outcome:"authorized",p_summary:{approvalSource:"authenticated-partner-operation",approvalVersion:1}});
   return !receipt.error&&typeof receipt.data==="string";
  },
  reserveOperationIntent:async record=>{
   const reserved=await admin.rpc("reserve_fresh_action_operation_intent",{p_id:record.operationIntentId,p_user_id:record.userId,p_request_id:record.requestId,p_task_id:record.taskId,p_tool_id:record.toolId,p_action_name:record.action,p_payload_digest:record.payloadDigest,p_idempotency_key_hash:record.idempotencyKeyHash});
   return !reserved.error&&reserved.data===true;
  },
  resolveOperationIntent:async record=>{
   const event=createFreshActionExecutionReceiptEvent(record.result);
   const resolved=await admin.rpc("resolve_fresh_action_operation_intent",{p_id:record.operationIntentId,p_state:record.result.status==="completed"?"completed":"reconciliation-required",p_output_digest:record.result.status==="completed"?event.outputDigest:null,p_provider_reference:event.providerReference,p_authoritative_confirmation:false});
   return !resolved.error&&resolved.data===true;
  },
  recordResult:async record=>{
   const event=createFreshActionExecutionReceiptEvent(record.result);
   const receipt=await admin.rpc("append_fresh_action_execution_receipt",{p_id:event.eventId,p_event_type:"completed",p_user_id:record.userId,p_request_id:record.requestId,p_task_id:record.taskId,p_tool_id:record.toolId,p_action_name:record.action,p_payload_digest:record.payloadDigest,p_nonce_hash:record.nonceHash,p_approval_expires_at:record.expiresAt,p_outcome:event.outcome,p_output_digest:event.outputDigest,p_provider_reference:event.providerReference,p_summary:event.summary});
   return !receipt.error&&typeof receipt.data==="string";
  }
 }
);
return json({ok:result.status==="completed",result},result.status==="completed"?200:403);}catch(error){return json({error:error instanceof Error?error.message:"Partner operation failed."},502);}}
export default createVercelNodeHandler({POST});