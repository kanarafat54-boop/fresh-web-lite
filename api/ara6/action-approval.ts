import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createVercelNodeHandler } from "../../src/server/vercelNodeAdapter.js";
import "../../src/core/ara6/defaultTools.js";
import { registerFreshPartnerTools } from "../../src/server/freshPartnerTools.js";
import { registerFreshCommerceTools } from "../../src/server/freshCommerceTools.js";
import { toolRegistry } from "../../src/core/ara6/toolRegistry.js";
import { validateFreshToolBoundaryInput } from "../../src/core/ara6/freshToolBoundary.mjs";
import { hashFreshApprovalNonce, issueFreshActionApproval, verifyAndConsumeFreshActionApproval } from "../../src/core/ara6/freshActionApproval.mjs";
type Body={operation?:"issue"|"execute";confirmed?:boolean;toolId?:string;action?:string;input?:unknown;requestId?:string;taskId?:string;approval?:Record<string,unknown>};
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
const env=(name:string)=>{const value=process.env[name];if(!value)throw new Error("Missing server environment variable: "+name);return value;};
function clients(){const url=process.env.VITE_SUPABASE_URL||process.env.SUPABASE_URL,anon=process.env.VITE_SUPABASE_ANON_KEY||process.env.SUPABASE_PUBLISHABLE_KEY,service=process.env.SUPABASE_SECRET_KEY_FRESHWEBLITE||process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!anon||!service)throw new Error("Fresh approval authentication and service credentials are not configured.");return{auth:createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}}),admin:createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}})};}
async function authenticatedUser(req:Request){const token=(req.headers.get("authorization")??"").match(/^Bearer\s+(.+)$/i)?.[1]?.trim()??"";if(!token)return null;const{auth}=clients(),result=await auth.auth.getUser(token);return result.error?null:result.data.user??null;}
function eligibleTool(id:string){const tool=toolRegistry.get(id);return tool&&tool.enabled&&tool.policy?.sideEffect===true&&tool.policy.requiresApproval===true&&tool.executionMode==="live"&&tool.handler?tool:null;}
export async function POST(req:Request):Promise<Response>{
 let body:Body;try{const raw=await req.text();if(Buffer.byteLength(raw,"utf8")>24*1024)return json({error:"Request body exceeds 24 KB."},413);body=JSON.parse(raw) as Body;}catch{return json({error:"Invalid JSON body."},400);}
 try{
  const user=await authenticatedUser(req);if(!user)return json({error:"A valid authenticated user session is required."},401);
  registerFreshCommerceTools();
  registerFreshPartnerTools();
  const{admin}=clients(),secret=env("FRESH_ACTION_APPROVAL_SECRET");
  if(body.operation==="issue"){
   if(body.confirmed!==true)return json({error:"Explicit confirmation of the exact action is required."},400);
   if(typeof body.toolId!=="string"||typeof body.action!=="string")return json({error:"toolId and action are required."},400);
   const tool=eligibleTool(body.toolId);if(!tool)return json({error:"This tool is not an enabled live side-effect tool with an approval policy."},409);
   const validation=validateFreshToolBoundaryInput({action:body.action,input:body.input??null,policy:tool.inputPolicy});if(!validation.valid)return json({error:"Action input was rejected: "+validation.reason},400);
   const requestId=randomUUID(),taskId=randomUUID(),nonce=randomBytes(32).toString("base64url");
   const approval=issueFreshActionApproval({secret,userId:user.id,toolId:tool.id,action:body.action,input:body.input??null,requestId,taskId,nonce});
   const inserted=await admin.from("fresh_action_approvals").insert({nonce_hash:hashFreshApprovalNonce(nonce),user_id:user.id,tool_id:tool.id,action_name:body.action,payload_digest:approval.payloadDigest,request_id:requestId,task_id:taskId,expires_at:new Date(approval.expiresAt).toISOString()});
   if(inserted.error)return json({error:"Could not persist the one-time approval record."},503);
   return json({approval,requestId,taskId,exactAction:{toolId:tool.id,action:body.action,input:body.input??null},expiresAt:new Date(approval.expiresAt).toISOString(),status:"approval-token-issued-for-one-execution"},201);
  }
  if(body.operation==="execute"){
   if(typeof body.toolId!=="string"||typeof body.action!=="string"||typeof body.requestId!=="string"||typeof body.taskId!=="string"||!body.approval)return json({error:"The exact approved action, identifiers and approval token are required."},400);
   const tool=eligibleTool(body.toolId);if(!tool)return json({error:"This tool is not an enabled live side-effect tool with an approval policy."},409);
   const result=await toolRegistry.executeWithApproval(body.toolId,{action:body.action,input:body.input??null},{agentId:"owner-approved-api",userId:user.id,requestId:body.requestId,taskId:body.taskId,approved:true,idempotencyKey:body.requestId+":"+body.taskId+":"+body.toolId},body.approval,async({token,expected})=>verifyAndConsumeFreshActionApproval({secret,approval:token,expected,consumeNonce:async record=>{const consumed=await admin.rpc("fresh_consume_action_approval",{p_nonce_hash:record.nonceHash,p_user_id:record.userId,p_tool_id:record.toolId,p_action_name:record.action,p_payload_digest:record.payloadDigest,p_request_id:record.requestId,p_task_id:record.taskId,p_expires_at:record.expiresAt});return !consumed.error&&consumed.data===true;}}));
   return json({ok:result.status==="completed",result},result.status==="completed"?200:403);
  }
  return json({error:"operation must be issue or execute."},400);
 }catch(error){return json({error:error instanceof Error?error.message:"Fresh approval operation failed."},500);}
}
export default createVercelNodeHandler({POST});
