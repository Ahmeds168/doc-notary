import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const { track } = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock("@vercel/analytics", () => ({ track }));

import App from "../App.jsx";
import { stubFetch, NETWORK } from "./fetchStub.js";
import { EXAMPLES } from "../components/Examples.jsx";
import { SEGMENTS, STORAGE_KEY, orderExamples, pickSegment, readInterest } from "../lib/personalize.js";

const TRACKER = readFileSync(resolve(process.cwd(), "public/interest.js"), "utf8");
const runTracker = (url) => {
  window.history.replaceState(null, "", url);
  new Function(TRACKER)();
};
const seg = (id) => SEGMENTS.find((s) => s.id === id);

beforeEach(() => {
  localStorage.clear();
  track.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("public/interest.js tracker", () => {
  it("counts page visits and remembers a ?for= link, keeping everything in localStorage", () => {
    runTracker("/guides/can-a-blockchain-timestamp-protect-an-invention/");
    runTracker("/guides/can-a-blockchain-timestamp-protect-an-invention");
    runTracker("/?for=Developers");
    const state = JSON.parse(localStorage.getItem(STORAGE_KEY));
    expect(state.visits["/guides/can-a-blockchain-timestamp-protect-an-invention"]).toBe(2);
    expect(state.visits["/"]).toBe(1);
    expect(state.pinned).toBe("developers");
  });

  it("?for=all and ?for=none clear the pin; junk is cleaned", () => {
    runTracker("/?for=legal");
    runTracker("/?for=all");
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).pinned).toBe("none");
    runTracker("/?for=<script>x");
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).pinned).toBe("scriptx");
  });

  it("survives broken storage", () => {
    localStorage.setItem(STORAGE_KEY, "{not json");
    expect(() => runTracker("/guides")).not.toThrow();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).visits["/guides"]).toBe(1);
  });
});

describe("pickSegment", () => {
  it("shows the usual page with no pin and no matching reading", () => {
    expect(pickSegment({ visits: {}, pinned: null })).toBeNull();
    expect(pickSegment({ visits: { "/pricing": 3, "/": 5 }, pinned: null })).toBeNull();
  });

  it("a ?for= link wins, by id or alias", () => {
    expect(pickSegment({ visits: {}, pinned: "patents" })).toEqual({ segment: seg("inventors"), source: "link" });
    expect(pickSegment({ visits: { "/docs/mcp": 9 }, pinned: "legal" }).segment.id).toBe("legal");
  });

  it("an unknown ?for= falls back to reading; 'none' always shows the usual page", () => {
    expect(pickSegment({ visits: { "/docs/mcp": 1 }, pinned: "zzz" })).toEqual({ segment: seg("developers"), source: "reading" });
    expect(pickSegment({ visits: { "/docs/mcp": 4 }, pinned: "none" })).toBeNull();
  });

  it("picks the segment whose pages were read most", () => {
    const visits = { "/docs/mcp": 1, "/tools/sha256-checker": 1, "/guides/is-a-blockchain-timestamp-valid-evidence": 3 };
    expect(pickSegment({ visits, pinned: null }).segment.id).toBe("legal");
  });

  it("every segment has copy, a guide and examples that exist", () => {
    const whos = EXAMPLES.map((e) => e.who);
    for (const s of SEGMENTS) {
      expect(s.heroSub.length).toBeGreaterThan(60);
      expect(s.guide.href).toMatch(/^\/(guides|docs)\//);
      expect(s.examples.every((w) => whos.includes(w))).toBe(true);
      expect(s.heroSub).not.toMatch(/notariz|legal proof|guarantee/i);
    }
  });

  it("orderExamples puts the segment's stories first and keeps all of them", () => {
    const ordered = orderExamples(EXAMPLES, seg("legal"));
    expect(ordered.map((e) => e.who).slice(0, 2)).toEqual(["Small business", "Eyewitness"]);
    expect(ordered).toHaveLength(EXAMPLES.length);
    expect(orderExamples(EXAMPLES, null)).toBe(EXAMPLES);
  });

  it("readInterest copes with missing or broken storage", () => {
    localStorage.setItem(STORAGE_KEY, "[1,");
    expect(readInterest()).toEqual({ visits: {}, pinned: null });
  });
});

describe("home page", () => {
  const stub = () =>
    stubFetch({
      "/api/stats": () => ({ body: { totalNotarized: 3 } }),
      "/api/network": () => ({ body: NETWORK }),
    });

  it("first-time visitors see the usual hero and example order, and no event is sent", async () => {
    stub();
    render(<App />);
    expect(screen.getByText(/we seal its SHA-256 fingerprint on Sepolia/)).toBeTruthy();
    expect(screen.queryByText(/Showing examples picked for/)).toBeNull();
    const cards = screen.getAllByRole("listitem").filter((li) => li.className.includes("examples__card"));
    expect(within(cards[0]).getByText("Researcher")).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/3 documents notarized/)).toBeTruthy());
    expect(track).not.toHaveBeenCalledWith("personalised_view", expect.anything());
  });

  it("after reading the invention guide, shows the inventor version and its guide", () => {
    stub();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, visits: { "/guides/can-a-blockchain-timestamp-protect-an-invention": 1 }, pinned: null }));
    render(<App />);
    expect(screen.getByText(/dated, tamper-evident log of your invention notes/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Can a blockchain timestamp protect an invention?" }).getAttribute("href")).toBe(
      "/guides/can-a-blockchain-timestamp-protect-an-invention"
    );
    expect(screen.getByText(/Showing examples picked for inventors/)).toBeTruthy();
    expect(track).toHaveBeenCalledWith("personalised_view", { segment: "inventors", source: "reading" });
  });

  it("removing ?for= keeps other parameters", () => {
    stub();
    runTracker("/?for=creators&ref=abc");
    render(<App />);
    expect(new URLSearchParams(window.location.search).get("for")).toBeNull();
    expect(new URLSearchParams(window.location.search).get("ref")).toBe("abc");
  });

  it("a ?for= link reorders the examples, and the reset brings back the usual page for good", () => {
    stub();
    runTracker("/?for=legal");
    render(<App />);
    let cards = screen.getAllByRole("listitem").filter((li) => li.className.includes("examples__card"));
    expect(within(cards[0]).getByText("Small business")).toBeTruthy();
    expect(track).toHaveBeenCalledWith("personalised_view", { segment: "legal", source: "link" });
    expect(window.location.search).toBe(""); // ?for= is removed once read

    fireEvent.click(screen.getByRole("button", { name: "Show the usual page" }));
    expect(screen.getByText(/we seal its SHA-256 fingerprint on Sepolia/)).toBeTruthy();
    cards = screen.getAllByRole("listitem").filter((li) => li.className.includes("examples__card"));
    expect(within(cards[0]).getByText("Researcher")).toBeTruthy();
    expect(track).toHaveBeenCalledWith("personalised_reset", { segment: "legal" });
    expect(readInterest().pinned).toBe("none");
  });
});
