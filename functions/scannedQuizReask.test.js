/**
 * Tests for number-driven re-ask completeness in the scanned-paper importer.
 * Standalone plain-node runner (own async harness) so it doesn't depend on the
 * structure of scannedQuizImport.test.js. Model calls are injected, so it runs
 * with no network and (lazy requires) without functions/node_modules.
 *
 * Run: node functions/scannedQuizReask.test.js
 */

const assert = require("node:assert");
const {
  runScannedQuizImport,
  parseAssistNumbers,
  computeMissingNumbers,
  expectedBatchNumbers,
  extractedNumberSet,
  flattenSectionQuestions,
  buildReaskMessages,
  MAX_REASK_ROUNDS,
  MAX_REASK_NUMBERS,
  REASK_TIME_BUDGET_MS,
} = require("./scannedQuizImport");

const TINY_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const dataUrl = () => `data:image/png;base64,${TINY_PNG}`;
const page = (n) => ({pageNumber: n, dataUrl: dataUrl()});

let passed = 0;
const fails = [];
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log("  ok " + name);
  } catch (err) {
    fails.push(name + ": " + (err && err.message));
    console.log("  FAIL " + name);
  }
}

const sq = (n) => ({
  kind: "standalone",
  question: {sourceQuestionNumber: n, text: "Q" + n, options: ["a", "b", "c", "d"]},
});
const claudeSections = (nums) => ({
  parsed: {
    sections: nums.map((n) => ({
      kind: "standalone",
      question: {sourceQuestionNumber: n, prompt: "Q" + n, options: ["a", "b", "c", "d"]},
    })),
  },
  stopReason: "tool_use",
  model: "test",
});

(async () => {
  console.log("scannedQuizReask");

  await test("parseAssistNumbers sorts, dedups, range-filters", () => {
    assert.deepEqual(parseAssistNumbers('{"questionNumbers":[3,1,2,2,0,9999]}'), [1, 2, 3]);
    assert.deepEqual(parseAssistNumbers("junk"), []);
  });

  await test("computeMissingNumbers finds expected-not-extracted and caps at MAX_REASK_NUMBERS", () => {
    assert.deepEqual(computeMissingNumbers([1, 2, 3, 4], new Set([1, 3])), [2, 4]);
    const big = computeMissingNumbers(
        Array.from({length: MAX_REASK_NUMBERS + 50}, (_, i) => i + 1), new Set());
    assert.equal(big.length, MAX_REASK_NUMBERS);
  });

  await test("extractedNumberSet + flattenSectionQuestions cover passages", () => {
    const sections = [
      sq(1),
      {kind: "passage", questions: [{sourceQuestionNumber: 2, text: "x"}, {sourceQuestionNumber: 3, text: "y"}]},
    ];
    assert.deepEqual([...extractedNumberSet(sections)].sort((a, b) => a - b), [1, 2, 3]);
    assert.equal(flattenSectionQuestions(sections).length, 3);
  });

  await test("buildReaskMessages lists the missing numbers + includes page images", () => {
    const [msg] = buildReaskMessages(
      [{pageNumber: 2, mediaType: "image/png", data: "AAA"}],
      {subject: "English"},
      [21, 22],
    );
    const imgs = msg.content.filter((b) => b.type === "image");
    assert.equal(imgs.length, 1);
    const tail = msg.content[msg.content.length - 1].text;
    assert.ok(/21, 22/.test(tail));
    assert.ok(/English/.test(tail));
  });

  await test("orchestrator re-asks for missing numbers and recovers them", async () => {
    let claudeCalls = 0;
    const result = await runScannedQuizImport(
      {pages: [page(1), page(2)], anthropicKey: "k", openaiKey: "o"},
      {
        callOpenAI: async () => '{"questionNumbers":[1,2,3,4,5]}',
        callClaude: async () => {
          claudeCalls += 1;
          if (claudeCalls === 1) return claudeSections([1, 2, 3]); // missed 4,5
          return claudeSections([4, 5]); // re-ask returns the missing two
        },
      },
    );
    assert.equal(claudeCalls, 2, "should re-ask exactly once");
    assert.equal(result.recovered, 2);
    assert.equal(result.extractedCount, 5, "all 5 questions present after re-ask");
    assert.deepEqual([...extractedNumberSet(result.sections)].sort((a, b) => a - b), [1, 2, 3, 4, 5]);
  });

  await test("orchestrator stops when a re-ask round recovers nothing (no loop)", async () => {
    let claudeCalls = 0;
    const result = await runScannedQuizImport(
      {pages: [page(1)], anthropicKey: "k", openaiKey: "o"},
      {
        callOpenAI: async () => '{"questionNumbers":[1,2,3,4,5]}',
        callClaude: async () => {
          claudeCalls += 1;
          return claudeSections([1, 2, 3]); // never returns 4,5
        },
      },
    );
    assert.equal(claudeCalls, 2, "1 initial + 1 fruitless re-ask, then stop");
    assert.equal(result.recovered, 0);
    assert.equal(result.extractedCount, 3);
  });

  await test("orchestrator does not re-ask without assist numbers", async () => {
    let claudeCalls = 0;
    const result = await runScannedQuizImport(
      {pages: [page(1)], anthropicKey: "k", openaiKey: ""},
      {
        callOpenAI: async () => "{}",
        callClaude: async () => {
          claudeCalls += 1;
          return claudeSections([1, 2, 3]);
        },
      },
    );
    assert.equal(claudeCalls, 1, "no expected-number set → no re-ask");
    assert.equal(result.recovered, 0);
  });

  await test("re-ask respects MAX_REASK_ROUNDS when each round recovers some", async () => {
    let claudeCalls = 0;
    await runScannedQuizImport(
      {pages: [page(1)], anthropicKey: "k", openaiKey: "o"},
      {
        callOpenAI: async () => '{"questionNumbers":[1,2,3,4,5,6,7,8,9,10]}',
        callClaude: async () => {
          claudeCalls += 1;
          const start = (claudeCalls - 1) * 2 + 1; // round 0:[1,2] round 1:[3,4] ...
          return claudeSections([start, start + 1]);
        },
      },
    );
    assert.equal(claudeCalls, 1 + MAX_REASK_ROUNDS, "1 initial + capped re-asks");
  });

  await test("expectedBatchNumbers fills contiguous gaps both models missed", () => {
    // First pass caught 25,26,28,29 (missed 27); the assist saw none of them.
    const exp = expectedBatchNumbers([], new Set([25, 26, 28, 29]));
    assert.deepEqual(exp, [25, 26, 27, 28, 29]);
    assert.deepEqual(computeMissingNumbers(exp, new Set([25, 26, 28, 29])), [27]);
  });

  await test("expectedBatchNumbers unions assist numbers with the contiguous range", () => {
    assert.deepEqual(expectedBatchNumbers([1, 2, 3, 4, 5], new Set([1, 2, 3])), [1, 2, 3, 4, 5]);
  });

  await test("expectedBatchNumbers guards against a single misread huge number", () => {
    // 25 and 400 would span a 375-wide range — the guard drops it.
    assert.deepEqual(expectedBatchNumbers([], new Set([25, 400])), []);
  });

  await test("orchestrator recovers a gap NEITHER model enumerated (contiguous)", async () => {
    let claudeCalls = 0;
    const result = await runScannedQuizImport(
      {pages: [page(1)], anthropicKey: "k", openaiKey: "o"},
      {
        // The assist also misses Q3 (same long-list weakness) — it is NOT in the list.
        callOpenAI: async () => '{"questionNumbers":[1,2,4,5]}',
        callClaude: async () => {
          claudeCalls += 1;
          if (claudeCalls === 1) return claudeSections([1, 2, 4, 5]); // missed 3
          return claudeSections([3]); // re-ask recovers the gap
        },
      },
    );
    assert.equal(result.recovered, 1, "recovered the gap the assist never listed");
    assert.deepEqual([...extractedNumberSet(result.sections)].sort((a, b) => a - b), [1, 2, 3, 4, 5]);
  });

  await test("re-ask loop stops at the time budget and returns the PARTIAL result", async () => {
    // A dense batch whose primary pass already ate the clock: the loop must
    // NOT start another re-ask round and ride into the function deadline (a
    // killed function loses even the questions it extracted). It returns the
    // partial result with a warning instead.
    let claudeCalls = 0;
    let t = 0;
    const result = await runScannedQuizImport(
      {pages: [page(1)], anthropicKey: "k", openaiKey: "o"},
      {
        callOpenAI: async () => '{"questionNumbers":[1,2,3]}',
        callClaude: async () => {
          claudeCalls += 1;
          // The primary pass alone consumes more than the whole budget.
          t += REASK_TIME_BUDGET_MS + 1;
          return claudeSections([1]); // 2 and 3 stay missing
        },
        now: () => t,
      },
    );
    assert.equal(claudeCalls, 1, "no re-ask round starts once the budget is spent");
    assert.equal(result.recovered, 0);
    assert.deepEqual([...extractedNumberSet(result.sections)], [1], "the partial extraction is returned, not lost");
    assert.ok(
      result.warnings.some((w) => /ran out of time/i.test(w)),
      "a clear ran-out-of-time warning is surfaced",
    );
  });

  await test("re-ask rounds still run when there is time left on the clock", async () => {
    let claudeCalls = 0;
    let t = 0;
    const result = await runScannedQuizImport(
      {pages: [page(1)], anthropicKey: "k", openaiKey: "o"},
      {
        callOpenAI: async () => '{"questionNumbers":[1,2]}',
        callClaude: async () => {
          claudeCalls += 1;
          t += 1000; // fast calls — plenty of budget left
          if (claudeCalls === 1) return claudeSections([1]);
          return claudeSections([2]);
        },
        now: () => t,
      },
    );
    assert.equal(claudeCalls, 2, "the re-ask round ran normally");
    assert.equal(result.recovered, 1);
    assert.ok(!result.warnings.some((w) => /ran out of time/i.test(w)));
  });

  console.log("\nscannedQuizReask: " + passed + " passed" + (fails.length ? ", " + fails.length + " FAILED" : ""));
  if (fails.length) {
    fails.forEach((f) => console.log("  - " + f));
    process.exit(1);
  }
})();
