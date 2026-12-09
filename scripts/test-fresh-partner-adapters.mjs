import assert from "node:assert/strict";
import {createFreshPartnerAdapter,createFreshPartnerRegistry} from "../src/core/revenue/freshPartnerAdapters.mjs";
assert.throws(()=>createFreshPartnerAdapter({id:"p",baseUrl:"http://example.com",token:"0123456789012345"}),/HTTPS/);
const calls=[],a=createFreshPartnerAdapter({id:"demo",baseUrl:"https://partner.example/",token:"0123456789012345",fetchImpl:async(url,init)=>{calls.push({url:String(url),init});return{ok:true,json:async()=>({status:"quoted"})};}});
assert.equal((await a.quoteDataBundle({country:"UG"})).status,"quoted");assert.equal(calls[0].url,"https://partner.example/v1/bundles/quote");
const r=createFreshPartnerRegistry();r.register(a);assert.equal(r.get("demo"),a);assert.deepEqual(r.list(),["demo"]);console.log("Fresh partner adapter tests: PASS");