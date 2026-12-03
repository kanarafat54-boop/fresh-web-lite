/** Kampala business profile model — local-first, device storage until Supabase. */

export type KampalaArea =
  | "Central / Nakasero"
  | "Kololo / Kamwokya"
  | "Ntinda / Kisaasi"
  | "Wandegeya / Makerere"
  | "Kawempe"
  | "Nansana / Wakiso"
  | "Entebbe road / Najjera"
  | "Makindye / Kabalagala"
  | "Other Kampala"
  | "Outside Kampala";

export type BusinessCategory =
  | "Shop / retail"
  | "Food / restaurant"
  | "Services"
  | "Freelance / professional"
  | "Market stall"
  | "Other";

export type BusinessProfile = {
  id: string;
  businessName: string;
  ownerName: string;
  category: BusinessCategory;
  area: KampalaArea;
  addressNote: string;
  whatsappPhone: string;
  mtnMomoNumber: string;
  airtelMoneyNumber: string;
  hours: string;
  shortDescription: string;
  deliveryNotes: string;
  preferredLogisticsId: string;
  updatedAt: string;
};

export const KAMPALA_AREAS: KampalaArea[] = [
  "Central / Nakasero",
  "Kololo / Kamwokya",
  "Ntinda / Kisaasi",
  "Wandegeya / Makerere",
  "Kawempe",
  "Nansana / Wakiso",
  "Entebbe road / Najjera",
  "Makindye / Kabalagala",
  "Other Kampala",
  "Outside Kampala",
];

export const BUSINESS_CATEGORIES: BusinessCategory[] = [
  "Shop / retail",
  "Food / restaurant",
  "Services",
  "Freelance / professional",
  "Market stall",
  "Other",
];

const STORAGE_KEY = "fwl_business_profile_v1";

export function emptyProfile(): BusinessProfile {
  return {
    id: "local",
    businessName: "",
    ownerName: "",
    category: "Shop / retail",
    area: "Other Kampala",
    addressNote: "",
    whatsappPhone: "",
    mtnMomoNumber: "",
    airtelMoneyNumber: "",
    hours: "Mon–Sat 8:00–18:00",
    shortDescription: "",
    deliveryNotes: "",
    preferredLogisticsId: "safeboda",
    updatedAt: new Date().toISOString(),
  };
}

export function loadBusinessProfile(): BusinessProfile {
  if (typeof window === "undefined") return emptyProfile();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyProfile();
    return { ...emptyProfile(), ...JSON.parse(raw) };
  } catch {
    return emptyProfile();
  }
}

export function saveBusinessProfile(profile: BusinessProfile): BusinessProfile {
  const next = { ...profile, updatedAt: new Date().toISOString() };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export function profileIsComplete(p: BusinessProfile): boolean {
  return Boolean(p.businessName.trim() && (p.whatsappPhone.trim() || p.mtnMomoNumber.trim() || p.airtelMoneyNumber.trim()));
}
