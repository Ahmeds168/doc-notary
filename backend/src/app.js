import express from "express";
import cors from "cors";
import { createMcpRouter } from "./mcp.js";
import { createDocumentsRouter } from "./routes/documents.js";
import { createBillingRouter, createBillingWebhookHandler } from "./routes/billing.js";
import { createReferralRouter } from "./routes/referrals.js";
import { createBilling } from "./services/billing.js";
import { requireAuth } from "./lib/auth.js";
import { HttpError } from "./lib/errors.js";
import { startOfUtcMonth } from "./lib/supabase.js";

const LOCALHOST_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

/** Exact-match allowlist from CORS_ORIGIN, plus localhost when enabled. */
export function isOriginAllowed(origin, corsConfig) {
  if (corsConfig.origins.includes(origin)) return true;
  return corsConfig.allowLocalhost && LOCALHOST_RE.test(origin);
}

/**
 * Build the Express app from injected dependencies, so tests can run it against mocks
 * (no live chain, R2 or Supabase).
 */
export function createApp({ config, store, chain, storage, auth, entitlements, notarization, log, billing, turnstile }) {
  // Billing is optional: without a Kelviq client, checkout answers 503 and plans stay as stored.
  billing ??= createBilling({ config, store, kelviq: null, log });
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);

  app.use(
    cors({
      // Requests without an Origin header (curl, server-to-server) are not subject to CORS.
      origin: (origin, callback) => callback(null, !origin || isOriginAllowed(origin, config.cors)),
      allowedHeaders: ["Authorization", "Content-Type"],
      methods: ["GET", "POST", "OPTIONS"],
      maxAge: 600,
    })
  );
  // Kelviq webhooks need the raw body for signature checks, so they go before express.json().
  app.post("/api/billing/webhook", ...createBillingWebhookHandler({ config, billing, log }));
  app.use(express.json({ limit: "16kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "doc-notary-backend" });
  });

  app.get("/api/stats", async (_req, res, next) => {
    try {
      res.json({ totalNotarized: await chain.totalNotarized() });
    } catch (err) {
      log.error("[stats] chain read failed", err);
      next(new HttpError(503, "CHAIN_UNAVAILABLE", "Stats are temporarily unavailable."));
    }
  });

  /** GET /api/network — public network details for the UI (name, explorer, contract). */
  app.get("/api/network", (_req, res) => {
    res.json({
      name: config.network.name,
      isTestnet: config.network.isTestnet,
      chainId: config.chain.chainId,
      explorerUrl: config.network.explorerUrl ?? null,
      contractAddress: config.chain.contractAddress,
    });
  });

  /** GET /api/me — the signed-in user's plan, entitlements and this month's usage. */
  app.get("/api/me", requireAuth(auth, log), async (req, res, next) => {
    try {
      await billing.syncPlanQuietly(req.user.id); // throttled; falls back to the stored plan
      const [ent, used] = await Promise.all([
        entitlements.getEntitlements(req.user.id),
        store.countMonthlyUsage(req.user.id),
      ]);
      res.json({
        user: req.user,
        plan: ent.plan,
        billing: { enabled: billing.enabled },
        entitlements: ent,
        usage: { used, limit: ent.monthlyNotarizations, periodStart: startOfUtcMonth().toISOString() },
      });
    } catch (err) {
      log.error("[me] lookup failed", err);
      next(new HttpError(503, "ACCOUNT_UNAVAILABLE", "Couldn't load your account. Please try again shortly."));
    }
  });

  // Public read-only MCP server (one tool: verify_fingerprint). No auth, no writes.
  app.use("/mcp", createMcpRouter({ config, store, chain, log }));

  app.use("/api/billing", createBillingRouter({ auth, billing, log }));
  app.use("/api/referral", createReferralRouter({ auth, store, log }));

  app.use(
    "/api/documents",
    createDocumentsRouter({ config, store, chain, storage, auth, entitlements, notarization, log, turnstile })
  );

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found.", code: "NOT_FOUND" });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message, code: err.code, ...err.extra });
    }
    if (err?.type === "entity.parse.failed" || err?.type === "entity.too.large") {
      return res.status(400).json({ error: "Invalid request body.", code: "INVALID_BODY" });
    }
    // Never leak internals: log a redacted summary, return a generic message.
    log.error("[unhandled]", err);
    res.status(500).json({ error: "Internal server error.", code: "INTERNAL" });
  });

  return app;
}
