import { normalizeHash } from "./hash.js";
import { BUSINESS } from "./site.js";

export const VERIFY_PATH_PREFIX = "/verify/";

/**
 * Public verify links: /verify/<hash>.
 * Returns null for other paths, { hash } for a valid hash, or { invalid: raw } otherwise.
 */
export function readVerifyRoute(pathname) {
  const match = /^\/verify\/([^/]+)\/?$/.exec(pathname || "");
  if (!match) return null;
  const raw = decodeURIComponent(match[1]);
  const hash = normalizeHash(raw);
  return hash ? { hash } : { invalid: raw };
}

export function verifyPath(hash) {
  return `${VERIFY_PATH_PREFIX}${hash}`;
}

/**
 * Path -> page. No router library: the page is chosen once from location.pathname, and every
 * internal link is a real <a href> (full page load), so pages work when opened directly or crawled.
 */
export const PAGE_PATHS = Object.freeze({
  "/": "home",
  "/pricing": "pricing",
  "/about": "about",
  "/contact": "about",
  "/terms": "terms",
  "/privacy": "privacy",
  "/refund-policy": "refund",
  "/partners": "partners",
});

export const PAGE_META = Object.freeze({
  home: {
    title: "Timestamp a File and Prove It Hasn’t Changed — Free | Doc Notary",
    // Same as index.html. Worded for what people search for: timestamping and checking files.
    description: "Timestamp a document to prove when it existed, and check that a file hasn’t been changed. Doc Notary records its SHA-256 fingerprint on a public blockchain. Verify free.",
  },
  pricing: {
    title: "Pricing — Doc Notary",
    description: "Doc Notary plans: Free and Standard. Verification is free and unlimited, with no account needed.",
  },
  about: {
    title: "About & Contact — Doc Notary",
    description: "Who runs Doc Notary, what it does, who it's for, and how to get in touch.",
  },
  terms: {
    title: "Terms of Service — Doc Notary",
    description: "The terms that apply when you use Doc Notary.",
  },
  privacy: {
    title: "Privacy Policy — Doc Notary",
    description: "What Doc Notary collects, what becomes public on the blockchain, and how to request deletion.",
  },
  partners: {
    title: "Partner Programme — Doc Notary",
    description: "Earn a reward for each paying customer you refer to Doc Notary. How it works, what we pay and the rules.",
  },
  refund: {
    title: "Refund Policy — Doc Notary",
    description: "How refunds and cancellations work for Doc Notary's paid plans.",
  },
  notFound: {
    title: "Page not found — Doc Notary",
    description: "This page doesn't exist on Doc Notary.",
  },
});

/** The page to render for a pathname. Unknown paths are "notFound", never the home page. */
export function resolvePage(pathname) {
  const path = (pathname || "/").replace(/\/+$/, "") || "/";
  // Public verify links and email-confirmation links are handled by the home page.
  if (readVerifyRoute(path) || path === "/auth/confirm") return "home";
  return PAGE_PATHS[path] ?? "notFound";
}

/** The one canonical path for each page (aliases such as /contact point at their main page). */
const CANONICAL_PATHS = Object.freeze({
  home: "/",
  pricing: "/pricing",
  about: "/about",
  terms: "/terms",
  privacy: "/privacy",
  refund: "/refund-policy",
});

/**
 * Canonical URL for the page being shown, or null when there should be none (404s).
 * Every route is served by the same index.html, so this runs in the browser and replaces the
 * homepage canonical that index.html ships with. Without it, /pricing, /about and the legal pages
 * would all tell search engines they are copies of the homepage.
 * A valid /verify/<hash> link is its own canonical page; /auth/confirm and ?query variants
 * of the homepage fold into "/".
 */
export function canonicalUrl(pathname, page) {
  if (page === "notFound") return null;
  if (page === "home") {
    const verify = readVerifyRoute(pathname);
    return `${BUSINESS.siteUrl}${verify?.hash ? verifyPath(verify.hash) : "/"}`;
  }
  return `${BUSINESS.siteUrl}${CANONICAL_PATHS[page]}`;
}

/** True only for the bare homepage, the one page that carries the Organization/SoftwareApplication JSON-LD. */
export function isHomeRoot(pathname) {
  return ((pathname || "/").replace(/\/+$/, "") || "/") === "/";
}
