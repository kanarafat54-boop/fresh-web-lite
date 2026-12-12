export function signFreshCommerceEvent(rawBody:string,secret:string):string;
export function verifyFreshCommerceEventSignature(args:{rawBody:string;signature:string;secret:string}):boolean;