/**
 * Node test for the Pause button's server half (circuitBreaker.isAgentPaused).
 *
 * Run: node functions/agents/circuitBreaker.test.js
 */

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const {isAgentPaused} = require("./circuitBreaker");

const dbWith = (data) => ({collection: () => ({doc: () => ({
  get: async () => ({exists: data !== null, data: () => data}),
})})});

(async () => {
  // Only a stated `true` pauses; a failed read answers onError.
  assert.strictEqual(await isAgentPaused(dbWith({paused: true}), "till"), true);
  assert.strictEqual(await isAgentPaused(dbWith({paused: false}), "till"), false);
  assert.strictEqual(await isAgentPaused(dbWith(null), "till"), false);
  const broken = {collection: () => ({doc: () => ({get: async () => {
    throw new Error("fs down");
  }})})};
  assert.strictEqual(await isAgentPaused(broken, "till"), false);
  assert.strictEqual(await isAgentPaused(broken, "till", {onError: true}), true);

  // Every scheduled agent with a Pause button honours it, and before it works.
  const cron = fs.readFileSync(path.join(__dirname, "cron.js"), "utf8");
  for (const id of ["vigil", "till", "echo", "marshal"]) {
    assert.match(
        cron,
        new RegExp(`async \\(\\) => \\{\\n  const db = getFirestore\\(\\);\\n  if \\(await pausedByAdmin\\(db, "${id}"[^\\n]*\\) return;`),
        `${id}'s schedule must check its pause first`,
    );
  }

  console.log("All circuitBreaker tests passed.");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
