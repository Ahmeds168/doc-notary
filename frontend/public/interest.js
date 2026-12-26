/*
 * Doc Notary interest tracker (same idea as the portfolio's InterestTracker).
 * Runs on every page, but only after the visitor agreed on the home page ("dn_consent" = "yes"):
 * counts which pages this browser has read, and remembers a ?for= link (?for=all or ?for=none
 * clears it). Everything stays in this browser's localStorage under "dn_interest"; nothing is
 * sent anywhere. Without consent it stores nothing (a ?for= link still works for that one view). The home page reads it to pick which examples and
 * guide to show first (src/lib/personalize.js).
 */
(function () {
  try {
    if (localStorage.getItem("dn_consent") !== "yes") return;
    var KEY = "dn_interest";
    var state = {};
    try { state = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { state = {}; }
    var visits = state.visits && typeof state.visits === "object" ? state.visits : {};
    var path = (location.pathname || "/").replace(/\/+$/, "") || "/";
    visits[path] = Math.min((visits[path] || 0) + 1, 99);
    var keys = Object.keys(visits);
    if (keys.length > 40) delete visits[keys[0]];
    var pinned = typeof state.pinned === "string" ? state.pinned : null;
    var forParam = new URLSearchParams(location.search).get("for");
    if (forParam) {
      var v = forParam.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30);
      pinned = v === "all" || v === "none" ? "none" : v || pinned;
    }
    localStorage.setItem(KEY, JSON.stringify({ v: 1, visits: visits, pinned: pinned }));
  } catch {
    /* storage can be blocked; the site works the same without it */
  }
})();
