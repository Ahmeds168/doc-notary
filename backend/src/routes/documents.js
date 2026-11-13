import { Router } from "express";
import { planSizedUpload } from "../middleware/upload.js";
import { requireAuth } from "../lib/auth.js";
import { rateLimit } from "../lib/rateLimit.js";
import { HttpError } from "../lib/errors.js";
import { normalizeHash, parseLabel, parsePagination, sanitizeFilename } from "../lib/validation.js";
import { describeOperation } from "../services/notarization.js";
import { createCertificateService } from "../services/certificates.js";
import { createTurnstileVerifier } from "../lib/turnstile.js";
import { createHash, randomBytes } from "node:crypto";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIME_RE = /^[\w.+-]+\/[\w.+-]+$/;

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error("metadata timeout"), { code: "TIMEOUT" })), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/** Only fields that are already public on-chain (or harmless) — never storage keys, filenames or owners. */
function publicMetadata(doc) {
  return { txHash: doc.tx_hash, blockTimestamp: Number(doc.block_timestamp) };
}

export function createDocumentsRouter({ config, store, chain, storage, auth, entitlements, notarization, log, turnstile }) {
  const router = Router();
  const authed = requireAuth(auth, log);

  const ipKey = (req) => `ip:${req.ip}`;
  const verifyLimiter = rateLimit({ limit: config.rateLimit.verifyPerMinute, keyFn: ipKey });
  const notarizeIpLimiter = rateLimit({ limit: config.rateLimit.notarizePerMinute * 4, keyFn: ipKey });
  const certificateLimiter = rateLimit({ limit: config.rateLimit.verifyPerMinute, keyFn: (req) => `cert:${req.user.id}` });
  const certificates = createCertificateService({ store, chain, config, log });
  const notarizeUserLimiter = rateLimit({ limit: config.rateLimit.notarizePerMinute, keyFn: (req) => `user:${req.user.id}` });

  const loadEntitlements = async (req, _res, next) => {
    try {
      req.entitlements = await entitlements.getEntitlements(req.user.id);
      next();
    } catch (err) {
      log.error("[entitlements] lookup failed", err);
      next(new HttpError(503, "ENTITLEMENTS_UNAVAILABLE", "Couldn't load your plan. Please try again shortly."));
    }
  };

  // Quota + declared size are checked here, before multer reads the body into memory.
  const preflight = async (req, _res, next) => {
    try {
      await notarization.preflight(req.user, req.entitlements, Number(req.get("content-length")));
      next();
    } catch (err) {
      next(err);
    }
  };

  /**
   * POST /api/documents/notarize   (auth required)
   * multipart: file (required), label (optional — published on-chain, empty by default).
   * 201 confirmed | 202 pending/uncertain (poll /operations/:id) | 4xx/5xx with { error, code }.
   * Retrying the same file is idempotent: it resumes the existing operation, never sends a second tx.
   */
  router.post(
    "/notarize",
    notarizeIpLimiter,
    authed,
    notarizeUserLimiter,
    loadEntitlements,
    preflight,
    planSizedUpload("file"),
    async (req, res, next) => {
      try {
        if (!req.file) throw new HttpError(400, "NO_FILE", "No file provided. Use multipart field 'file'.");
        const label = parseLabel(req.body?.label);
        if (!label.ok) throw new HttpError(400, "INVALID_LABEL", "Label must be at most 64 printable characters.");

        const op = await notarization.notarize({
          user: req.user,
          entitlements: req.entitlements,
          label: label.value,
          file: {
            buffer: req.file.buffer,
            size: req.file.size,
            contentType: MIME_RE.test(req.file.mimetype || "") ? req.file.mimetype.slice(0, 255) : "application/octet-stream",
            originalFilename: sanitizeFilename(req.file.originalname),
          },
        });

        const body = describeOperation(op);
        if (body.outcome === "failed") {
          return res.status(502).json({ error: "The notarization transaction failed.", code: "TX_FAILED", ...body });
        }
        res.status(body.outcome === "confirmed" ? 201 : 202).json(body);
      } catch (err) {
        next(err);
      }
    }
  );

  /**
   * POST /api/documents/notarize-hash   (auth required)
   * JSON: { documentHash, label?, filename?, sizeBytes?, contentType? }
   * Fingerprint-only: the browser hashes the file and only the hash is recorded. Nothing is
   * uploaded or stored, so any file size works and there is no original to download later.
   * Same quotas, idempotency and responses as /notarize.
   */
  router.post("/notarize-hash", notarizeIpLimiter, authed, notarizeUserLimiter, loadEntitlements, preflight, async (req, res, next) => {
    try {
      const documentHash = normalizeHash(req.body?.documentHash);
      if (!documentHash) throw new HttpError(400, "INVALID_HASH", "documentHash must be a 0x-prefixed SHA-256 hex string.");
      const label = parseLabel(req.body?.label);
      if (!label.ok) throw new HttpError(400, "INVALID_LABEL", "Label must be at most 64 printable characters.");
      const size = Number(req.body?.sizeBytes);
      const contentType = String(req.body?.contentType ?? "");

      const op = await notarization.notarize({
        user: req.user,
        entitlements: req.entitlements,
        label: label.value,
        fingerprintOnly: true,
        documentHash,
        file: {
          size: Number.isSafeInteger(size) && size >= 0 ? size : null,
          contentType: MIME_RE.test(contentType) ? contentType.slice(0, 255) : null,
          originalFilename: req.body?.filename ? sanitizeFilename(String(req.body.filename)) : null,
        },
      });

      const body = describeOperation(op);
      if (body.outcome === "failed") {
        return res.status(502).json({ error: "The notarization transaction failed.", code: "TX_FAILED", ...body });
      }
      res.status(body.outcome === "confirmed" ? 201 : 202).json(body);
    } catch (err) {
      next(err);
    }
  });

  // ---- Try before sign-up -------------------------------------------------------------------
  const captcha = turnstile ?? createTurnstileVerifier({ secret: config.guest.turnstileSecret });
  const guestSuccesses = new Map(); // ip -> timestamps of successful guest notarizations (24h)
  const DAY_MS = 24 * 60 * 60 * 1000;
  const guestUsedByIp = (ip) => {
    const t = Date.now();
    const recent = (guestSuccesses.get(ip) ?? []).filter((at) => t - at < DAY_MS);
    if (recent.length) guestSuccesses.set(ip, recent);
    else guestSuccesses.delete(ip);
    return recent.length;
  };
  const sha256Hex = (text) => createHash("sha256").update(text).digest("hex");

  /**
   * POST /api/documents/guest/notarize-hash   (no account)
   * JSON: { documentHash, filename?, sizeBytes?, contentType?, turnstileToken? }
   * One fingerprint-only notarization per visitor (per IP per day, plus a global daily cap and the
   * relayer budget). No label: labels are public on-chain. Returns the usual operation body plus a
   * one-time claimToken the browser keeps; signing up and calling /guest/claim moves the record
   * into the new account. Only the token's hash is stored.
   */
  router.post("/guest/notarize-hash", notarizeIpLimiter, async (req, res, next) => {
    try {
      if (!config.guest.enabled || config.guest.dailyLimit === 0) {
        throw new HttpError(403, "GUEST_DISABLED", "Please create a free account to notarize files.");
      }
      const documentHash = normalizeHash(req.body?.documentHash);
      if (!documentHash) throw new HttpError(400, "INVALID_HASH", "documentHash must be a 0x-prefixed SHA-256 hex string.");
      if (!(await captcha.verify(req.body?.turnstileToken, req.ip))) {
        throw new HttpError(400, "CAPTCHA_FAILED", "The bot check didn't pass. Please try again.");
      }
      if (guestUsedByIp(ipKey(req)) >= config.guest.perIpPerDay) {
        throw new HttpError(429, "GUEST_LIMIT", "You've used your free try without an account. Create a free account to record more files.");
      }
      const size = Number(req.body?.sizeBytes);
      const contentType = String(req.body?.contentType ?? "");

      let op = await notarization.notarize({
        user: null,
        entitlements: { plan: "guest", monthlyNotarizations: config.guest.dailyLimit, maxFileSizeBytes: Number.MAX_SAFE_INTEGER },
        maxInFlight: config.guest.maxInFlight,
        label: "",
        fingerprintOnly: true,
        documentHash,
        file: {
          size: Number.isSafeInteger(size) && size >= 0 ? size : null,
          contentType: MIME_RE.test(contentType) ? contentType.slice(0, 255) : null,
          originalFilename: req.body?.filename ? sanitizeFilename(String(req.body.filename)) : null,
        },
      });

      const body = describeOperation(op);
      if (body.outcome === "failed") {
        return res.status(502).json({ error: "The notarization transaction failed.", code: "TX_FAILED", ...body });
      }

      // A fresh guest record gets a claim token. (Someone re-submitting a file another visitor
      // already recorded gets the public result only.)
      let claimToken = null;
      if (!op.user_id && !op.guest_claim_hash) {
        const token = randomBytes(32).toString("hex");
        try {
          await store.updateOperation(op.id, { guest_claim_hash: sha256Hex(token) });
          claimToken = token;
        } catch (err) {
          log.warn(`[guest] couldn't save claim token for operation ${op.id}`, err);
        }
        const list = guestSuccesses.get(ipKey(req)) ?? [];
        list.push(Date.now());
        guestSuccesses.set(ipKey(req), list);
      }

      res.status(body.outcome === "confirmed" ? 201 : 202).json({
        ...body,
        operationId: undefined, // owner-only polling; guests poll the public verify endpoint
        claimToken,
        verifyUrl: `${config.publicAppUrl}/verify/${documentHash}`,
      });
    } catch (err) {
      next(err);
    }
  });

  /** POST /api/documents/guest/claim   (auth required) — JSON: { claimToken } */
  router.post("/guest/claim", notarizeIpLimiter, authed, async (req, res, next) => {
    try {
      const token = typeof req.body?.claimToken === "string" ? req.body.claimToken.trim().toLowerCase() : "";
      if (!/^[0-9a-f]{64}$/.test(token)) throw new HttpError(400, "INVALID_CLAIM", "Invalid claim token.");
      const result = await store.claimGuestNotarization(sha256Hex(token), req.user.id).catch((err) => {
        log.error("[guest] claim failed", err);
        throw new HttpError(503, "METADATA_UNAVAILABLE", "Couldn't save it to your account right now. Please try again.");
      });
      if (!result?.ok) throw new HttpError(404, "CLAIM_NOT_FOUND", "Nothing to claim: it may already be in an account.");
      res.json({ claimed: true, documentHash: result.documentHash });
    } catch (err) {
      next(err);
    }
  });

  /** GET /api/documents/operations/:id — owner-only status polling for pending/uncertain operations. */
  router.get("/operations/:id", authed, async (req, res, next) => {
    try {
      if (!UUID_RE.test(req.params.id)) throw new HttpError(400, "INVALID_ID", "Invalid operation id.");
      let op = await store.getOperation(req.params.id).catch((err) => {
        log.error("[operations] lookup failed", err);
        throw new HttpError(503, "METADATA_UNAVAILABLE", "Status is temporarily unavailable.");
      });
      if (!op || op.user_id !== req.user.id) throw new HttpError(404, "NOT_FOUND", "Operation not found.");
      if (op.status !== "failed" && !(op.status === "confirmed" && op.indexed)) {
        op = await notarization.advance(op).catch(() => op);
      }
      res.json(describeOperation(op));
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/documents/verify/:hash — public, unlimited by plan (rate-limited per IP for abuse only).
   * The chain is the source of truth; Supabase metadata is optional enrichment and its outage
   * never turns a valid proof into an error.
   */
  router.get("/verify/:hash", verifyLimiter, async (req, res, next) => {
    try {
      const documentHash = normalizeHash(req.params.hash);
      if (!documentHash) {
        throw new HttpError(400, "INVALID_HASH", "Invalid hash. Expected a 32-byte SHA-256 hex string.");
      }

      let onChain;
      try {
        onChain = await chain.verify(documentHash);
      } catch (err) {
        log.error("[verify] chain read failed", err);
        throw new HttpError(503, "CHAIN_UNAVAILABLE", "The blockchain node is unreachable. Please try again shortly.");
      }

      let metadata = null;
      let metadataStatus = "not_applicable";
      if (onChain.exists) {
        try {
          const doc = await withTimeout(store.getDocumentByHash(documentHash), config.supabase.metadataTimeoutMs);
          metadata = doc ? publicMetadata(doc) : null;
          metadataStatus = doc ? "available" : "not_indexed";
        } catch (err) {
          log.warn("[verify] metadata unavailable", err);
          metadataStatus = "unavailable";
        }
      }

      res.json({
        documentHash,
        verified: onChain.exists,
        onChain: onChain.exists ? onChain : { exists: false },
        metadata,
        metadataStatus,
      });
    } catch (err) {
      next(err);
    }
  });

  /** GET /api/documents/mine — the caller's own history (plans with the history dashboard). */
  router.get("/mine", authed, loadEntitlements, async (req, res, next) => {
    try {
      if (!req.entitlements.historyDashboard) {
        throw new HttpError(403, "PLAN_REQUIRED", "The history dashboard is part of the Standard plan.", {
          plan: req.entitlements.plan,
        });
      }
      const page = parsePagination(req.query);
      if (!page) throw new HttpError(400, "INVALID_PAGINATION", "limit and offset must be non-negative integers.");

      const { documents, total } = await store.listDocumentsForUser(req.user.id, page).catch((err) => {
        log.error("[mine] listing failed", err);
        throw new HttpError(503, "METADATA_UNAVAILABLE", "History is temporarily unavailable.");
      });
      res.json({
        documents: documents.map((d) => ({
          documentHash: d.document_hash,
          label: d.label,
          originalFilename: d.original_filename,
          txHash: d.tx_hash,
          timestamp: Number(d.block_timestamp),
          fileSizeBytes: d.file_size_bytes,
          contentType: d.content_type,
          stored: Boolean(d.storage_key),
        })),
        total,
        ...page,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/documents/:hash/download — owner-only, short-lived signed URL.
   * Not-yours and doesn't-exist both return 404 so existence isn't leaked. Legacy rows
   * (no owner) are not downloadable by anyone through the API.
   */
  router.get("/:hash/download", authed, async (req, res, next) => {
    try {
      const documentHash = normalizeHash(req.params.hash);
      if (!documentHash) throw new HttpError(400, "INVALID_HASH", "Invalid hash.");

      const doc = await store.getDocumentByHash(documentHash).catch((err) => {
        log.error("[download] lookup failed", err);
        throw new HttpError(503, "METADATA_UNAVAILABLE", "Downloads are temporarily unavailable.");
      });
      if (!doc || !doc.user_id || doc.user_id !== req.user.id) {
        throw new HttpError(404, "NOT_FOUND", "Document not found.");
      }

      if (!doc.storage_key) {
        throw new HttpError(404, "NOT_STORED", "Only this file's fingerprint was recorded, so there's no stored copy to download.");
      }

      const expiresIn = config.downloads.signedUrlTtlSeconds;
      const url = await storage.signedDownloadUrl(doc.storage_key, {
        expiresIn,
        filename: doc.original_filename || `${documentHash}`,
      });
      res.set("Cache-Control", "no-store").json({ url, expiresInSeconds: expiresIn });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/documents/:hash/certificate — owner-only one-page PDF proof certificate.
   * Same existence rules as /download (not yours / missing / legacy => 404); 409 until the
   * operation is confirmed; 403 PLAN_REQUIRED when the plan lacks the `certificates` entitlement.
   */
  router.get("/:hash/certificate", authed, certificateLimiter, loadEntitlements, async (req, res, next) => {
    try {
      const documentHash = normalizeHash(req.params.hash);
      if (!documentHash) throw new HttpError(400, "INVALID_HASH", "Invalid hash.");
      if (!req.entitlements.certificates) {
        throw new HttpError(403, "PLAN_REQUIRED", "Certificates aren't included in your plan.", {
          plan: req.entitlements.plan,
        });
      }

      const { pdf, filename } = await certificates.forOwner(req.user, documentHash);
      res
        .set({
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Content-Length": String(pdf.length),
          "Cache-Control": "no-store",
        })
        .send(pdf);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
