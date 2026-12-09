import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { createVercelNodeHandler } from "../../src/server/vercelNodeAdapter.js";
import { toolRegistry } from "../../src/core/ara6/toolRegistry.js";
import { agentRuntime } from "../../src/core/ara6/agents/agentRuntime.js";
import { authorizeAgentAction } from "../../src/core/ara6/agents/agentRoles.js";
import { resolveFreshAgentTool } from "../../src/core/ara6/agents/freshAgentToolPolicy.mjs";
import { validateFreshToolBoundaryInput } from "../../src/core/ara6/freshToolBoundary.mjs";
import { hashFreshApprovalNonce, issueFreshActionApproval, verifyAndConsumeFreshActionApproval } from "../../src/core/ara6/freshActionApproval.mjs";
import "../../src/core/ara6/agents/defaultAgents.js";
type Body = { operation?: "prepare" | "approve" | "execute"; agentId?: string; toolId?: string; action?: string; input?: unknown; requestId?: string; taskId?: string; approval?: Record<string, unknown> };
const json = (v: unknown, s=200) => Response.json(v,{status:s,headers:{"cache-control":"no-store"}});
function env(n:string){const v=process.env[n];if(!v)throw new Error("Missing server environment variable: "+n);return v;}
async function authenticate(req:Request){const h=req.headers.get("authorization")??"",t=h.startsWith("Bearer ")?h.slice(7).trim():"";if(!t)return null;const c=createClient(env("VITE_SUPABASE_URL"),env("VITE_SUPABASE_ANON_KEY"),{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});const r=await c.auth.getUser(t);return r.error?null:r.data.user??null;}
function admin(){return createClient(env("VITE_SUPABASE_URL"),process.env.SUPABASE_SECRET_KEY_FRESHWEBLITE||env("SUPABASE_SECRET_KEY"),{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});}
const validId=(v:unknown):v is string=>typeof v==="string"&&v.length>=8&&v.length<=128&&/^[A-Za-z0-9._:-]+$/.test(v);
export async function POST(req:Request):Promise<Response>{
 let body:Body;try{const raw=await req.text();if(Buffer.byteLength(raw,"utf8")>24*1024)return json({error:"Request body exceeds 24 KB."},413);body=JSON.parse(raw) as Body;}catch{return json({error:"Invalid JSON body."},400);}
 const user=await authenticate(req);if(!user)return json({error:"Authentication required."},401);
 if(!["prepare","approve","execute"].includes(String(body.operation))||!body.agentId||!body.toolId||!body.action||!validId(body.requestId)||!validId(body.taskId))return json({error:"Operation, agent, tool, action, request ID and task ID are required."},400);
 const agent=agentRuntime.get(body.agentId);if(!agent)return json({error:"Agent is not registered."},403);
 const selection=resolveFreshAgentTool({agentToolIds:agent.tools,requestedToolId:body.toolId,tools:toolRegistry.list().map(t=>({id:t.id,enabled:t.enabled}))});
 if(!selection.allowed||selection.toolId!==body.toolId)return json({error:"Agent tool allowlist refused this tool."},403);
 const tool=toolRegistry.get(body.toolId);
 if(!tool||!tool.enabled||tool.policy?.sideEffect!==true||tool.policy.requiresApproval!==true||tool.executionMode!=="live")return json({error:"Only enabled, live, approval-gated side-effect tools are eligible."},403);
 const authz=authorizeAgentAction({agentId:body.agentId,tool:{id:tool.id,category:tool.category,sideEffect:true,requiresApproval:true},approved:true,requestId:body.requestId,taskId:body.taskId});
 if(!authz.allowed)return json({error:authz.reason},403);
 const executionInput={action:body.action,input:body.input??null};
 const validation=validateFreshToolBoundaryInput({action:executionInput.action,input:executionInput.input,policy:tool.inputPolicy});
 if(!validation.valid)return json({error:"Tool input policy refused execution: "+validation.reason},400);
 let db;let secret:string;try{db=admin();secret=env("FRESH_ACTION_APPROVAL_SECRET");}catch{return json({error:"Approval signing or durable nonce storage is not configured."},503);}
 if(Buffer.byteLength(secret,"utf8")<32)return json({error:"Approval signing secret must contain at least 32 bytes."},503);
 if(body.operation==="prepare"){
  return json({ok:true,confirmationRequired:true,exactAction:{agentId:body.agentId,toolId:tool.id,action:body.action,input:body.input??null,requestId:body.requestId,taskId:body.taskId},approvalWindowSeconds:300,note:"Show this exact action and its consequences. Only call approve after the signed-in user explicitly confirms."});
 }
 if(body.operation==="approve"){
  const nonce=randomBytes(32).toString("hex");
  const approval=issueFreshActionApproval({secret,userId:user.id,toolId:tool.id,action:body.action,input:body.input??null,requestId:body.requestId,taskId:body.taskId,nonce});
  const stored=await db.from("fresh_action_approval_nonces").insert({nonce_hash:hashFreshApprovalNonce(nonce),user_id:user.id,expires_at:new Date(approval.expiresAt).toISOString()});
  if(stored.error)return json({error:"Durable approval store unavailable. Apply the reviewed feature-branch migration before enabling execution."},503);
  return json({ok:true,approval,exactAction:{agentId:body.agentId,toolId:tool.id,action:body.action,input:body.input??null,requestId:body.requestId,taskId:body.taskId},expiresAt:new Date(approval.expiresAt).toISOString()});
 }
 if(!body.approval)return json({error:"A signed approval token is required."},400);
 const result=await toolRegistry.executeWithApproval(tool.id,executionInput,{agentId:body.agentId,userId:user.id,requestId:body.requestId,taskId:body.taskId,approved:true,idempotencyKey:user.id+":"+body.requestId+":"+body.taskId+":"+tool.id,metadata:{approvalSource:"explicit-confirmation-step",inputTrust:"untrusted"}},body.approval,{
  secret,
  consumeNonce:async({nonceHash,userId,expiresAt})=>{const r=await db.rpc("consume_fresh_action_approval_nonce",{p_nonce_hash:nonceHash,p_user_id:userId,p_expires_at:expiresAt});return !r.error&&r.data===true;}
 });
 return json({ok:result.status==="completed",result},result.status==="completed"?200:403);
}
export default createVercelNodeHandler({POST});