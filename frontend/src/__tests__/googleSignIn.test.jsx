import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const { auth, alertEvent } = vi.hoisted(() => ({
  auth: { signInWithPassword: vi.fn(), signUp: vi.fn(), signInWithOAuth: vi.fn() },
  alertEvent: vi.fn(),
}));
vi.mock("../lib/supabase.js", () => ({ supabase: { auth } }));
vi.mock("../visitAlert.js", () => ({ alertEvent }));

import { AuthPanel } from "../components/AuthPanel.jsx";
import { noteGoogleSignIn, startGoogleSignIn } from "../lib/googleSignIn.js";

beforeEach(() => {
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
  sessionStorage.clear();
  auth.signInWithOAuth.mockReset();
  alertEvent.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("Continue with Google button", () => {
  it("is hidden unless VITE_GOOGLE_SIGNIN=1", () => {
    vi.stubEnv("VITE_GOOGLE_SIGNIN", "");
    render(<AuthPanel reason="Sign in" />);
    expect(screen.queryByRole("button", { name: /continue with google/i })).toBeNull();
    expect(screen.getByLabelText("Email")).toBeTruthy();
  });

  it("shows above the email form and starts Google sign-in back to the current page", async () => {
    vi.stubEnv("VITE_GOOGLE_SIGNIN", "1");
    auth.signInWithOAuth.mockResolvedValue({ data: {}, error: null });
    render(<AuthPanel reason="Sign in" />);
    fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));
    await waitFor(() => expect(auth.signInWithOAuth).toHaveBeenCalledTimes(1));
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: `${window.location.origin}${window.location.pathname}` },
    });
    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(screen.getByText(/continuing with google creates a free account/i)).toBeTruthy();
    expect(sessionStorage.getItem("dn-google-pending")).toBeTruthy();
  });

  it("shows Supabase's error, e.g. when the provider isn't switched on", async () => {
    vi.stubEnv("VITE_GOOGLE_SIGNIN", "1");
    auth.signInWithOAuth.mockResolvedValue({ data: null, error: { message: "Unsupported provider: provider is not enabled" } });
    render(<AuthPanel reason="Sign in" />);
    fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));
    expect(await screen.findByText(/provider is not enabled/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /continue with google/i }).disabled).toBe(false);
  });

  it("shows a friendly error when the request throws", async () => {
    vi.stubEnv("VITE_GOOGLE_SIGNIN", "1");
    auth.signInWithOAuth.mockRejectedValue(new Error("network"));
    render(<AuthPanel reason="Sign in" />);
    fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));
    expect(await screen.findByText(/couldn't reach the sign-in service/i)).toBeTruthy();
  });
});

describe("owner alert after returning from Google", () => {
  const session = (createdAt) => ({ user: { id: "u1", created_at: createdAt } });

  it("sends 'New sign-up' once for an account created during this Google sign-in", async () => {
    await startGoogleSignIn({ auth }, { location: { origin: "https://x.test", pathname: "/" } });
    const started = Number(sessionStorage.getItem("dn-google-pending"));
    expect(noteGoogleSignIn(session(new Date(started + 5000).toISOString()), { now: started + 10000 })).toBe("New sign-up");
    expect(alertEvent).toHaveBeenCalledWith("New sign-up", "Google");
    expect(noteGoogleSignIn(session(new Date(started + 5000).toISOString()), { now: started + 20000 })).toBeNull();
    expect(alertEvent).toHaveBeenCalledTimes(1);
  });

  it("sends 'Signed in' for an existing account", async () => {
    await startGoogleSignIn({ auth }, { location: { origin: "https://x.test", pathname: "/" } });
    const started = Number(sessionStorage.getItem("dn-google-pending"));
    expect(noteGoogleSignIn(session("2026-01-01T00:00:00Z"), { now: started + 1000 })).toBe("Signed in");
  });

  it("does nothing without a pending Google sign-in, or when it is stale", () => {
    expect(noteGoogleSignIn(session("2026-01-01T00:00:00Z"))).toBeNull();
    sessionStorage.setItem("dn-google-pending", String(Date.now() - 60 * 60 * 1000));
    expect(noteGoogleSignIn(session("2026-01-01T00:00:00Z"))).toBeNull();
    expect(alertEvent).not.toHaveBeenCalled();
  });
});
