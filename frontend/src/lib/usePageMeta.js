import { useEffect } from "react";

function setMeta(name, content) {
  let tag = document.head.querySelector(`meta[name="${name}"]`);
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute("name", name);
    document.head.appendChild(tag);
  }
  tag.setAttribute("content", content);
}

function setCanonical(href) {
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!href) {
    link?.remove();
    return;
  }
  if (!link) {
    link = document.createElement("link");
    link.setAttribute("rel", "canonical");
    document.head.appendChild(link);
  }
  link.setAttribute("href", href);
}

/** id of the homepage's Organization + SoftwareApplication JSON-LD in index.html. */
export const HOME_JSON_LD_ID = "ld-home";

/**
 * Sets document.title, the meta description, the canonical link, and (for pages that shouldn't be
 * indexed) robots. index.html ships the homepage's canonical and JSON-LD for crawlers that don't
 * run JavaScript; this replaces the canonical on every other page and drops the homepage JSON-LD
 * from them (jsonLd: false), so no other page claims to be the homepage.
 */
export function usePageMeta({ title, description, noindex = false, canonical = null, jsonLd = false }) {
  useEffect(() => {
    document.title = title;
    setMeta("description", description);
    if (noindex) setMeta("robots", "noindex");
    else document.head.querySelector('meta[name="robots"]')?.remove();
    setCanonical(canonical);
    if (!jsonLd) document.getElementById(HOME_JSON_LD_ID)?.remove();
  }, [title, description, noindex, canonical, jsonLd]);
}
