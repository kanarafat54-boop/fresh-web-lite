import assert from "node:assert/strict";
import {signFreshCommerceEvent,verifyFreshCommerceEventSignature} from "../src/core/revenue/freshCommerceEventSecurity.mjs";
const raw=JSON.stringify({eventId:"evt-00000001",type:"marketplace_order.paid"}),secret="test-secret-for-commerce-events-more-than-32";
const signature=signFreshCommerceEvent(raw,secret);
assert.equal(verifyFreshCommerceEventSignature({rawBody:raw,signature,secret}),true);
assert.equal(verifyFreshCommerceEventSignature({rawBody:raw+" ",signature,secret}),false);
assert.equal(verifyFreshCommerceEventSignature({rawBody:raw,signature:"00",secret}),false);
assert.throws(()=>signFreshCommerceEvent(raw,"short"),/32 bytes/);
console.log("Fresh commerce event signature tests: PASS");