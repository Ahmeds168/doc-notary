import { Router } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { createRateLimiter } from "./lib/rateLimit.js";

/**
 * Public, read-only MCP server (Streamable HTTP, stateless) with one tool: verify_fingerprint.
 *
 * It exposes the same lookup as GET /api/documents/verify/:hash: the chain is the source of
 * truth, the Supabase transaction hash is optional enrichment. No sign-in, no writes.
 * The on-chain label is deliberately never returned: it is free text that anyone can publish,
 * so passing it to an AI assistant would be a prompt-injection channel.
 */

// Exactly 64 hex characters. No "0x" prefix, no whitespace: the tool is strict on purpose.
export const FINGERPRINT_RE = /^[0-9a-fA-F]{64}$/;

export const TOOL_NAME = "verify_fingerprint";

const TOOL_DESCRIPTION =
  "Check whether a file's SHA-256 fingerprint has been recorded on Doc Notary's public blockchain " +
  "timestamp record. Returns whether it is recorded, when it was recorded (UTC), the transaction " +
  "hash, and a public link anyone can open to verify. " +
  "It proves only that a file with exactly this content existed by the recorded time. It does not " +
  "show who made the file and it is not a legal notarization. " +
  "The input must be the 64-character SHA-256 hex digest of the file, computed by the user; " +
  "never guess or invent one. No account is needed.";

const inputSchema = {
  fingerprint: z
    .string()
    .regex(FINGERPRINT_RE, "Must be exactly 64 hexadecimal characters (SHA-256), with no 0x prefix.")
    .describe("SHA-256 hash of the file as 64 hex characters, e.g. the output of `sha256sum`."),
};

const outputSchema = {
  recorded: z.boolean().describe("True if this fingerprint is recorded on the blockchain."),
  fingerprint: z.string().describe("The fingerprint that was checked, lowercase hex."),
  recordedAt: z.string().nullable().describe("When it was recorded, ISO 8601 UTC. Null if not recorded."),
  transactionHash: z
    .string()
    .nullable()
    .describe("Blockchain transaction hash. Null if not recorded or not yet indexed by Doc Notary."),
  transactionUrl: z.string().nullable().describe("Block explorer link for the transaction, when known."),
  network: z.string().describe("The blockchain network the record lives on."),
  isTestNetwork: z.boolean().describe("True if the network is a test network, not a production chain."),
  verifyUrl: z.string().describe("Public Doc Notary page where anyone can verify this fingerprint."),
  summary: z.string().describe("Plain-language result, including what the record does and does not prove."),
};

// Read-only, repeatable, touches only Doc Notary's own contract and index (a closed set).
export const TOOL_ANNOTATIONS = Object.freeze({
  title: "Verify a file fingerprint",
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
});

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Look up one fingerprint. Chain failures throw; metadata failures only drop the tx hash. */
export async function lookupFingerprint({ fingerprint, config, store, chain, log }) {
  const documentHash = `0x${fingerprint.toLowerCase()}`;
  const onChain = await chain.verify(documentHash); // throws if the node is unreachable

  const base = config.publicAppUrl ?? "https://www.doc-notary.com";
  const verifyUrl = `${base.replace(/\/+$/, "")}/verify/${documentHash}`;
  const network = config.network.name;
  const isTestNetwork = Boolean(config.network.isTestnet);
  const lowerHex = fingerprint.toLowerCase();

  if (!onChain.exists) {
    return {
      recorded: false,
      fingerprint: lowerHex,
      recordedAt: null,
      transactionHash: null,
      transactionUrl: null,
      network,
      isTestNetwork,
      verifyUrl,
      summary:
        "No record of this fingerprint was found on " + network + ". Either the file was never recorded " +
        "with Doc Notary, or the fingerprint does not match the file's exact bytes (any edit changes it).",
    };
  }

  let transactionHash = null;
  try {
    const doc = await withTimeout(store.getDocumentByHash(documentHash), config.supabase.metadataTimeoutMs);
    transactionHash = doc?.tx_hash ?? null;
  } catch (err) {
    log.warn("[mcp] metadata unavailable", err);
  }

  const recordedAt = new Date(Number(onChain.timestamp) * 1000).toISOString();
  const explorer = config.network.explorerUrl?.replace(/\/+$/, "");
  return {
    recorded: true,
    fingerprint: lowerHex,
    recordedAt,
    transactionHash,
    transactionUrl: transactionHash && explorer ? `${explorer}/tx/${transactionHash}` : null,
    network,
    isTestNetwork,
    verifyUrl,
    summary:
      `This fingerprint is recorded on ${network} as of ${recordedAt}. ` +
      "That shows a file with exactly this content existed by then. It does not show who made it, " +
      "and it is not a legal notarization.",
  };
}

/** Human-readable copy of the result, for clients that only show text. */
function textFor(r) {
  const lines = [r.summary];
  if (r.transactionHash) lines.push(`Transaction: ${r.transactionHash}`);
  lines.push(`Verify: ${r.verifyUrl}`);
  return lines.join("\n");
}

function buildServer(deps) {
  const server = new McpServer(
    { name: "doc-notary", title: "Doc Notary", version: "1.0.0" },
    {
      instructions:
        "Doc Notary records SHA-256 fingerprints of files on a public blockchain. Use verify_fingerprint " +
        "to check whether a fingerprint is recorded. Only the user can compute a file's fingerprint.",
    }
  );

  server.registerTool(
    TOOL_NAME,
    {
      title: "Verify a file fingerprint",
      description: TOOL_DESCRIPTION,
      inputSchema,
      outputSchema,
      annotations: TOOL_ANNOTATIONS,
    },
    async ({ fingerprint }) => {
      try {
        const result = await lookupFingerprint({ fingerprint, ...deps });
        return { content: [{ type: "text", text: textFor(result) }], structuredContent: result };
      } catch (err) {
        deps.log.error("[mcp] chain read failed", err);
        return {
          isError: true,
          content: [{ type: "text", text: "The blockchain node is unreachable right now. Please try again shortly." }],
        };
      }
    }
  );
  return server;
}

function jsonRpcError(res, status, code, message) {
  res.status(status).json({ jsonrpc: "2.0", error: { code, message }, id: null });
}

/**
 * Router mounted at /mcp. Stateless: every POST builds a fresh server and transport, so there
 * are no sessions to lose when Render restarts or cold-starts the instance.
 */
export function createMcpRouter({ config, store, chain, log }) {
  const router = Router();
  const deps = { config, store, chain, log };

  // Assistants reach us from shared provider IPs, so the per-IP cap is higher than /verify's,
  // and a global cap protects the RPC quota if one shared IP is not enough to notice abuse.
  const perIp = createRateLimiter({ limit: config.rateLimit.mcpPerMinute });
  const global = createRateLimiter({ limit: config.rateLimit.mcpGlobalPerMinute });

  router.post("/", async (req, res) => {
    if (!perIp.hit(`ip:${req.ip}`) || !global.hit("all")) {
      res.set("Retry-After", "60");
      return jsonRpcError(res, 429, -32000, "Too many requests. Please slow down and try again shortly.");
    }
    const server = buildServer(deps);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      log.error("[mcp] request failed", err);
      if (!res.headersSent) jsonRpcError(res, 500, -32603, "Internal server error.");
    }
  });

  // Stateless server: no server-initiated stream (GET) and no session to end (DELETE).
  const notAllowed = (_req, res) => {
    res.set("Allow", "POST");
    jsonRpcError(res, 405, -32000, "Method not allowed. Send MCP requests with POST.");
  };
  router.get("/", notAllowed);
  router.delete("/", notAllowed);

  return router;
}
