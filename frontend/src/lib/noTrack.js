/**
 * "Don't count my visits": open any page once with ?notrack=1 and this browser stops being counted
 * by Vercel Analytics (?notrack=0 turns it back on). Storage can be unavailable, so it's guarded.
 */
const KEY = "va-notrack";

export function applyNoTrackParam(search = window.location.search) {
  try {
    const value = new URLSearchParams(search).get("notrack");
    if (value === "1") localStorage.setItem(KEY, "1");
    if (value === "0") localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function skipIfNoTrack(event) {
  try {
    return localStorage.getItem(KEY) === "1" ? null : event;
  } catch {
    return event;
  }
}
