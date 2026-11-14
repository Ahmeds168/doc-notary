import express from "express";
import { requireAuth } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { rateLimit } from "../lib/rateLimit.js";

const CODE_RE = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;
// A code only sticks to accounts created this recently, so existing customers can't credit one later.
const MAX_ACCOUNT_AGE_DAYS = 7;

/**
 * /api/referral — partner (affiliate) tracking.
 *   POST /attach { code } -> { attached: boolean, reason }
 * The browser remembers ?ref=<code> from a partner link and calls this once after sign-in.
 */
export function createReferralRouter({ auth, store, log }) {
  const router = express.Router();
  const authed = requireAuth(auth, log);
  const limiter = rateLimit({ limit: 10, keyFn: (req) => `referral:${req.user.id}` });

  router.post("/attach", authed, limiter, async (req, res, next) => {
    try {
      const code = typeof req.body?.code === "string" ? req.body.code.trim().toLowerCase() : "";
      if (!CODE_RE.test(code)) throw new HttpError(400, "INVALID_CODE", "That referral code isn't valid.");
      const reason = await store.attachReferral(req.user.id, code, MAX_ACCOUNT_AGE_DAYS).catch((err) => {
        log.error("[referral] attach failed", err);
        throw new HttpError(503, "METADATA_UNAVAILABLE", "Couldn't save the referral right now.");
      });
      res.json({ attached: reason === "ok", reason });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
