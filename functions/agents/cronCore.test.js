/**
 * Node test for functions/agents/cronCore.js — the pure decision logic behind
 * the scheduled agent crons. No firebase-admin / firebase-functions
 * dependency, so this runs under plain `node` from the repo root with only
 * the root node_modules present.
 *
 * Run: node functions/agents/cronCore.test.js
 */

const assert = require("node:assert");
const {
  truncateErrorMessage,
  buildFailureJob,
  buildVigilRollup,
  buildTillRollup,
  tillMismatchAlert,
  buildEchoRollup,
  buildMarshalRollup,
  ECHO_DRAFT_SYSTEM_PROMPT,
  buildEchoDraftUserContent,
} = require("./cronCore");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`  ok  ${name}`);
}

const TS = {sentinel: "server-timestamp"}; // opaque injected timestamp value

// ── truncateErrorMessage ────────────────────────────────────────────────────
ok("uses the Error message", truncateErrorMessage(new Error("boom"), 500) === "boom");
ok("stringifies a non-Error", truncateErrorMessage("plain failure", 500) === "plain failure");
ok("stringifies a message-less throw", truncateErrorMessage(42, 500) === "42");
ok("survives null", truncateErrorMessage(null, 500) === "null");
ok("truncates to the given cap", truncateErrorMessage(new Error("x".repeat(600)), 500).length === 500);
ok("respects a smaller cap", truncateErrorMessage(new Error("abcdef"), 3) === "abc");

// ── buildFailureJob ─────────────────────────────────────────────────────────
{
  const job = buildFailureJob({
    agentId: "vigil",
    department: "qaEng",
    runType: "hourly-monitor",
    err: new Error("db down"),
    createdAt: TS,
    runMs: 123,
  });
  ok("failure job carries the agent identity", job.agentId === "vigil" && job.department === "qaEng");
  ok("failure job defaults to status failed", job.status === "failed");
  ok("failure job nests runType under input", job.input.runType === "hourly-monitor");
  ok("failure job records the error message", job.error === "db down");
  ok("failure job is system-created", job.createdBy === "system");
  ok("failure job passes the timestamp sentinel through", job.createdAt === TS);
  ok("failure job carries runMs", job.runMs === 123);
}
{
  const job = buildFailureJob({
    agentId: "till",
    department: "revenue",
    runType: "hourly-reconcile",
    status: "done",
    err: new Error("m".repeat(700)),
    createdAt: TS,
    runMs: 1,
  });
  ok("a caller may state the status", job.status === "done");
  ok("failure error is capped at 500 chars", job.error.length === 500);
}

(async () => {
  // ── rollup builders: identity + status decisions ──────────────────────────
  {
    ok("vigil ok → done", buildVigilRollup({report: {ok: true}, runMs: 1}).status === "done");
    const r = buildVigilRollup({report: {ok: false}, runMs: 2});
    ok("vigil failing → awaiting_approval", r.status === "awaiting_approval");
    ok("vigil rollup shape", r.agentId === "vigil" && r.department === "qaEng" &&
        r.input.runType === "hourly-monitor" && r.output.vigil.ok === false);
  }
  {
    const quiet = {recovered: [], errors: []};
    ok("till quiet run → done", buildTillRollup({summary: quiet, runMs: 1}).status === "done");
    ok("till recovered money → awaiting_approval",
        buildTillRollup({summary: {recovered: [{}], errors: []}, runMs: 1}).status === "awaiting_approval");
    ok("till errors → awaiting_approval",
        buildTillRollup({summary: {recovered: [], errors: [{}]}, runMs: 1}).status === "awaiting_approval");
    const short = {recovered: [], errors: [], amountMismatches: [
      {paymentId: "p1", userId: "u1", reason: "under-collection", charged: 50, collected: 5}]};
    ok("till paid-but-short → awaiting_approval",
        buildTillRollup({summary: short, runMs: 1}).status === "awaiting_approval");
    ok("till paid-but-short alerts ops with the payment and the amounts",
        /p1.*u1.*charged 50, collected 5/.test(tillMismatchAlert(short).lines[0]));
    ok("till with nothing short sends no alert", tillMismatchAlert(quiet) === null);
    const r = buildTillRollup({summary: quiet, runMs: 7});
    ok("till rollup shape", r.agentId === "till" && r.department === "revenue" &&
        r.input.runType === "hourly-reconcile" && r.output.till === quiet && r.runMs === 7);
  }
  {
    ok("echo quiet run → done",
        buildEchoRollup({summary: {processed: 0, errors: []}, runMs: 1}).status === "done");
    ok("echo processed items → awaiting_approval",
        buildEchoRollup({summary: {processed: 3, errors: []}, runMs: 1}).status === "awaiting_approval");
    ok("echo errors → awaiting_approval",
        buildEchoRollup({summary: {processed: 0, errors: ["x"]}, runMs: 1}).status === "awaiting_approval");
    const r = buildEchoRollup({summary: {processed: 0, errors: []}, runMs: 5});
    ok("echo rollup shape", r.agentId === "echo" && r.department === "support" &&
        r.input.runType === "support-triage" && r.output.echo.processed === 0);
  }
  {
    ok("marshal healthy → done", buildMarshalRollup({report: {healthy: true}, runMs: 1}).status === "done");
    const r = buildMarshalRollup({report: {healthy: false}, runMs: 8});
    ok("marshal unhealthy → awaiting_approval", r.status === "awaiting_approval");
    ok("marshal rollup shape", r.agentId === "marshal" && r.department === "qaEng" &&
        r.input.runType === "hourly-supervisor" && r.output.marshal.healthy === false);
  }

  // ── Echo draft prompt ─────────────────────────────────────────────────────
  ok("echo system prompt is the on-brand support persona",
      ECHO_DRAFT_SYSTEM_PROMPT.includes("ZedExams") &&
      ECHO_DRAFT_SYSTEM_PROMPT.includes("The ZedExams Team"));
  {
    const content = buildEchoDraftUserContent({
      kind: "support",
      item: {data: {name: "Chanda", message: "My quiz will not load."}},
    });
    ok("draft content leads with the sender's name", content.startsWith("Name: Chanda\n"));
    ok("draft content carries category and message",
        content.includes("Category: support") && content.includes("My quiz will not load."));
  }
  {
    const content = buildEchoDraftUserContent({kind: "feedback", item: {data: {message: "Great app"}}});
    ok("no name → no Name line", content.startsWith("Category: feedback"));
  }
  {
    const content = buildEchoDraftUserContent({
      kind: "support",
      item: {data: {message: "m".repeat(2000)}},
    });
    ok("message body is capped at 1200 chars", content.endsWith("m".repeat(10)) &&
        content.length === "Category: support\nMessage:\n".length + 1200);
  }
  {
    const content = buildEchoDraftUserContent({kind: "support", item: {}});
    ok("missing data yields an empty message body", content === "Category: support\nMessage:\n");
  }

  console.log(`\ncronCore: all ${passed} assertions passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
