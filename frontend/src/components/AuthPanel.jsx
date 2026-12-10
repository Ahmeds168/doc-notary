import { useRef, useState } from "react";
import { Turnstile } from "@marsidev/react-turnstile";
import { supabase } from "../lib/supabase.js";
import "./Panel.css";
import "./AuthPanel.css";
import { alertEvent } from "../visitAlert.js";
import { googleSignInEnabled, startGoogleSignIn } from "../lib/googleSignIn.js";

const CAPTCHA_MESSAGES = {
  failed: "We couldn't load the human check. Check your connection or turn off content blockers for this site, then reload the page.",
  expired: "The human check expired. Please complete it again.",
};

/**
 * Email + password sign in / sign up via Supabase Auth, plus "Continue with Google" when
 * VITE_GOOGLE_SIGNIN=1 (see lib/googleSignIn.js).
 *
 * With VITE_TURNSTILE_SITE_KEY set, a Cloudflare Turnstile widget must be completed first and
 * its single-use token is sent as `captchaToken` (Supabase Auth CAPTCHA protection). Without
 * the key (e.g. local dev) there is no widget and Supabase is called without a token.
 */
export function AuthPanel({ reason, initialMode = "signin" }) {
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  const [mode, setMode] = useState(initialMode === "signup" ? "signup" : "signin"); // signin | signup
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState("idle"); // idle | working | sent
  const [error, setError] = useState(null);
  const [captchaToken, setCaptchaToken] = useState(null);
  const [captchaProblem, setCaptchaProblem] = useState(null); // null | "failed" | "expired"
  const turnstileRef = useRef(null);

  if (!supabase) {
    return (
      <p className="panel__error">
        Sign-in isn't configured for this deployment (missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).
      </p>
    );
  }

  const showGoogle = googleSignInEnabled();

  const continueWithGoogle = async () => {
    setStatus("working");
    setError(null);
    let authError = null;
    try {
      ({ error: authError } = await startGoogleSignIn(supabase));
    } catch {
      authError = { message: "Couldn't reach the sign-in service. Please try again." };
    }
    // On success the browser is already leaving for Google, so only failures land here.
    if (authError) {
      setError(authError.message);
      setStatus("idle");
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setStatus("working");
    setError(null);
    const options = siteKey ? { captchaToken } : undefined;
    let result;
    try {
      result =
        mode === "signin"
          ? await supabase.auth.signInWithPassword({ email, password, options })
          : await supabase.auth.signUp({ email, password, options });
    } catch {
      result = { data: null, error: { message: "Couldn't reach the sign-in service. Please try again." } };
    } finally {
      // Tokens are single-use: always get a fresh one for the next attempt.
      if (siteKey) {
        setCaptchaToken(null);
        turnstileRef.current?.reset();
      }
    }
    const { data, error: authError } = result;
    if (authError) {
      setError(authError.message);
      setStatus("idle");
      return;
    }
    // Supabase doesn't error on an already-registered email (it hides which emails exist):
    // it returns a placeholder user with no identities. Say so and switch to sign-in.
    if (mode === "signup" && Array.isArray(data?.user?.identities) && data.user.identities.length === 0) {
      setMode("signin");
      setError("An account with this email already exists. Sign in instead.");
      setStatus("idle");
      return;
    }
    alertEvent(mode === "signup" ? "New sign-up" : "Signed in", mode === "signup" && !data?.session ? "Confirmation email sent" : "");
    // With email confirmation enabled, sign-up returns no session until the link is clicked.
    setStatus(mode === "signup" && !data?.session ? "sent" : "idle");
  };

  return (
    <form className="auth-panel" onSubmit={submit}>
      <p className="auth-panel__reason">{reason}</p>
      <div className="panel__mode-toggle">
        <button type="button" className={mode === "signin" ? "is-active" : ""} onClick={() => setMode("signin")}>
          Sign in
        </button>
        <button type="button" className={mode === "signup" ? "is-active" : ""} onClick={() => setMode("signup")}>
          Create account
        </button>
      </div>
      {showGoogle && (
        <>
          <button
            type="button"
            className="auth-panel__google"
            onClick={continueWithGoogle}
            disabled={status === "working"}
          >
            <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            Continue with Google
          </button>
          <p className="auth-panel__consent">
            New to Doc Notary? Continuing with Google creates a free account, and you agree to the{" "}
            <a href="/terms">Terms of Service</a> and <a href="/privacy">Privacy Policy</a>.
          </p>
          <p className="auth-panel__divider"><span>or use email</span></p>
        </>
      )}
      <label className="auth-panel__field">
        <span>Email</span>
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="auth-panel__field">
        <span>Password</span>
        <input
          type="password"
          autoComplete={mode === "signin" ? "current-password" : "new-password"}
          minLength={8}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {siteKey && (
        <div className="auth-panel__captcha">
          {/* Hidden (not unmounted) when it failed to load, so no empty gap; it reappears if it recovers. */}
          <Turnstile
            hidden={captchaProblem === "failed"}
            ref={turnstileRef}
            siteKey={siteKey}
            options={{ theme: "dark", size: "flexible" }}
            scriptOptions={{ onError: () => setCaptchaProblem("failed") }}
            onSuccess={(token) => {
              setCaptchaToken(token);
              setCaptchaProblem(null);
            }}
            onExpire={() => {
              setCaptchaToken(null);
              setCaptchaProblem("expired");
            }}
            onTimeout={() => {
              setCaptchaToken(null);
              setCaptchaProblem("expired");
            }}
            onError={() => {
              setCaptchaToken(null);
              setCaptchaProblem("failed");
            }}
          />
          {captchaProblem && (
            <p className="panel__error" role="alert">
              {CAPTCHA_MESSAGES[captchaProblem]}
            </p>
          )}
        </div>
      )}
      {mode === "signup" && (
        <p className="auth-panel__consent">
          By creating an account you agree to the <a href="/terms">Terms of Service</a> and{" "}
          <a href="/privacy">Privacy Policy</a>.
        </p>
      )}
      {error && <p className="panel__error">{error}</p>}
      {status === "sent" && <p className="auth-panel__note">Check your inbox to confirm your email, then sign in.</p>}
      <button
        className="panel__submit"
        type="submit"
        disabled={status === "working" || (Boolean(siteKey) && !captchaToken)}
      >
        {status === "working" ? "One moment…" : mode === "signin" ? "Sign in" : "Create free account"}
      </button>
    </form>
  );
}
