import { afterEach, describe, expect, it } from "vitest";
import { applyNoTrackParam, skipIfNoTrack } from "../lib/noTrack.js";

afterEach(() => localStorage.clear());

describe("don't count my visits", () => {
  it("?notrack=1 drops this browser's analytics events, ?notrack=0 restores them", () => {
    const event = { type: "pageview", url: "https://www.doc-notary.com/" };
    expect(skipIfNoTrack(event)).toBe(event);
    applyNoTrackParam("?notrack=1");
    expect(skipIfNoTrack(event)).toBeNull();
    applyNoTrackParam("?ref=linkedin");
    expect(skipIfNoTrack(event)).toBeNull();
    applyNoTrackParam("?notrack=0");
    expect(skipIfNoTrack(event)).toBe(event);
  });
});
