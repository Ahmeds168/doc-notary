import { afterEach, describe, expect, it } from "vitest";
import { captureReferral, readReferral, clearReferral } from "../lib/referral.js";

afterEach(clearReferral);

describe("partner links", () => {
  it("remembers a valid ?ref code, lower-cased", () => {
    expect(captureReferral("?ref=Bilal")).toBe("bilal");
    expect(readReferral()).toBe("bilal");
  });

  it("ignores missing or malformed codes and keeps the earlier one", () => {
    captureReferral("?ref=ayesha");
    expect(captureReferral("?ref=<script>")).toBeNull();
    expect(captureReferral("?utm_source=x")).toBeNull();
    expect(readReferral()).toBe("ayesha");
  });
});
