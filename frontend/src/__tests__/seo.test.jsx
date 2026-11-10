import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import App from "../App.jsx";
import { canonicalUrl, isHomeRoot } from "../lib/routes.js";
import { STANDARD_PRICE } from "../lib/plans.js";
import { BUSINESS } from "../lib/site.js";
import { stubFetch, NETWORK } from "./fetchStub.js";

// vitest runs from the frontend/ directory (jsdom makes import.meta.url an http URL, so no file-relative paths).
const INDEX_HTML = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
const HASH = `0x${"ab".repeat(32)}`;

/** The homepage JSON-LD exactly as index.html ships it. */
function shippedJsonLd() {
  const match = /<script type="application\/ld\+json" id="ld-home">([\s\S]*?)<\/script>/.exec(INDEX_HTML);
  expect(match, "index.html must contain the #ld-home JSON-LD script").toBeTruthy();
  return { raw: match[1], data: JSON.parse(match[1]) };
}

const dollars = (label) => label.replace("US$", "");

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
  document.head.querySelector('link[rel="canonical"]')?.remove();
  document.getElementById("ld-home")?.remove();
});

describe("index.html (what crawlers that don't run JavaScript see)", () => {
  it("has exactly one canonical link, pointing at the homepage", () => {
    const links = INDEX_HTML.match(/<link rel="canonical"[^>]*>/g) ?? [];
    expect(links).toHaveLength(1);
    expect(links[0]).toContain(`href="${BUSINESS.siteUrl}/"`);
  });

  it("ships Organization and SoftwareApplication JSON-LD", () => {
    const { data } = shippedJsonLd();
    const byType = Object.fromEntries(data["@graph"].map((n) => [n["@type"], n]));
    expect(byType.Organization.name).toBe("Doc Notary");
    expect(byType.Organization.url).toBe(`${BUSINESS.siteUrl}/`);
    expect(byType.SoftwareApplication.name).toBe("Doc Notary");
    expect(byType.SoftwareApplication.publisher["@id"]).toBe(byType.Organization["@id"]);
  });

  it("prices in the JSON-LD match plans.js: Free, and Standard monthly and yearly", () => {
    const offers = shippedJsonLd().data["@graph"].find((n) => n["@type"] === "SoftwareApplication").offers;
    const price = (name) => offers.find((o) => o.name === name)?.price;
    expect(price("Free")).toBe("0");
    expect(price("Standard, monthly")).toBe(dollars(STANDARD_PRICE.monthly));
    expect(price("Standard, yearly")).toBe(dollars(STANDARD_PRICE.yearly));
    expect(offers.every((o) => o.priceCurrency === "USD")).toBe(true);
  });

  it("makes no claims it can't back: no ratings or reviews, and says it isn't a legal notarization", () => {
    const { raw } = shippedJsonLd();
    expect(raw).not.toMatch(/aggregateRating|"review"|ratingValue/);
    expect(raw).toMatch(/not a legal notarization/);
  });
});

describe("canonicalUrl", () => {
  it("gives each page its own canonical URL, with aliases pointing at the main page", () => {
    expect(canonicalUrl("/", "home")).toBe(`${BUSINESS.siteUrl}/`);
    expect(canonicalUrl("/auth/confirm", "home")).toBe(`${BUSINESS.siteUrl}/`);
    expect(canonicalUrl("/verify/not-a-hash", "home")).toBe(`${BUSINESS.siteUrl}/`);
    expect(canonicalUrl(`/verify/${HASH.toUpperCase().replace("0X", "0x")}`, "home")).toBe(`${BUSINESS.siteUrl}/verify/${HASH}`);
    expect(canonicalUrl("/pricing", "pricing")).toBe(`${BUSINESS.siteUrl}/pricing`);
    expect(canonicalUrl("/contact", "about")).toBe(`${BUSINESS.siteUrl}/about`);
    expect(canonicalUrl("/refund-policy", "refund")).toBe(`${BUSINESS.siteUrl}/refund-policy`);
    expect(canonicalUrl("/made-up", "notFound")).toBeNull();
  });

  it("treats only the bare homepage as the JSON-LD page", () => {
    expect(isHomeRoot("/")).toBe(true);
    expect(isHomeRoot("")).toBe(true);
    expect(isHomeRoot(`/verify/${HASH}`)).toBe(false);
    expect(isHomeRoot("/auth/confirm")).toBe(false);
    expect(isHomeRoot("/pricing")).toBe(false);
  });
});

describe("per-route head tags", () => {
  /** Mimics the head index.html ships: homepage canonical + JSON-LD, then the app mounts. */
  function renderAt(path) {
    const canonical = document.createElement("link");
    canonical.setAttribute("rel", "canonical");
    canonical.setAttribute("href", `${BUSINESS.siteUrl}/`);
    document.head.appendChild(canonical);
    const ld = document.createElement("script");
    ld.type = "application/ld+json";
    ld.id = "ld-home";
    ld.textContent = "{}";
    document.head.appendChild(ld);

    window.history.replaceState(null, "", path);
    stubFetch({
      "/api/stats": () => ({ body: { totalNotarized: 1 } }),
      "/api/network": () => ({ body: NETWORK }),
    });
    render(<App />);
  }
  const canonicalHref = () => document.head.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null;
  const hasJsonLd = () => document.getElementById("ld-home") !== null;

  it("the homepage keeps its canonical and its JSON-LD", () => {
    renderAt("/");
    expect(canonicalHref()).toBe(`${BUSINESS.siteUrl}/`);
    expect(hasJsonLd()).toBe(true);
  });

  it.each([
    ["/pricing", "/pricing"],
    ["/about", "/about"],
    ["/contact", "/about"],
    ["/terms", "/terms"],
    ["/privacy", "/privacy"],
    ["/refund-policy", "/refund-policy"],
  ])("%s canonicalises to %s and drops the homepage JSON-LD", (path, canonicalPath) => {
    renderAt(path);
    expect(canonicalHref()).toBe(`${BUSINESS.siteUrl}${canonicalPath}`);
    expect(hasJsonLd()).toBe(false);
  });

  it("a verify link is its own canonical page, without the homepage JSON-LD", () => {
    renderAt(`/verify/${HASH}`);
    expect(canonicalHref()).toBe(`${BUSINESS.siteUrl}/verify/${HASH}`);
    expect(hasJsonLd()).toBe(false);
  });

  it("a 404 has no canonical (and stays noindex)", () => {
    renderAt("/definitely-not-a-page");
    expect(canonicalHref()).toBeNull();
    expect(hasJsonLd()).toBe(false);
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex");
  });
});
