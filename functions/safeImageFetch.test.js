"use strict";
// node functions/safeImageFetch.test.js — the caller-URL image fetcher.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {fetchTrustedImage} = require("./safeImageFetch");

const OK_URL = "https://firebasestorage.googleapis.com/v0/b/x/o/a.png?alt=media";
function fakeFetch({status = 200, body = Buffer.from("png"), headers = {}} = {}) {
  const calls = [];
  const impl = async (url, opts) => {
    calls.push({url, opts});
    return {
      ok: status >= 200 && status < 300,
      headers: {get: (k) => headers[k.toLowerCase()] ?? null},
      arrayBuffer: async () => body,
    };
  };
  impl.calls = calls;
  return impl;
}

const tests = [];
const test = (n, f) => tests.push([n, f]);

test("refuses hosts outside our Storage without fetching", async () => {
  for (const url of [
    "http://169.254.169.254/computeMetadata/v1/",
    "https://evil.example.com/a.png",
    "http://firebasestorage.googleapis.com/a.png",
    "https://firebasestorage.googleapis.com.evil.com/a.png",
    "file:///etc/passwd",
    "",
    null,
  ]) {
    const f = fakeFetch();
    assert.equal(await fetchTrustedImage(url, {fetchImpl: f}), null, String(url));
    assert.equal(f.calls.length, 0, `fetched ${url}`);
  }
});

test("fetches a Storage URL with redirects refused and a timeout", async () => {
  const f = fakeFetch({headers: {"content-type": "image/png"}});
  const got = await fetchTrustedImage(OK_URL, {fetchImpl: f});
  assert.equal(got.contentType, "image/png");
  assert.equal(got.buffer.toString(), "png");
  assert.equal(f.calls[0].opts.redirect, "error");
  assert.ok(f.calls[0].opts.signal, "no timeout signal");
});

test("a declared or actual oversize body is refused", async () => {
  assert.equal(await fetchTrustedImage(OK_URL, {fetchImpl: fakeFetch({headers: {"content-length": "999999999"}})}), null);
  assert.equal(await fetchTrustedImage(OK_URL, {maxBytes: 2, fetchImpl: fakeFetch()}), null);
});

test("a body with no declared length stops being read at the cap", async () => {
  let pulled = 0;
  let cancelled = false;
  const body = new ReadableStream({
    pull(c) { pulled += 1; c.enqueue(new Uint8Array(1024)); },
    cancel() { cancelled = true; },
  });
  const f = async () => ({ok: true, headers: {get: () => null}, body});
  assert.equal(await fetchTrustedImage(OK_URL, {maxBytes: 4096, fetchImpl: f}), null);
  assert.ok(cancelled, "the stream was left open");
  assert.ok(pulled < 10, `read ${pulled} chunks of an endless body`);
  const small = new Response(Buffer.from("png"));
  assert.equal((await fetchTrustedImage(OK_URL, {fetchImpl: async () => small})).buffer.toString(), "png");
});

test("a failed or throwing fetch is null, never a throw", async () => {
  assert.equal(await fetchTrustedImage(OK_URL, {fetchImpl: fakeFetch({status: 404})}), null);
  assert.equal(await fetchTrustedImage(OK_URL, {fetchImpl: async () => { throw new Error("x"); }}), null);
});

test("the former raw fetcher now goes through it", () => {
  // geminiClient.js was the other one until it was removed (2026-12).
  for (const rel of ["teacherTools/testPaperImport/rebuildTable.js"]) {
    const src = fs.readFileSync(path.join(__dirname, rel), "utf8");
    assert.match(src, /fetchTrustedImage\(/, rel);
    assert.doesNotMatch(src, /await fetch\((?:url|imageUrl)\)/, `${rel} still fetches a raw URL`);
  }
});

(async () => {
  for (const [n, f] of tests) { await f(); console.log("  ✓", n); }
  console.log(`safe-image-fetch: ${tests.length} tests passed`);
})().catch((e) => { console.error(e); process.exit(1); });
