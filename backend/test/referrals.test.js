import { test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createHarness } from "./helpers/harness.js";
import { KelviqError } from "../src/lib/kelviq.js";

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const attach = (h, token, code) => request(h.app).post("/api/referral/attach").set(auth(token)).send({ code });

function fakeKelviq() {
  const subscriptions = new Map();
  return {
    subscriptions,
    async getCustomer() { throw new KelviqError("Not found", 404); },
    async createCustomer() { return {}; },
    async updateCustomer() { return {}; },
    async listSubscriptions({ customerId }) { return subscriptions.get(customerId) ?? []; },
    async createCheckoutSession() { return { checkoutUrl: "https://checkout.test" }; },
    async createPortalSession() { return { customerPortalUrl: "https://portal.test" }; },
  };
}

async function setup() {
  const kelviq = fakeKelviq();
  const h = await createHarness({ kelviq });
  await h.pg.db.query("insert into referral_partners (code, name) values ('bilal', 'Bilal'), ('old-partner', 'Old')");
  await h.pg.db.query("update referral_partners set active = false where code = 'old-partner'");
  return { ...h, kelviq };
}

test("a new account keeps the partner code it arrived with, once", async () => {
  const h = await setup();
  const { user, token } = await h.signUp();
  const res = await attach(h, token, "Bilal");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { attached: true, reason: "ok" });
  const { rows } = await h.pg.db.query("select referred_by from profiles where id = $1", [user.id]);
  assert.equal(rows[0].referred_by, "bilal");

  assert.equal((await attach(h, token, "bilal")).body.reason, "already");
});

test("unknown, inactive or malformed codes and old accounts are refused", async () => {
  const h = await setup();
  const { user, token } = await h.signUp();
  assert.equal((await attach(h, token, "nobody")).body.reason, "unknown");
  assert.equal((await attach(h, token, "old-partner")).body.reason, "unknown");
  assert.equal((await attach(h, token, "<script>")).status, 400);
  assert.equal((await request(h.app).post("/api/referral/attach").send({ code: "bilal" })).status, 401);

  await h.pg.db.query("update profiles set created_at = now() - interval '30 days' where id = $1", [user.id]);
  assert.equal((await attach(h, token, "bilal")).body.reason, "too_old");
});

test("the partner is credited once, when a referred account starts paying", async () => {
  const h = await setup();
  const referred = await h.signUp();
  await attach(h, referred.token, "bilal");
  const plain = await h.signUp();

  for (const u of [referred, plain]) {
    h.kelviq.subscriptions.set(u.user.id, [{ status: "ACTIVE", chargePeriod: "YEARLY", plan: { identifier: "standard-plan" } }]);
    await request(h.app).post("/api/billing/sync").set(auth(u.token));
  }
  await request(h.app).post("/api/billing/sync").set(auth(referred.token)); // a second sync adds nothing
  await new Promise((r) => setTimeout(r, 30)); // best-effort write

  const { rows } = await h.pg.db.query("select user_id, partner_code, plan, period from referral_conversions");
  assert.deepEqual(rows, [{ user_id: referred.user.id, partner_code: "bilal", plan: "standard", period: "yearly" }]);
});
