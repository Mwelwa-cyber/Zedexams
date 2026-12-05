"use strict";
// node functions/messagingHandlers.expiryWindow.test.js
//
// sendExpiryReminders pages 200 users. With only an upper bound on
// subscriptionExpiry the scan returns the oldest expiries first, so a backlog
// of long-lapsed premium accounts filled every page and nobody inside the
// reminder window was reached. Text-level because the handler is built from
// injected Firestore deps with no fake that runs real range ordering.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const src = fs.readFileSync(path.join(__dirname, "messagingHandlers.js"), "utf8");
const start = src.indexOf("sendExpiryReminders:");
assert.ok(start > 0, "sendExpiryReminders not found");
const body = src.slice(start, start + 4000);
const qStart = body.indexOf("const snap = await db.collection(\"users\")");
assert.ok(qStart >= 0, "expiry query not found");
const query = body.slice(qStart, body.indexOf(".get()", qStart));

assert.match(query, /\.where\("subscriptionExpiry",\s*">=",\s*Timestamp\.fromDate\(lapsedCutoff\)\)/,
  "the lower bound of the reminder window must be in the query, not filtered after the page");
assert.match(query, /\.where\("subscriptionExpiry",\s*"<=",\s*Timestamp\.fromDate\(futureCutoff\)\)/);
assert.match(query, /\.limit\(\d+\)/);
console.log("expiry-reminder-window: 3 assertions passed");
