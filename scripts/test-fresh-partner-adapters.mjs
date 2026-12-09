import assert from "node:assert/strict";
import {createFreshPartnerAdapter,createFreshPartnerRegistry} from "../src/core/revenue/freshPartnerAdapters.mjs";
const endpoints={quoteDataBundle:{path:"/documented/bundles/quote",method:"POST"},provisionDataBundle:{path:"/documented/bundles/provision",method:"POST"},readUsage:{path:"/documented/usage",method:"GET"},reconcile:{path:"/documented/settlements",method:"POST"},requestRefund:{path:"/documented/refunds",method:"POST"}};
assert.throws(()=>createFreshPartnerAdapter({id:"p",baseUrl:"http://example.com",token:"0123456789012345",endpoints}),/HTTPS/);
assert.throws(()=>createFreshPartnerAdapter({id:"p",baseUrl:"https://example.com",token:"0123456789012345"}),/endpoint mappings/);
const calls=[],a=createFreshPartnerAdapter({id:"demo",baseUrl:"https://partner.example/",token:"0123456789012345",authHeaderName:"x-api-key",authScheme:"",endpoints,fetchImpl:async(url,init)=>{calls.push({url:String(url),init});return{ok:true,json:async()=>({status:"quoted"})};}});
assert.equal((await a.quoteDataBundle({country:"UG"})).status,"quoted");assert.equal(calls[0].url,"https://partner.example/documented/bundles/quote");assert.equal(calls[0].init.headers["x-api-key"],"0123456789012345");
await a.readUsage({subscriber:"abc"});assert.equal(calls[1].url,"https://partner.example/documented/usage?subscriber=abc");assert.equal(calls[1].init.body,undefined);
const r=createFreshPartnerRegistry();r.register(a);assert.equal(r.get("demo"),a);assert.deepEqual(r.list(),["demo"]);console.log("Fresh partner adapter tests: PASS");