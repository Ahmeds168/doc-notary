import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GuestNotarizePanel } from "../components/GuestNotarizePanel.jsx";
import { sha256Hex } from "../lib/hash.js";
import { readGuestClaim, clearGuestClaim } from "../lib/guestClaim.js";
import { stubFetch, NETWORK } from "./fetchStub.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearGuestClaim();
});

const HASH = `0x${"ab".repeat(32)}`;
const TOKEN = "c".repeat(64);

function setup(route) {
  const fetchMock = stubFetch({ "/api/network": () => ({ body: NETWORK }), "/api/documents/guest/notarize-hash": route });
  const onWantAccount = vi.fn();
  const view = render(<GuestNotarizePanel onWantAccount={onWantAccount} />);
  return { fetchMock, onWantAccount, ...view };
}

async function recordFile(container) {
  const file = new File(["my essay"], "essay.docx", { type: "application/msword" });
  fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [file] } });
  const submit = await screen.findByRole("button", { name: "Record its fingerprint, free" });
  await waitFor(() => expect(submit.disabled).toBe(false));
  fireEvent.click(submit);
  return file;
}

describe("try before sign-up", () => {
  it("records only the hash, keeps the claim token, and invites sign-up", async () => {
    const { fetchMock, container, onWantAccount } = setup(() => ({
      status: 201,
      body: { documentHash: HASH, outcome: "confirmed", status: "confirmed", timestamp: 1791334703, claimToken: TOKEN, verifyUrl: `https://www.doc-notary.com/verify/${HASH}` },
    }));
    const file = await recordFile(container);

    await screen.findByText(/Your file's fingerprint is on the blockchain/);
    const call = fetchMock.mock.calls.find(([url]) => String(url).includes("/guest/notarize-hash"));
    const body = JSON.parse(call[1].body);
    expect(body).toMatchObject({ documentHash: await sha256Hex(file), filename: "essay.docx" });
    expect(call[1].headers.Authorization).toBeUndefined();
    expect(readGuestClaim()).toMatchObject({ claimToken: TOKEN, documentHash: HASH });

    fireEvent.click(screen.getByRole("button", { name: "Create a free account to keep it" }));
    expect(onWantAccount).toHaveBeenCalledWith("signup");
  });

  it("after the free try is used, points to a free account", async () => {
    const { container } = setup(() => ({ status: 429, body: { error: "You've used your free try without an account.", code: "GUEST_LIMIT" } }));
    await recordFile(container);
    await screen.findByText(/used your free try/);
    expect(screen.getByRole("button", { name: "Create a free account" })).toBeTruthy();
    expect(readGuestClaim()).toBeNull();
  });
});
