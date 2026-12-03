/**
 * Kampala / Uganda logistics partners for local business delivery context.
 * Public research baseline — partnership terms require direct onboarding.
 */

export type LogisticsCoverage = "kampala_metro" | "national" | "multi_city";

export type KampalaLogisticsPartner = {
  id: string;
  name: string;
  coverage: LogisticsCoverage;
  bestFor: string;
  strengths: string[];
  typicalUse: string;
  integrationNote: string;
  status: "primary_local" | "national" | "urban_optional";
};

export const kampalaLogisticsPartners: KampalaLogisticsPartner[] = [
  {
    id: "safeboda",
    name: "SafeBoda (for Business / parcels)",
    coverage: "multi_city",
    bestFor: "Same-day small parcels across Kampala traffic",
    strengths: [
      "Boda last-mile suited to Kampala congestion",
      "Urban coverage including Wakiso, Mukono, Entebbe corridors",
      "Familiar local brand; COD-style flows common in market",
    ],
    typicalUse: "Shop-to-customer parcels, pharmacy runs, document drops",
    integrationNote:
      "Business delivery is usually app/ops onboarding rather than a public open API. Record partner + order id for handoff; automate later if a partner API is granted.",
    status: "primary_local",
  },
  {
    id: "jumia_logistics",
    name: "Jumia Logistics",
    coverage: "national",
    bestFor: "Nationwide e-commerce fulfilment from Kampala hubs",
    strengths: [
      "Warehousing + nationwide reach",
      "COD and tracking app experience",
      "Better for larger or intercity parcels",
    ],
    typicalUse: "Catalog sellers shipping outside Kampala",
    integrationNote:
      "Merchant onboarding via Jumia seller/logistics programmes. Not assumed live-API in this product yet.",
    status: "national",
  },
  {
    id: "glovo",
    name: "Glovo Uganda",
    coverage: "kampala_metro",
    bestFor: "Fast urban food and small retail delivery",
    strengths: ["Same-day urban", "App tracking", "Strong in Kampala core"],
    typicalUse: "Restaurants, small retail same-day",
    integrationNote: "Partner/store onboarding; treat as urban optional rail.",
    status: "urban_optional",
  },
  {
    id: "couriemate",
    name: "CourieMate",
    coverage: "kampala_metro",
    bestFor: "City courier for medium shops",
    strengths: ["Urban focus", "1–2 day style city delivery"],
    typicalUse: "SME parcels within greater Kampala",
    integrationNote: "Commercial onboarding; manual dispatch notes supported in UI.",
    status: "urban_optional",
  },
  {
    id: "boxleo",
    name: "Boxleo Courier",
    coverage: "national",
    bestFor: "Urban + some rural reach",
    strengths: ["Broader reach options", "SME-oriented courier"],
    typicalUse: "Mixed destination shipments",
    integrationNote: "Onboarding-based; no live API assumed here.",
    status: "national",
  },
  {
    id: "self_arrange",
    name: "Self-arrange / boda cash",
    coverage: "kampala_metro",
    bestFor: "Informal same-day when apps are unavailable",
    strengths: ["Immediate", "No platform fee"],
    typicalUse: "Owner calls a trusted rider",
    integrationNote: "Always available fallback. Store rider phone + fee in order notes.",
    status: "primary_local",
  },
];

export function logisticsByStatus(status: KampalaLogisticsPartner["status"]) {
  return kampalaLogisticsPartners.filter((p) => p.status === status);
}
