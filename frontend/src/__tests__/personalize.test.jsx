import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const { track } = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock("@vercel/analytics", () => ({ track }));

import App from "../App.jsx";
import { stubFetch, NETWORK } from "./fetchStub.js";
import { EXAMPLES } from "../components/Examples.jsx";
import {
  CONSENT_KEY,
  SEGMENTS,
  STORAGE_KEY,
  currentInterest,
  orderExamples,
  pickSegment,
  readConsent,
  readInterest,
} from "../lib/personalize.js";

const TRACKER = readFileSync(resolve(process.cwd(), "public/interest.js"), "utf8");
const runTracker = (url) => {
  window.history.replaceState(null, "", url);
  new Function(TRACKER)();
};
const seg = (id) => SEGMENTS.find((s) => s.id === id);

const agree = () => localStorage.setItem(CONSENT_KEY, "yes");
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
  it("stores nothing until the visitor has agreed", () => {
    runTracker("/guides/can-a-blockchain-timestamp-protect-an-invention?for=inventors");
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    localStorage.setItem(CONSENT_KEY, "no");
    runTracker("/docs/mcp");
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("counts page visits and remembers a ?for= link, keeping everything in localStorage", () => {
    agree();
    runTracker("/guides/can-a-blockchain-timestamp-protect-an-invention/");
    runTracker("/guides/can-a-blockchain-timestamp-protect-an-invention");
    runTracker("/?for=Developers");
    const state = JSON.parse(localStorage.getItem(STORAGE_KEY));
    expect(state.visits["/guides/can-a-blockchain-timestamp-protect-an-invention"]).toBe(2);
    expect(state.visits["/"]).toBe(1);
    expect(state.pinned).toBe("developers");
  });

  it("?for=all and ?for=none clear the pin; junk is cleaned", () => {
    agree();
    runTracker("/?for=legal");
    runTracker("/?for=all");
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).pinned).toBe("none");
    runTracker("/?for=<script>x");
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).pinned).toBe("scriptx");
  });

  it("survives broken storage", () => {
    agree();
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

  it("without consent, only this view's ?for= link counts", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, visits: { "/docs/mcp": 5 }, pinned: "legal" }));
    expect(currentInterest({ search: "" })).toEqual({ visits: {}, pinned: null });
    expect(currentInterest({ search: "?for=Patents" })).toEqual({ visits: {}, pinned: "patents" });
    agree();
    expect(currentInterest({ search: "" }).pinned).toBe("legal");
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
    localStorage.setItem(CONSENT_KEY, "no");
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
    agree();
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
    agree();
    runTracker("/?for=creators&ref=abc");
    render(<App />);
    expect(new URLSearchParams(window.location.search).get("for")).toBeNull();
    expect(new URLSearchParams(window.location.search).get("ref")).toBe("abc");
  });

  it("a ?for= link reorders the examples, and the reset brings back the usual page for good", () => {
    stub();
    agree();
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

  it("asks first-time visitors; picking a reason personalises now and remembers it", () => {
    stub();
    render(<App />);
    const card = screen.getByRole("region", { name: "Show me what's relevant to me" });
    expect(within(card).getByText(/nothing is sent to us/)).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Protecting an invention" }));
    expect(screen.queryByRole("region", { name: "Show me what's relevant to me" })).toBeNull();
    expect(screen.getByText(/dated, tamper-evident log of your invention notes/)).toBeTruthy();
    expect(readConsent()).toBe("yes");
    expect(readInterest().pinned).toBe("inventors");
    expect(track).toHaveBeenCalledWith("personalise_consent", { answer: "yes", segment: "inventors" });
    expect(track).toHaveBeenCalledWith("personalised_view", { segment: "inventors", source: "choice" });
  });

  it("'No thanks' stores nothing but the answer, and the card stays away", () => {
    stub();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, visits: { "/docs/mcp": 2 }, pinned: null }));
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "No thanks" }));
    expect(readConsent()).toBe("no");
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(screen.getByText(/we seal its SHA-256 fingerprint on Sepolia/)).toBeTruthy();
    cleanup();
    render(<App />);
    expect(screen.queryByRole("region", { name: "Show me what's relevant to me" })).toBeNull();
  });

  it("'Just remember what I read' agrees without changing the page", () => {
    stub();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Just remember what I read" }));
    expect(readConsent()).toBe("yes");
    expect(screen.queryByText(/Showing examples picked for/)).toBeNull();
    runTracker("/docs/mcp");
    expect(readInterest().visits["/docs/mcp"]).toBe(1);
  });

  it("a ?for= link works for that view even without consent, and stores nothing", () => {
    stub();
    window.history.replaceState(null, "", "/?for=developers");
    render(<App />);
    expect(screen.getByText(/read-only MCP server/)).toBeTruthy();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("saying no later turns the personalised page off straight away", () => {
    stub();
    agree();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, visits: {}, pinned: "legal" }));
    window.history.replaceState(null, "", "/?personalise=1");
    render(<App />);
    expect(screen.getByText(/Record the signed version of a contract/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "No thanks" }));
    expect(screen.getByText(/we seal its SHA-256 fingerprint on Sepolia/)).toBeTruthy();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("the footer's Personalisation link asks again", () => {
    stub();
    localStorage.setItem(CONSENT_KEY, "no");
    window.history.replaceState(null, "", "/?personalise=1");
    render(<App />);
    expect(screen.getByRole("region", { name: "Show me what's relevant to me" })).toBeTruthy();
    expect(window.location.search).toBe("");
    expect(screen.getByRole("link", { name: "Personalisation" }).getAttribute("href")).toBe("/?personalise=1");
  });
});
