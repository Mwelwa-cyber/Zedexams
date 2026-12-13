"use strict";

/**
 * The one way a callable fetches a caller-supplied image URL server-side.
 *
 * `rebuildTableFromImage` and the Gemini client (suggestAnswer, removed
 * 2026-12) used to
 * `fetch(url)` whatever the request carried — any host, redirects followed,
 * no timeout, the whole body buffered before the size check. That is an SSRF
 * probe (the metadata service at 169.254.169.254, internal hosts) and a way to
 * hold an instance open on a slow body. Every image these tools legitimately
 * read lives in our own Firebase Storage, so the allow-list is the one the
 * review agents already use (agents/trustedImageHost.js).
 *
 * Returns `{buffer, contentType}` or null — never throws — so each caller
 * keeps its existing "no image, carry on text-only" path.
 */

const {isTrustedImageUrl} = require("./agents/trustedImageHost");

const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_MAX_BYTES = 4 * 1024 * 1024;

async function fetchTrustedImage(url, {
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxBytes = DEFAULT_MAX_BYTES,
} = {}) {
  if (typeof url !== "string" || !isTrustedImageUrl(url)) return null;
  try {
    // redirect:"error" — an allowed host must not be able to bounce the
    // request somewhere the allow-list would have refused.
    const res = await fetchImpl(url, {redirect: "error", signal: AbortSignal.timeout(timeoutMs)});
    if (!res || !res.ok) return null;
    const declared = Number(res.headers?.get?.("content-length"));
    if (Number.isFinite(declared) && declared > maxBytes) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!buffer.length || buffer.length > maxBytes) return null;
    return {buffer, contentType: String(res.headers?.get?.("content-type") || "")};
  } catch {
    return null;
  }
}

module.exports = {fetchTrustedImage, DEFAULT_TIMEOUT_MS, DEFAULT_MAX_BYTES};
