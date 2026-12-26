import { track } from "@vercel/analytics";
import CONFIG from "../data/personalize.json";

/**
 * Home page personalisation, like the portfolio's: public/interest.js records which pages this
 * browser has read and any ?for= link in localStorage ("dn_interest"); this picks the segment to
 * show. Nothing is remembered until the visitor agrees in the home page card (ConsentCard.jsx).
 * A pinned ?for= or a choice in that card wins; otherwise the segment with the most visits to its pages; with
 * neither (first visit, search engines) the usual page shows. Nothing leaves the browser except
 * two anonymous Vercel Analytics events naming the segment.
 */
export const STORAGE_KEY = "dn_interest";
export const CONSENT_KEY = "dn_consent";
export const SEGMENTS = CONFIG.segments;
export const CHOICES = CONFIG.chipOrder.map((id) => CONFIG.segments.find((s) => s.id === id));

/** "yes", "no", or null when the visitor hasn't answered yet. */
export function readConsent(storage = globalThis.localStorage) {
  try {
    const v = storage.getItem(CONSENT_KEY);
    return v === "yes" || v === "no" ? v : null;
  } catch {
    return null;
  }
}

/**
 * Saves the visitor's answer. "yes" (optionally with a chosen segment) starts remembering;
 * "no" also deletes anything remembered so far. null forgets the answer so the card asks again.
 */
export function setConsent(answer, { segmentId = null, storage = globalThis.localStorage } = {}) {
  try {
    if (answer === null) {
      storage.removeItem(CONSENT_KEY);
      storage.removeItem(STORAGE_KEY);
      return;
    }
    storage.setItem(CONSENT_KEY, answer);
    if (answer === "no") {
      storage.removeItem(STORAGE_KEY);
      return;
    }
    const { visits, pinned } = readInterest(storage);
    storage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, visits, pinned: segmentId ?? pinned }));
  } catch {
    /* storage blocked: the choice still applies to this page view */
  }
}

/** What to personalise from: stored reading (only with consent), else just this view's ?for= link. */
export function currentInterest({ storage = globalThis.localStorage, search = globalThis.location?.search ?? "" } = {}) {
  if (readConsent(storage) === "yes") return readInterest(storage);
  const raw = new URLSearchParams(search).get("for");
  const v = raw ? raw.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30) : null;
  return { visits: {}, pinned: v === "all" || v === "none" ? "none" : v };
}

export function readInterest(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage.getItem(STORAGE_KEY) || "{}") || {};
    return {
      visits: raw.visits && typeof raw.visits === "object" ? raw.visits : {},
      pinned: typeof raw.pinned === "string" ? raw.pinned : null,
    };
  } catch {
    return { visits: {}, pinned: null };
  }
}

const pathMatches = (pattern, path) => (pattern.endsWith("-") ? path.startsWith(pattern) : path === pattern);

/** Returns { segment, source: "link" | "reading" } or null for the usual page. */
export function pickSegment({ visits = {}, pinned = null } = {}, segments = SEGMENTS) {
  if (pinned === "none") return null;
  if (pinned) {
    const bySlug = segments.find((s) => s.id === pinned || s.for.includes(pinned));
    if (bySlug) return { segment: bySlug, source: "link" };
  }
  let best = null;
  let bestScore = 0;
  for (const segment of segments) {
    const score = Object.entries(visits).reduce(
      (sum, [path, n]) => sum + (segment.paths.some((p) => pathMatches(p, path)) ? Number(n) || 0 : 0),
      0
    );
    if (score > bestScore) {
      best = segment;
      bestScore = score;
    }
  }
  return best ? { segment: best, source: "reading" } : null;
}

/** "Show the usual page": pins nothing from now on, until a new ?for= link. */
export function resetInterest(storage = globalThis.localStorage) {
  try {
    const { visits } = readInterest(storage);
    storage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, visits, pinned: "none" }));
  } catch {
    /* storage blocked: the reset still applies to this page view */
  }
}

/** Examples in the segment's order first, the rest in their usual order. */
export function orderExamples(examples, segment) {
  if (!segment) return examples;
  const first = segment.examples.map((who) => examples.find((e) => e.who === who)).filter(Boolean);
  return [...first, ...examples.filter((e) => !first.includes(e))];
}

export function trackPersonalisation(name, data) {
  try {
    track(name, data);
  } catch {
    /* analytics must never break the page */
  }
}
