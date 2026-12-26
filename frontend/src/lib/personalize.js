import { track } from "@vercel/analytics";
import CONFIG from "../data/personalize.json";

/**
 * Home page personalisation, like the portfolio's: public/interest.js records which pages this
 * browser has read and any ?for= link in localStorage ("dn_interest"); this picks the segment to
 * show. A pinned ?for= wins; otherwise the segment with the most visits to its pages; with
 * neither (first visit, search engines) the usual page shows. Nothing leaves the browser except
 * two anonymous Vercel Analytics events naming the segment.
 */
export const STORAGE_KEY = "dn_interest";
export const SEGMENTS = CONFIG.segments;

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
