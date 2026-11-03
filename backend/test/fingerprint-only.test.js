import { test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createHarness, fileBuffer } from "./helpers/harness.js";
import { pdfText } from "./helpers/pdfText.js";
import { hashBuffer } from "../src/lib/contract.js";

const binary = (res, cb) => {
  const chunks = [];
  res.on("data", (c) => chunks.push(c));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
};
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const notarizeHash = (h, token, body) => request(h.app).post("/api/documents/notarize-hash").set(auth(token)).send(body);

test("fingerprint-only records the hash on-chain and stores nothing", async () => {
  const h = await createHarness();
  const { token } = await h.signUp();
  const documentHash = hashBuffer(fileBuffer("raw footage that never leaves the phone"));

  const res = await notarizeHash(h, token, {
    documentHash,
    filename: "protest-clip.mov",
    sizeBytes: 3 * 1024 * 1024 * 1024, // 3 GB: far over any plan's upload limit
    contentType: "video/quicktime",
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.documentHash, documentHash);
  assert.equal(h.storage.calls.put, 0, "nothing uploaded");
  assert.equal(h.storage.objects.size, 0);

  const verify = await request(h.app).get(`/api/documents/verify/${documentHash}`);
  assert.equal(verify.body.verified, true);

  const doc = await h.store.getDocumentByHash(documentHash);
  assert.equal(doc.storage_key, null);
  assert.equal(doc.original_filename, "protest-clip.mov");

  const dl = await request(h.app).get(`/api/documents/${documentHash}/download`).set(auth(token));
  assert.equal(dl.status, 404);
  assert.equal(dl.body.code, "NOT_STORED");
});

test("fingerprint-only counts towards the monthly quota and rejects bad hashes", async () => {
  const h = await createHarness();
  const { token } = await h.signUp(); // Free: 3 a month
  const bad = await notarizeHash(h, token, { documentHash: "not-a-hash" });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.code, "INVALID_HASH");

  for (let i = 0; i < 3; i++) {
    const r = await notarizeHash(h, token, { documentHash: hashBuffer(fileBuffer(`clip ${i}`)) });
    assert.equal(r.status, 201);
  }
  const over = await notarizeHash(h, token, { documentHash: hashBuffer(fileBuffer("clip 4")) });
  assert.equal(over.status, 402);
  assert.equal(over.body.code, "QUOTA_EXCEEDED");

  const anon = await request(h.app).post("/api/documents/notarize-hash").send({ documentHash: hashBuffer(fileBuffer("x")) });
  assert.equal(anon.status, 401);
});

test("a hash that is already notarized is refused, whichever way it was recorded", async () => {
  const h = await createHarness();
  const { token } = await h.signUp();
  const buf = fileBuffer("same bytes");
  const up = await request(h.app).post("/api/documents/notarize").set(auth(token)).attach("file", buf, "a.txt");
  assert.equal(up.status, 201);
  const again = await notarizeHash(h, token, { documentHash: hashBuffer(buf) });
  // Same owner: the existing record is returned (idempotent), never a second transaction.
  assert.ok([201, 409].includes(again.status));
  if (again.status === 201) assert.equal(again.body.operationId, up.body.operationId);

  // Someone else can't claim it.
  const other = await h.signUp();
  const theirs = await notarizeHash(h, other.token, { documentHash: hashBuffer(buf) });
  assert.equal(theirs.status, 409);
});

test("history marks fingerprint-only entries, and the certificate says the owner keeps the original", async () => {
  const h = await createHarness();
  const { token } = await h.signUp("standard");
  const documentHash = hashBuffer(fileBuffer("interview raw"));
  assert.equal((await notarizeHash(h, token, { documentHash, filename: "interview.mp4" })).status, 201);
  const stored = await request(h.app).post("/api/documents/notarize").set(auth(token)).attach("file", fileBuffer("stored file"), "b.txt");
  assert.equal(stored.status, 201);

  const mine = await request(h.app).get("/api/documents/mine").set(auth(token));
  const byHash = Object.fromEntries(mine.body.documents.map((d) => [d.documentHash, d]));
  assert.equal(byHash[documentHash].stored, false);
  assert.equal(byHash[stored.body.documentHash].stored, true);

  const cert = await request(h.app).get(`/api/documents/${documentHash}/certificate`).set(auth(token)).buffer(true).parse(binary);
  assert.equal(cert.status, 200);
  const { pages, text } = await pdfText(cert.body);
  assert.equal(pages, 1);
  assert.ok(text.includes("Kept by the owner (fingerprint only)"));
  assert.ok(text.includes("interview.mp4"));
});
