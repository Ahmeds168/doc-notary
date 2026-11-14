/**
 * Partner (affiliate) links: doc-notary.com/?ref=<code>. The code is remembered in this browser
 * for 60 days and sent once after the visitor signs up or signs in. The server only accepts it
 * for new accounts. Storage can be unavailable, so every access is guarded.
 */
const KEY = "dn-ref";
const MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
const CODE_RE = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;

/** Remember ?ref=<code> from the current address (the latest partner link wins). */
export function captureReferral(search = window.location.search) {
  const code = new URLSearchParams(search).get("ref")?.trim().toLowerCase();
  if (!code || !CODE_RE.test(code)) return null;
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, savedAt: Date.now() }));
  } catch {
    /* ignore */
  }
  return code;
}

export function readReferral() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!data?.code || Date.now() - (data.savedAt ?? 0) > MAX_AGE_MS) return null;
    return data.code;
  } catch {
    return null;
  }
}

export function clearReferral() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
