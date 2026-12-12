const SERVICES=["managed-cdn","approved-api-egress","managed-edge-cache"];
function safeInt(v,n,min=0){if(!Number.isSafeInteger(v)||v<min)throw new Error(n+" must be a safe integer >= "+min);return v;}
function required(v,n){if(typeof v!=="string"||!v.trim())throw new Error(n+" is required.");return v;}
export function createFreshBandwidthNodeConsent({ownerId,nodeId,providerId,regionCode,monthlyCapBytes,consentVersion,consentGranted,ispSharingPermitted,devicePermissionGranted,now=new Date().toISOString()}){
 required(ownerId,"Owner ID");required(nodeId,"Node ID");required(providerId,"Provider ID");required(consentVersion,"Consent version");
 if(typeof regionCode!=="string"||!/^[A-Z]{2}$/.test(regionCode))throw new Error("Region must be an ISO-style two-letter country code.");
 safeInt(monthlyCapBytes,"monthlyCapBytes",1);
 if(consentGranted!==true||ispSharingPermitted!==true||devicePermissionGranted!==true)throw new Error("Explicit user, ISP-plan and device permission are all required.");
 return{ownerId,nodeId,providerId,regionCode,monthlyCapBytes,consentVersion,consentGrantedAt:new Date(now).toISOString(),ispSharingPermittedAt:new Date(now).toISOString(),devicePermissionGrantedAt:new Date(now).toISOString(),status:"active",revokedAt:null};
}
export function validateFreshBandwidthRelayUsage({node,bytes,serviceClass,monthlyUsedBytes=0,occurredAt=new Date().toISOString()}){
 if(!node||node.status!=="active"||node.revokedAt)throw new Error("Bandwidth node is not actively consented.");
 if(!SERVICES.includes(serviceClass))throw new Error("Relay service class is not allowlisted.");
 safeInt(bytes,"bytes",1);safeInt(monthlyUsedBytes,"monthlyUsedBytes");
 if(monthlyUsedBytes+bytes>node.monthlyCapBytes)throw new Error("Monthly user-approved bandwidth cap would be exceeded.");
 return{nodeId:node.nodeId,ownerId:node.ownerId,providerId:node.providerId,regionCode:node.regionCode,bytes,unit:"byte",serviceClass,consentVersion:node.consentVersion,occurredAt:new Date(occurredAt).toISOString(),status:"measured"};
}
export function calculateFreshBandwidthContributorShare({grossMinor,contributorBps,platformBps,partnerBps,currency}){
 safeInt(grossMinor,"grossMinor");for(const [v,n] of [[contributorBps,"contributorBps"],[platformBps,"platformBps"],[partnerBps,"partnerBps"]])safeInt(v,n);
 if(contributorBps+platformBps+partnerBps>10000)throw new Error("Revenue shares cannot exceed 10000 basis points.");
 if(typeof currency!=="string"||!/^[A-Z]{3}$/.test(currency))throw new Error("Currency must be uppercase three-letter code.");
 const gross=BigInt(grossMinor),contributorMinor=Number(gross*BigInt(contributorBps)/10000n),platformMinor=Number(gross*BigInt(platformBps)/10000n),partnerMinor=Number(gross*BigInt(partnerBps)/10000n);
 const remainderMinor=grossMinor-contributorMinor-platformMinor-partnerMinor;
 return{grossMinor,contributorBps,contributorMinor,platformBps,platformMinor,partnerBps,partnerMinor,remainderMinor,currency,balanced:contributorMinor+platformMinor+partnerMinor+remainderMinor===grossMinor,status:"allocated"};
}