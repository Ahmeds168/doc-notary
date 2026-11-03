import { createSHA256 } from "hash-wasm";

// Above this size the file is hashed in chunks, so multi-gigabyte videos don't have to fit in memory.
const WHOLE_FILE_LIMIT = 128 * 1024 * 1024;
const CHUNK_SIZE = 8 * 1024 * 1024;

/**
 * SHA-256 of a File as a 0x-prefixed hex string, matching the contract's ethers.sha256.
 * `onProgress(fraction)` is called while large files are read.
 */
export async function sha256Hex(file, onProgress, { wholeFileLimit = WHOLE_FILE_LIMIT, chunkSize = CHUNK_SIZE } = {}) {
  if (file.size <= wholeFileLimit) {
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    onProgress?.(1);
    return `0x${Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")}`;
  }
  const hasher = await createSHA256();
  hasher.init();
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    const chunk = new Uint8Array(await file.slice(offset, offset + chunkSize).arrayBuffer());
    hasher.update(chunk);
    onProgress?.(Math.min(1, (offset + chunk.length) / file.size));
  }
  return `0x${hasher.digest("hex")}`;
}

/** Accepts 0x-prefixed or bare 64-char hex in any case; returns lowercase 0x form or null. */
export function normalizeHash(input) {
  const match = /^(0x)?([0-9a-fA-F]{64})$/.exec(String(input ?? "").trim());
  return match ? `0x${match[2].toLowerCase()}` : null;
}

export function truncateHash(hash, chars = 6) {
  if (!hash) return "";
  return `${hash.slice(0, 2 + chars)}…${hash.slice(-chars)}`;
}

export function truncateAddress(address, chars = 4) {
  if (!address) return "";
  return `${address.slice(0, 2 + chars)}…${address.slice(-chars)}`;
}

export function formatTimestamp(unixSeconds) {
  if (!unixSeconds) return "—";
  return new Date(unixSeconds * 1000).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
