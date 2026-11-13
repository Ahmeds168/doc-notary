import { test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createHarness, fileBuffer } from "./helpers/harness.js";
import { hashBuffer } from "../src/lib/contract.js";

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const guestNotarize = (h, body, ip = "203.0.113.7") =>
  request(h.app).post("/api/documents/guest/notarize-hash").set("X-Forwarded-For", ip).send(body);

test("a visitor without an account can record one fingerprint and later claim it", async () => {
  const h = await createHarness();
  const documentHash = hashBuffer(fileBuffer("guest's first file"));

  const res = await guestNotarize(h, { documentHash, filename: "essay.docx", sizeBytes: 1234 });
  assert.equal(res.status, 201);
  assert.equal(res.body.documentHash, documentHash);
  assert.match(res.body.claimToken, /^[0-9a-f]{64}$/);
  assert.equal(res.body.operationId, undefined);
  assert.ok(res.body.verifyUrl.endsWith(`/verify/${documentHash}`));
  assert.equal(h.storage.calls.put, 0, "nothing uploaded");

  const verify = await request(h.app).get(`/api/documents/verify/${documentHash}`);
  assert.equal(verify.body.verified, true);

  // Only the token's hash is stored, never the token.
  const op = await h.store.getActiveOperationByHash(documentHash);
  assert.equal(op.user_id, null);
  assert.ok(op.guest_claim_hash && op.guest_claim_hash !== res.body.claimToken);

  const { user, token } = await h.signUp();
  const claim = await request(h.app).post("/api/documents/guest/claim").set(auth(token)).send({ claimToken: res.body.claimToken });
  assert.equal(claim.status, 200);
  assert.equal(claim.body.documentHash, documentHash);

  const claimed = await h.store.getActiveOperationByHash(documentHash);
  assert.equal(claimed.user_id, user.id);
  assert.equal(claimed.guest_claim_hash, null);
  const doc = await h.store.getDocumentByHash(documentHash);
  assert.equal(doc.user_id, user.id);

  // Single use.
  const other = await h.signUp();
  const again = await request(h.app).post("/api/documents/guest/claim").set(auth(other.token)).send({ claimToken: res.body.claimToken });
  assert.equal(again.status, 404);
});

test("one free try per visitor, and a global daily cap", async () => {
  const h = await createHarness({ env: { GUEST_DAILY_LIMIT: "2", TRUST_PROXY: "1" } });
  const first = await guestNotarize(h, { documentHash: hashBuffer(fileBuffer("a")) }, "198.51.100.1");
  assert.equal(first.status, 201);
  const second = await guestNotarize(h, { documentHash: hashBuffer(fileBuffer("b")) }, "198.51.100.1");
  assert.equal(second.status, 429);
  assert.equal(second.body.code, "GUEST_LIMIT");

  assert.equal((await guestNotarize(h, { documentHash: hashBuffer(fileBuffer("c")) }, "198.51.100.2")).status, 201);
  const capped = await guestNotarize(h, { documentHash: hashBuffer(fileBuffer("d")) }, "198.51.100.3");
  assert.equal(capped.status, 429);
  assert.equal(capped.body.code, "GUEST_LIMIT");

  // Signed-in users are unaffected by the guest cap.
  const { token } = await h.signUp();
  const mine = await request(h.app).post("/api/documents/notarize-hash").set(auth(token)).send({ documentHash: hashBuffer(fileBuffer("e")) });
  assert.equal(mine.status, 201);
});

test("bad input, the bot check and the off switch are enforced", async () => {
  const h = await createHarness({ turnstile: { enabled: true, verify: async (t) => t === "good-token-123" } });
  assert.equal((await guestNotarize(h, { documentHash: "nope" })).body.code, "INVALID_HASH");
  const noCaptcha = await guestNotarize(h, { documentHash: hashBuffer(fileBuffer("x")) });
  assert.equal(noCaptcha.status, 400);
  assert.equal(noCaptcha.body.code, "CAPTCHA_FAILED");
  const ok = await guestNotarize(h, { documentHash: hashBuffer(fileBuffer("x")), turnstileToken: "good-token-123" });
  assert.equal(ok.status, 201);

  const off = await createHarness({ env: { GUEST_NOTARIZE_ENABLED: "false" } });
  assert.equal((await guestNotarize(off, { documentHash: hashBuffer(fileBuffer("y")) })).status, 403);
});

test("a guest can't take over a file that already belongs to an account", async () => {
  const h = await createHarness();
  const { token } = await h.signUp();
  const documentHash = hashBuffer(fileBuffer("owned"));
  assert.equal((await request(h.app).post("/api/documents/notarize-hash").set(auth(token)).send({ documentHash })).status, 201);
  const res = await guestNotarize(h, { documentHash });
  assert.equal(res.status, 409);
  assert.equal(res.body.claimToken, undefined);
});
