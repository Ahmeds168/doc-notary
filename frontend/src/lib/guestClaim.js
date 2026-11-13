/**
 * The one-time claim token from a guest notarization, kept in this browser until the visitor
 * signs up or signs in. Storage can be unavailable (private mode), so every access is guarded.
 */
const KEY = "dn-guest-claim";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function saveGuestClaim({ claimToken, documentHash }) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ claimToken, documentHash, savedAt: Date.now() }));
  } catch {
    /* storage unavailable: the record still exists, it just can't be claimed later */
  }
}

export function readGuestClaim() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!data?.claimToken || Date.now() - (data.savedAt ?? 0) > MAX_AGE_MS) return null;
    return data;
  } catch {
    return null;
  }
}

export function clearGuestClaim() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
