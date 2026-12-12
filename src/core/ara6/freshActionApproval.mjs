const MAX_TTL_MS = 5 * 60 * 1000, MAX_PAYLOAD_BYTES = 16 * 1024;
const encoder = new TextEncoder();
const toHex = (bytes) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
async function sha256Hex(value) { return toHex(await globalThis.crypto.subtle.digest("SHA-256", encoder.encode(value))); }
function canonical(value, depth = 0) {
  if (depth > 8) throw new Error("Approval payload nesting exceeds the limit.");
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") { if (!Number.isFinite(value)) throw new Error("Non-finite approval payload number."); return JSON.stringify(value); }
  if (Array.isArray(value)) return "[" + value.map(item => canonical(item, depth + 1)).join(",") + "]";
  if (typeof value === "object") { const proto = Object.getPrototypeOf(value); if (proto !== Object.prototype && proto !== null) throw new Error("Approval payload must contain plain JSON objects."); return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonical(value[key], depth + 1)).join(",") + "}"; }
  throw new Error("Approval payload contains a non-JSON value.");
}
export async function hashFreshApprovalNonce(nonce) { if (typeof nonce !== "string" || nonce.length < 16) throw new Error("Approval nonce is invalid."); return sha256Hex(nonce); }
async function digestAction(value) { const encoded = canonical({ userId:value.userId,toolId:value.toolId,action:value.action,input:value.input??null,requestId:value.requestId,taskId:value.taskId }); if (encoder.encode(encoded).byteLength > MAX_PAYLOAD_BYTES) throw new Error("Approval payload exceeds the size limit."); return sha256Hex(encoded); }
export async function digestFreshActionPayload(value) { return digestAction(value); }
function requireSecret(secret) { if (typeof secret !== "string" || encoder.encode(secret).byteLength < 32) throw new Error("Approval signing secret must contain at least 32 bytes."); }
async function signatureFor(secret, body) {
  const key = await globalThis.crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await globalThis.crypto.subtle.sign("HMAC", key, encoder.encode(canonical(body))));
}
export async function issueFreshActionApproval(args) {
  requireSecret(args.secret);
  for (const [key,value] of Object.entries({userId:args.userId,toolId:args.toolId,action:args.action,requestId:args.requestId,taskId:args.taskId})) if (typeof value !== "string" || !value.trim()) throw new Error(key+" is required.");
  await hashFreshApprovalNonce(args.nonce);
  const now=args.now??Date.now(),ttlMs=args.ttlMs??MAX_TTL_MS;
  if(!Number.isSafeInteger(now)||!Number.isSafeInteger(ttlMs)||ttlMs<1||ttlMs>MAX_TTL_MS)throw new Error("Invalid approval time window.");
  const body={version:1,userId:args.userId,toolId:args.toolId,action:args.action,input:args.input??null,requestId:args.requestId,taskId:args.taskId,payloadDigest:await digestAction(args),nonce:args.nonce,issuedAt:now,expiresAt:now+ttlMs};
  return {...body,signature:await signatureFor(args.secret,body)};
}
function constantTimeHexEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}
export async function verifyAndConsumeFreshActionApproval(args) {
  try {
    requireSecret(args.secret);
    if(!args.approval||typeof args.approval!=="object"||typeof args.consumeNonce!=="function")return{allowed:false,reason:"A durable one-time approval store is required."};
    const {signature,...body}=args.approval,now=args.now??Date.now();
    if(body.version!==1||!Number.isSafeInteger(body.issuedAt)||!Number.isSafeInteger(body.expiresAt))return{allowed:false,reason:"Malformed approval record."};
    if(body.expiresAt<=now||body.expiresAt-body.issuedAt>MAX_TTL_MS||body.issuedAt>now+30000)return{allowed:false,reason:"Approval expired or has an invalid time window."};
    const expectedSignature=await signatureFor(args.secret,body);
    if(!constantTimeHexEqual(signature,expectedSignature))return{allowed:false,reason:"Approval signature is invalid."};
    const expectedDigest=await digestAction(args.expected);
    if(body.userId!==args.expected.userId||body.toolId!==args.expected.toolId||body.action!==args.expected.action||body.requestId!==args.expected.requestId||body.taskId!==args.expected.taskId||body.payloadDigest!==expectedDigest)return{allowed:false,reason:"Approval does not match the exact user, tool, action, payload, request or task."};
    const nonceHash=await hashFreshApprovalNonce(String(body.nonce));
    const consumed=await args.consumeNonce({nonceHash,userId:String(body.userId),toolId:String(body.toolId),action:String(body.action),payloadDigest:String(body.payloadDigest),requestId:String(body.requestId),taskId:String(body.taskId),expiresAt:new Date(body.expiresAt).toISOString()});
    if(consumed!==true)return{allowed:false,reason:"Approval was already used, expired or could not be consumed."};
    return{allowed:true,payloadDigest:expectedDigest,nonceHash,expiresAt:new Date(body.expiresAt).toISOString()};
  }catch(error){return{allowed:false,reason:error instanceof Error?error.message:"Approval verification failed."};}
}