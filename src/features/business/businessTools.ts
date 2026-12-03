/**
 * Business tools registry — local Kampala problems first.
 * Only tools marked ready are promoted in the main UI.
 */

export type BusinessToolStatus = "foundation" | "planned" | "reserved" | "shipped";

export type BusinessTool = {
  id: string;
  title: string;
  localProblem: string;
  globalPath: string;
  status: BusinessToolStatus;
  href: string;
};

export const businessTools: BusinessTool[] = [
  {
    id: "profile",
    title: "Business profile",
    localProblem:
      "Many Kampala businesses have no clear digital presence customers can trust.",
    globalPath: "Simple, credible business pages for SMEs anywhere.",
    status: "foundation",
    href: "/business/profile",
  },
  {
    id: "catalog",
    title: "Catalog / price list",
    localProblem:
      "Customers ask ‘what do you have today?’ — answers are scattered across chat.",
    globalPath: "Lightweight product and service lists that stay up to date.",
    status: "planned",
    href: "/business/catalog",
  },
  {
    id: "customer-chat",
    title: "Customer chat assistant",
    localProblem:
      "Owners cannot answer the same questions all day while running the shop.",
    globalPath: "AI-assisted FAQs and replies grounded in the business profile.",
    status: "planned",
    href: "/business/chat",
  },
  {
    id: "payment-request",
    title: "Payment request helper",
    localProblem:
      "Mobile-money payment asks are informal and hard to track.",
    globalPath: "Clear payment requests that work with local rails first.",
    status: "planned",
    href: "/business/payments",
  },
  {
    id: "local-directory",
    title: "Local directory",
    localProblem:
      "Finding a nearby service in Kampala still depends on word of mouth.",
    globalPath: "Discoverable local businesses that can expand city by city.",
    status: "planned",
    href: "/business/directory",
  },
];

export const originNote =
  "Serving from a local user in Kampala, Uganda — solving local problems first, then global issues.";
