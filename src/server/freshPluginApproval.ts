import { createHmac, timingSafeEqual } from "node:crypto";
import { canonicalArgs } from "../features/ai/plugins/freshPlugins.js";

/**
 * Approval tokens bind a user, one action and its exact arguments for a few minutes. A write action only runs with a token
 * that the server issued after the user saw those arguments, so a prompt, a changed field or another user cannot reuse it.
 * Without a configured secret nothing is signed (fail closed).
 */
export const APPROVAL_TTL_MS = 5 * 60_000;

const mac = (secret: string, userId: string, actionId: string, args: unknown, exp: number) =>
  createHmac("sha256", secret).update(`${userId}\n${actionId}\n${canonicalArgs(args)}\n${exp}`).digest("hex");

export function signApproval(secret: string | undefined, userId: string, actionId: string, args: unknown, now = Date.now()): string | null {
  if (!secret || secret.length < 16) return null;
  const exp = now + APPROVAL_TTL_MS;
  return `${exp}.${mac(secret, userId, actionId, args, exp)}`;
}

export function verifyApproval(secret: string | undefined, token: unknown, userId: string, actionId: string, args: unknown, now = Date.now()): boolean {
  if (!secret || secret.length < 16 || typeof token !== "string") return false;
  const [expText, given] = token.split(".");
  const exp = Number(expText);
  if (!Number.isInteger(exp) || exp < now || exp > now + APPROVAL_TTL_MS + 1000 || !given) return false;
  const want = Buffer.from(mac(secret, userId, actionId, args, exp), "hex");
  let have: Buffer;
  try { have = Buffer.from(given, "hex"); } catch { return false; }
  return have.length === want.length && timingSafeEqual(have, want);
}
