import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NotarizePanel } from "../components/NotarizePanel.jsx";
import { sha256Hex } from "../lib/hash.js";
import { stubFetch, NETWORK } from "./fetchStub.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const HASH = `0x${"ab".repeat(32)}`;
const confirmed = { operationId: "op-9", documentHash: HASH, outcome: "confirmed", status: "confirmed", txHash: `0x${"cd".repeat(32)}`, timestamp: 1791334703 };
const account = { entitlements: { plan: "free", maxFileSizeBytes: 5 * 1024 * 1024 }, usage: { used: 0, limit: 3 } };

function setup() {
  const fetchMock = stubFetch({
    "/api/network": () => ({ body: NETWORK }),
    "/api/documents/notarize-hash": () => ({ status: 201, body: confirmed }),
    "/api/documents/notarize": () => ({ status: 201, body: confirmed }),
  });
  const view = render(<NotarizePanel session={{ access_token: "tok" }} account={account} />);
  return { fetchMock, ...view };
}

describe("fingerprint-only notarization", () => {
  it("sends only the browser-computed hash, never the file", async () => {
    const { fetchMock, container } = setup();
    const file = new File(["raw footage"], "clip.mov", { type: "video/quicktime" });
    fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [file] } });
    fireEvent.click(screen.getByLabelText(/Record fingerprint only/));
    const submit = await screen.findByRole("button", { name: "Record this file's fingerprint" });
    await waitFor(() => expect(submit.disabled).toBe(false));
    fireEvent.click(submit);

    await screen.findByText(/Doc Notary didn't store a copy/);
    const call = fetchMock.mock.calls.find(([url]) => String(url).includes("/notarize-hash"));
    const body = JSON.parse(call[1].body);
    expect(body).toMatchObject({ documentHash: await sha256Hex(file), filename: "clip.mov", sizeBytes: file.size, contentType: "video/quicktime" });
    expect(fetchMock.mock.calls.some(([url]) => /\/notarize$/.test(String(url)))).toBe(false);
  });

  it("switches to fingerprint-only for a file over the upload limit", async () => {
    const { container } = setup();
    const big = new File(["x"], "long-video.mp4");
    Object.defineProperty(big, "size", { value: 900 * 1024 * 1024 });
    big.arrayBuffer = async () => new ArrayBuffer(1);
    big.slice = () => new Blob(["x"]);
    fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [big] } });
    const box = screen.getByLabelText(/Record fingerprint only/);
    await waitFor(() => expect(box.checked).toBe(true));
    expect(box.disabled).toBe(true);
    expect(await screen.findByText(/over your plan's 5 MB upload limit/)).toBeTruthy();
  });
});

describe("sha256Hex", () => {
  it("gives the same hash in chunks as in one go", async () => {
    const data = new Uint8Array(100_000).map((_, i) => (i * 31) % 251);
    const file = new File([data], "d.bin");
    const whole = await sha256Hex(file);
    const progress = [];
    const chunked = await sha256Hex(file, (p) => progress.push(p), { wholeFileLimit: 0, chunkSize: 4096 });
    expect(chunked).toBe(whole);
    expect(progress.at(-1)).toBe(1);
    expect(progress.length).toBeGreaterThan(10);
  });
});
