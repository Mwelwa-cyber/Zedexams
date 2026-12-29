// Plain-node test: node functions/dailyQuiz/boundedReadCore.test.js
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const {forEachDoc, mapInBatches} = require("./boundedReadCore");

let passed = 0;
async function it(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

/** A stand-in for a Firestore query over `ids`, recording every page read. */
function fakeQuery(ids, reads, after = null, max = Infinity) {
  return {
    startAfter: (doc) => fakeQuery(ids, reads, doc.id, max),
    limit: (n) => fakeQuery(ids, reads, after, n),
    get: async () => {
      const from = after === null ? 0 : ids.indexOf(after) + 1;
      const docs = ids.slice(from, from + max).map((id) => ({id}));
      reads.push(docs.length);
      return {docs};
    },
  };
}
const idsUpTo = (n) => Array.from({length: n}, (_, i) => `q${i}`);

(async () => {
  await it("every document is visited once, in order, whatever the size", async () => {
    for (const total of [0, 1, 9, 10, 11, 20, 25]) {
      const reads = [];
      const seen = [];
      await forEachDoc(fakeQuery(idsUpTo(total), reads), (d) => seen.push(d.id), 10);
      assert.deepStrictEqual(seen, idsUpTo(total), `total ${total}`);
      assert.ok(reads.every((n) => n <= 10), `a page of ${Math.max(...reads)} was read`);
    }
  });

  await it("a failed page fails the read rather than returning half the bank", async () => {
    const query = {limit: () => ({get: async () => {
      throw new Error("unavailable");
    }})};
    await assert.rejects(forEachDoc(query, () => {}), /unavailable/);
  });

  await it("mapInBatches keeps the order and never exceeds the limit in flight", async () => {
    let inFlight = 0;
    let most = 0;
    const out = await mapInBatches(idsUpTo(23), async (id) => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      await new Promise((resolve) => setImmediate(resolve));
      inFlight -= 1;
      return id;
    }, 5);
    assert.deepStrictEqual(out, idsUpTo(23));
    assert.strictEqual(most, 5);
    assert.deepStrictEqual(await mapInBatches([], async (x) => x, 5), []);
  });

  await it("the daily pool is read through these, never all at once", () => {
    // Text-level: the service needs firebase-admin, which this test does not load.
    const svc = fs.readFileSync(path.join(__dirname, "dailyQuizService.js"), "utf8");
    const between = (a, b) => svc.slice(svc.indexOf(a), svc.indexOf(b));
    const bank = between("async function fetchBankPool", "async function fetchEligiblePool");
    assert.match(bank, /await forEachDoc\(query,/);
    assert.doesNotMatch(bank, /\.get\(\)/, "fetchBankPool must not read the whole bank in one go");
    const papers = between("async function fetchPastPaperPool", "async function fetchDailyPool");
    assert.match(papers, /await mapInBatches\(papers,/);
    assert.match(papers, /\.limit\(pastPapers\.freeSetLimit\(paper\)\)/);
  });

  console.log(`\nbounded daily-quiz reads: ${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
