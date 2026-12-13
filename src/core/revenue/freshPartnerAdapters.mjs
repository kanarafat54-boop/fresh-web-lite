const OPS=["quoteDataBundle","provisionDataBundle","readUsage","reconcile","requestRefund"];
const WRITE_OPS=new Set(["provisionDataBundle","reconcile","requestRefund"]);
export function createFreshPartnerAdapter({id,baseUrl,token,endpoints,authHeaderName="authorization",authScheme="Bearer",fetchImpl=fetch}){
 if(typeof id!=="string"||!id.trim())throw new Error("Partner ID required.");
 const base=new URL(baseUrl);if(base.protocol!=="https:"||base.username||base.password||base.search||base.hash)throw new Error("Partner base URL must be clean HTTPS without credentials, query or fragment.");
 if(typeof token!=="string"||token.length<16)throw new Error("Partner credential is not configured.");
 if(!/^[A-Za-z0-9-]{1,64}$/.test(authHeaderName))throw new Error("Invalid partner auth header name.");
 if(!endpoints||typeof endpoints!=="object")throw new Error("Provider-specific endpoint mappings are required; Fresh does not assume carrier API paths.");
 const mapped={};
 for(const op of OPS){const spec=endpoints[op];if(!spec||typeof spec.path!=="string"||!spec.path.startsWith("/")||spec.path.startsWith("//")||!["GET","POST"].includes(spec.method))throw new Error("A documented GET/POST endpoint mapping is required for "+op+".");if(WRITE_OPS.has(op)&&spec.method!=="POST")throw new Error("Sensitive partner operations must use POST: "+op+".");const url=new URL(spec.path,base);if(url.origin!==base.origin)throw new Error("Partner endpoint must remain on the configured HTTPS origin.");mapped[op]={path:spec.path,method:spec.method};}
 async function request(operation,payload,options={}){
  const spec=mapped[operation],url=new URL(spec.path,base),headers={"content-type":"application/json",[authHeaderName]:authScheme?authScheme+" "+token:token};
  if(typeof payload?.idempotencyKey==="string"&&payload.idempotencyKey.trim())headers["idempotency-key"]=payload.idempotencyKey;
  const init={method:spec.method,headers,cache:"no-store",redirect:"error",signal:options.signal};
  if(spec.method==="GET"){for(const[k,v]of Object.entries(payload??{})){if(v!==null&&v!==undefined)url.searchParams.set(k,String(v));}}
  else init.body=JSON.stringify(payload??{});
  const response=await fetchImpl(url,init);if(!response.ok)throw new Error("Partner API returned HTTP "+response.status+".");
  return response.json();
 }
 return Object.freeze({id,quoteDataBundle:(x,o)=>request("quoteDataBundle",x,o),provisionDataBundle:(x,o)=>request("provisionDataBundle",x,o),readUsage:(x,o)=>request("readUsage",x,o),reconcile:(x,o)=>request("reconcile",x,o),requestRefund:(x,o)=>request("requestRefund",x,o)});
}
export function createFreshPartnerRegistry(){const map=new Map();return{register(adapter){if(!adapter||typeof adapter.id!=="string"||map.has(adapter.id))throw new Error("Invalid or duplicate partner adapter.");map.set(adapter.id,adapter);},get(id){return map.get(id)??null;},list(){return[...map.keys()];}};

}
