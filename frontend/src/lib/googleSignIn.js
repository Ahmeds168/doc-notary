import { alertEvent } from "../visitAlert.js";

/**
 * "Continue with Google" through Supabase Auth (Google provider).
 *
 * Hidden unless VITE_GOOGLE_SIGNIN=1, so the button only appears once the Google provider is
 * switched on in Supabase (otherwise Supabase answers "provider is not enabled").
 * Google returns the visitor to the page they started on; that address must be listed under
 * Supabase → Authentication → URL Configuration → Redirect URLs.
 */
export const googleSignInEnabled = () => import.meta.env.VITE_GOOGLE_SIGNIN === "1";

const PENDING_KEY = "dn-google-pending";
const PENDING_MAX_AGE_MS = 15 * 60 * 1000;

export function startGoogleSignIn(client, { location = window.location } = {}) {
  try {
    sessionStorage.setItem(PENDING_KEY, String(Date.now()));
  } catch {
    /* storage can be unavailable; the alert is only a nicety */
  }
  return client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${location.origin}${location.pathname}` },
  });
}

/**
 * Call on Supabase's SIGNED_IN event. Sends the owner alert once for a sign-in that started with
 * the Google button in this tab (not on later token refreshes or ordinary page loads).
 */
export function noteGoogleSignIn(session, { now = Date.now() } = {}) {
  let started = null;
  try {
    started = Number(sessionStorage.getItem(PENDING_KEY));
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    return null;
  }
  if (!started || now - started > PENDING_MAX_AGE_MS) return null;
  const user = session?.user;
  if (!user) return null;
  const createdAt = Date.parse(user.created_at ?? "");
  const isNew = Number.isFinite(createdAt) && createdAt >= started - 60 * 1000;
  const event = isNew ? "New sign-up" : "Signed in";
  alertEvent(event, "Google");
  return event;
}
