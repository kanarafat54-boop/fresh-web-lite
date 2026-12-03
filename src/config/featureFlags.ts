/**
 * Product feature flags for the local-first business reorganisation.
 *
 * - enabled: shown in main product path
 * - reserved: code kept, hidden from main nav / default routes
 * - off: not offered (may still exist in repo until deleted)
 *
 * Default stance on branch business/local-first-kampala:
 * business tools ON; unfinished platform surfaces RESERVED.
 */

export type FeatureState = "enabled" | "reserved" | "off";

export const featureFlags = {
  /** Primary product: business tools for Kampala → global */
  businessTools: "enabled" as FeatureState,
  businessProfile: "enabled" as FeatureState,
  businessCatalog: "reserved" as FeatureState,
  businessCustomerChat: "reserved" as FeatureState,
  businessPaymentRequest: "enabled" as FeatureState,
  businessLocalDirectory: "reserved" as FeatureState,
  businessLogistics: "enabled" as FeatureState,

  /** Legacy / experimental platform surfaces — reserved, not deleted */
  freshFlow: "reserved" as FeatureState,
  freshShorts: "reserved" as FeatureState,
  freshStudio: "reserved" as FeatureState,
  freshAiLab: "reserved" as FeatureState,
  freshResearch: "reserved" as FeatureState,
  freshTraining: "reserved" as FeatureState,
  freshMail: "reserved" as FeatureState,
  freshTreasury: "reserved" as FeatureState,
  demoGenerators: "off" as FeatureState,
  creatorDemoPages: "reserved" as FeatureState,
} as const;

export type FeatureFlagKey = keyof typeof featureFlags;

export function isFeatureEnabled(key: FeatureFlagKey): boolean {
  return featureFlags[key] === "enabled";
}

export function isFeatureReserved(key: FeatureFlagKey): boolean {
  return featureFlags[key] === "reserved";
}

export function isFeatureVisible(key: FeatureFlagKey): boolean {
  return featureFlags[key] === "enabled";
}
