const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Server-side Cloudflare Turnstile check. Without a secret it is switched off (verify always
 * passes), so local development and tests work without Cloudflare.
 */
export function createTurnstileVerifier({ secret, fetchImpl = globalThis.fetch, timeoutMs = 5000 }) {
  return {
    enabled: Boolean(secret),
    async verify(token, remoteIp) {
      if (!secret) return true;
      if (typeof token !== "string" || token.length < 10 || token.length > 4096) return false;
      const body = new URLSearchParams({ secret, response: token });
      if (remoteIp) body.set("remoteip", remoteIp);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetchImpl(SITEVERIFY_URL, { method: "POST", body, signal: controller.signal });
        if (!res.ok) return false;
        const data = await res.json();
        return data?.success === true;
      } catch {
        return false;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
