/**
 * Business details. Change them here only.
 * Pages show only the trading name and country; no personal name appears on the site.
 * When Doc Notary is registered as a business, put the registered business name in legalName.
 */
export const BUSINESS = Object.freeze({
  tradingName: "Doc Notary",
  legalName: "Doc Notary",
  form: "sole proprietorship",
  country: "Pakistan",
  email: "support@doc-notary.com",
  replyTime: "within 2 business days",
  siteUrl: "https://www.doc-notary.com",
});

/** Shown as "Last updated" on Terms, Privacy and Refund Policy. */
export const LEGAL_EFFECTIVE_DATE = "26 December 2026";

export const REFUND_WINDOW = "14 days";

/** Partner (affiliate) programme. Change here and the Partners page follows. */
export const PARTNER = Object.freeze({
  rewardYearly: "US$10",
  rewardMonthly: "US$3",
  minimumPayout: "US$10",
  cookieDays: 60,
  payoutMethods: "Payoneer, bank transfer, or Easypaisa / JazzCash in Pakistan",
});

export const BETA_NOTICE =
  "Doc Notary is in beta. Proofs are currently recorded on the Ethereum Sepolia test network, which may be reset or retired. We plan to move to a production network. When we do, we will re-record the proofs of paying customers on the new network at no extra cost. If Sepolia stops before that, affected paying customers can request a refund for the affected period.";

export const FOOTER_LINKS = Object.freeze([
  { href: "/guides", label: "Guides" },
  { href: "/tools/sha256-checker", label: "SHA-256 checker" },
  { href: "/docs/mcp", label: "MCP server" },
  { href: "/pricing", label: "Pricing" },
  { href: "/about", label: "About & Contact" },
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/refund-policy", label: "Refund Policy" },
  { href: "/partners", label: "Partners" },
  { href: "/?personalise=1", label: "Personalisation" },
]);
