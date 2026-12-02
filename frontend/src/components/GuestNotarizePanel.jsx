import { useEffect, useRef, useState } from "react";
import { Turnstile } from "@marsidev/react-turnstile";
import { Dropzone } from "./Dropzone.jsx";
import { Seal } from "./Seal.jsx";
import { HashChip } from "./HashChip.jsx";
import { guestNotarizeHash, verifyHash } from "../lib/api.js";
import { sha256Hex, truncateHash, formatTimestamp } from "../lib/hash.js";
import { saveGuestClaim } from "../lib/guestClaim.js";
import { useNetwork, explorerTxUrl } from "../lib/useNetwork.js";
import "./Panel.css";
import { alertEvent } from "../visitAlert.js";

const POLL_INTERVAL_MS = 5000;
const MAX_POLLS = 36; // ~3 minutes

/**
 * Try before sign-up: a visitor without an account records ONE file's fingerprint. The file is
 * hashed here and never uploaded. Afterwards we invite them to create a free account, which
 * claims this record (see lib/guestClaim.js) and unlocks the certificate and history.
 */
export function GuestNotarizePanel({ onWantAccount }) {
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  const [file, setFile] = useState(null);
  const [hash, setHash] = useState(null);
  const [hashProgress, setHashProgress] = useState(null);
  // idle | hashing | submitting | pending | done | conflict | limit | error
  const [status, setStatus] = useState("idle");
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [captchaToken, setCaptchaToken] = useState(null);
  const turnstileRef = useRef(null);
  const pollRef = useRef(null);
  const network = useNetwork();

  useEffect(() => () => clearTimeout(pollRef.current), []);

  const handleFile = async (selected) => {
    setFile(selected);
    setHash(null);
    setResult(null);
    setError(null);
    setStatus("hashing");
    setHashProgress(0);
    try {
      setHash(await sha256Hex(selected, setHashProgress));
      setStatus("idle");
    } catch {
      setError("Couldn't read that file in the browser. Try a different one.");
      setStatus("error");
    } finally {
      setHashProgress(null);
    }
  };

  // Guests can't poll the owner-only operation endpoint; the public verify check works for everyone.
  const pollVerify = (documentHash, attempt = 0) => {
    if (attempt >= MAX_POLLS) return;
    pollRef.current = setTimeout(async () => {
      try {
        const v = await verifyHash(documentHash);
        if (v.verified) {
          setResult((r) => ({
            ...r,
            timestamp: v.onChain?.timestamp ?? v.metadata?.blockTimestamp ?? r?.timestamp,
            txHash: v.metadata?.txHash ?? r?.txHash,
          }));
          setStatus("done");
          return;
        }
      } catch {
        /* keep trying */
      }
      pollVerify(documentHash, attempt + 1);
    }, POLL_INTERVAL_MS);
  };

  const handleRecord = async () => {
    if (!file || !hash) return;
    setStatus("submitting");
    setError(null);
    try {
      const data = await guestNotarizeHash({
        documentHash: hash,
        filename: file.name,
        sizeBytes: file.size,
        contentType: file.type,
        turnstileToken: captchaToken,
      });
      if (data.claimToken) saveGuestClaim({ claimToken: data.claimToken, documentHash: data.documentHash });
      setResult(data);
      alertEvent("Notarized a file", "Guest (no account)");
      if (data.outcome === "confirmed") setStatus("done");
      else {
        setStatus("pending");
        pollVerify(data.documentHash);
      }
    } catch (err) {
      if (err.status === 409) {
        setResult({ documentHash: err.data?.documentHash ?? hash });
        setError("This exact file is already notarized: its proof already exists. Use Verify to see when it was recorded.");
        setStatus("conflict");
      } else if (err.code === "GUEST_LIMIT" || err.code === "GUEST_DISABLED") {
        setError(err.message);
        setStatus("limit");
      } else {
        setError(err.message || "Couldn't record the fingerprint. Please try again.");
        setStatus("error");
      }
    } finally {
      if (siteKey) {
        setCaptchaToken(null);
        turnstileRef.current?.reset();
      }
    }
  };

  const busy = status === "hashing" || status === "submitting" || status === "pending";
  const sealState = status === "submitting" || status === "pending" ? "pressing" : status === "done" ? "verified" : "idle";
  const finished = status === "done" || status === "pending";

  return (
    <div className="panel">
      <div className="panel__form">
        {!finished && (
          <>
            <p className="panel__usage">
              <strong>Try it free, no account needed.</strong> Record one file's fingerprint now.
            </p>
            <Dropzone onFileSelected={handleFile} selectedFile={file} disabled={busy} hint="Any file type and size" />
            <div className="panel__notice">
              <strong>Your file stays on your device.</strong> Its SHA-256 fingerprint is computed here in your
              browser, and only that is published on the public Sepolia blockchain. Keep the original unchanged:
              only a byte-for-byte identical file will match the proof.
            </div>

            {hashProgress != null && hashProgress < 1 && file?.size > 128 * 1024 * 1024 && (
              <p className="panel__muted">Computing fingerprint… {Math.round(hashProgress * 100)}%</p>
            )}
            {hash && (
              <div className="panel__hash-preview">
                <span className="panel__hash-label">SHA-256</span>
                <HashChip value={hash} truncated={truncateHash(hash, 8)} />
              </div>
            )}

            {siteKey && hash && (
              <Turnstile
                ref={turnstileRef}
                siteKey={siteKey}
                options={{ theme: "dark", size: "flexible" }}
                onSuccess={setCaptchaToken}
                onExpire={() => setCaptchaToken(null)}
                onError={() => setCaptchaToken(null)}
              />
            )}

            {error && <p className="panel__error">{error}</p>}

            {status === "limit" || status === "conflict" ? null : (
              <button
                className="panel__submit"
                onClick={handleRecord}
                disabled={!hash || busy || (siteKey && !captchaToken)}
              >
                {status === "submitting" ? "Stamping onto Sepolia…" : "Record its fingerprint, free"}
              </button>
            )}
            {status === "limit" && (
              <button className="panel__submit" onClick={() => onWantAccount("signup")}>
                Create a free account
              </button>
            )}
            <p className="panel__muted">
              Have an account?{" "}
              <button type="button" className="panel__link" onClick={() => onWantAccount("signin")}>
                Sign in
              </button>{" "}
              to store originals, add labels and keep a history.
            </p>
          </>
        )}

        {finished && (
          <div className="panel__result">
            <p className="panel__verdict">
              {status === "done" ? "Recorded. Your file's fingerprint is on the blockchain." : "Sent. Waiting for a block (usually under a minute)…"}
            </p>
            <div className="panel__result-row">
              <span className="panel__result-label">Document hash</span>
              <HashChip value={result?.documentHash} truncated={truncateHash(result?.documentHash, 8)} />
            </div>
            {result?.timestamp && (
              <div className="panel__result-row">
                <span className="panel__result-label">Recorded at</span>
                <span>{formatTimestamp(result.timestamp)}</span>
              </div>
            )}
            {explorerTxUrl(network, result?.txHash) && (
              <div className="panel__result-row">
                <span className="panel__result-label">Transaction</span>
                <a href={explorerTxUrl(network, result.txHash)} target="_blank" rel="noreferrer">
                  View on block explorer ↗
                </a>
              </div>
            )}
            {result?.verifyUrl && (
              <div className="panel__result-row">
                <span className="panel__result-label">Verify link</span>
                <a href={result.verifyUrl}>{result.verifyUrl.replace(/^https?:\/\//, "").slice(0, 40)}…</a>
              </div>
            )}
            <div className="panel__notice">
              <strong>Keep this record:</strong> create a free account now and this notarization moves into it, with
              a downloadable PDF certificate and 3 more files a month. Keep your original file unchanged.
            </div>
            <button className="panel__submit" onClick={() => onWantAccount("signup")}>
              Create a free account to keep it
            </button>
          </div>
        )}
      </div>

      <div className="panel__seal">
        <Seal state={sealState} size={160} />
        {status === "done" && <p className="panel__seal-caption">Sealed on Sepolia</p>}
      </div>
    </div>
  );
}
