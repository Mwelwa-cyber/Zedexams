"use strict";

/**
 * A WhatsApp message that says a child may be in danger never reaches the AI:
 * it gets the helpline and is filed for a person, whether or not the helper is
 * on, and one half failing never stops the other.
 *
 * Runs the real webhook body with Meta, the ledger and the mailer faked.
 *
 *   node functions/learnerSafety/whatsappSafety.test.js
 */

const assert = require("node:assert/strict");
const Module = require("node:module");
const {parseInboundMessages} = require("../metaWhatsAppCore");
const {DISTRESS_REPLY} = require("./learnerSafetyCore");

const CHAT = "whatsappConversations/260970000001";
const WORDS = "my uncle is beating me every night";
let world;

const origLoad = Module._load;
Module._load = function(request, ...rest) {
  if (request === "./metaWhatsApp") {
    return {
      verifyInboundSignature: () => ({configured: true, ok: true}),
      parseInboundMessages,
      normalizeToWhatsApp: (p) => p,
      sendWhatsAppText: async (m) => world.send(m),
    };
  }
  if (request === "./webhookEventLedger") {
    return {claimWebhookEvent: async ({parts}) => {
      const seen = world.claimed.has(parts[0]);
      world.claimed.add(parts[0]);
      return {shouldProcess: !seen};
    }};
  }
  if (request === "./opsAlert") {
    return {sendOpsAlert: async (a) => {
      world.alerts.push(a); return {delivered: true};
    }};
  }
  return origLoad.call(this, request, ...rest);
};

const {buildHttpSurfaceHandlers} = require("../httpSurfaceHandlers");

const ON = {enabled: true};

function newWorld({control = ON, key = "k", reportsDown = false, sendStatus = "sent", audience = "parent"} = {}) {
  world = {
    key, sent: [], alerts: [], ai: [], claimed: new Set(), docs: new Map(), logs: [],
    send: async (m) => {
      world.sent.push(m);
      if (sendStatus === "throw") throw new Error("Meta is down");
      return {status: sendStatus};
    },
  };
  const db = {collection: (c) => ({doc: (id) => ({
    get: async () => (c === "agentControl" ?
      (control === "unreadable" ? Promise.reject(new Error("UNAVAILABLE")) : {exists: Boolean(control), data: () => control}) :
      {exists: world.docs.has(`${c}/${id}`), data: () => world.docs.get(`${c}/${id}`)}),
    set: async (d) => world.docs.set(`${c}/${id}`, d),
    create: async (d) => {
      if (reportsDown) throw new Error("UNAVAILABLE");
      if (world.docs.has(`${c}/${id}`)) throw Object.assign(new Error("exists"), {code: 6});
      world.docs.set(`${c}/${id}`, d);
    },
  })})};
  if (audience) world.docs.set(CHAT, {audience, audienceAt: Date.now()});
  world.handler = buildHttpSurfaceHandlers({
    getFirestore: () => db,
    FieldValue: {serverTimestamp: () => "now", increment: (n) => n},
    getAnthropicApiKey: () => key,
    callAnthropic: async (_k, args) => {
      world.ai.push(args); return "AI answer";
    },
  }).apiWhatsAppWebhook;
}

async function deliver(texts, firstId = 1) {
  const body = {entry: [{changes: [{value: {
    contacts: [{wa_id: "260970000001", profile: {name: "Chanda"}}],
    messages: texts.map((t, i) => ({
      id: `wamid.${firstId + i}`, from: "260970000001",
      ...(typeof t === "string" ? {type: "text", text: {body: t}} : t),
    })),
  }}]}]};
  const res = {status(c) {
    this.code = c; return this;
  }, send() {}};
  const real = {log: console.log, warn: console.warn, error: console.error};
  for (const k of Object.keys(real)) console[k] = (...a) => world.logs.push(JSON.stringify(a));
  try {
    await world.handler({method: "POST", body, get: () => "sig"}, res);
  } finally {
    Object.assign(console, real);
  }
  assert.equal(res.code, 200);
}

const reports = () => [...world.docs].filter(([k]) => k.startsWith("contactMessages/")).map(([, v]) => v);

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

(async () => {
  await test("the child gets the helpline, a person gets the report, the AI gets nothing", async () => {
    newWorld();
    await deliver([WORDS]);
    assert.equal(world.sent.length, 1);
    assert.ok(world.sent[0].body.startsWith(DISTRESS_REPLY));
    assert.match(world.sent[0].body, /116/);
    assert.equal(world.ai.length, 0);
    const [r] = reports();
    assert.equal(r.category, "child_safety");
    assert.equal(r.status, "new");
    assert.equal(r.phone, "+260970000001");
    assert.equal(r.name, "Chanda");
    assert.equal(r.message, WORDS);
    assert.equal(r.autoReply, "sent");
  });

  await test("the words are in the report only: not in a log, not in the chat history", async () => {
    newWorld({audience: null});
    await deliver([WORDS]);
    assert.ok(!world.logs.join("").includes("uncle"));
    assert.ok(!world.logs.join("").includes("260970000001"));
    assert.ok(![...world.docs.keys()].some((k) => k.startsWith("whatsappConversations/")));
  });

  for (const [name, opts] of [["never switched on", {control: null}], ["paused", {control: {enabled: true, paused: true}}], ["without a key", {key: ""}]]) {
    await test(`it works the same with the helper ${name}`, async () => {
      newWorld(opts);
      await deliver([WORDS]);
      assert.equal(world.sent.length, 1);
      assert.equal(reports().length, 1);
    });
  }

  await test("the same message delivered again is answered and filed once", async () => {
    newWorld();
    await deliver([WORDS]);
    await deliver([WORDS]);
    assert.equal(world.sent.length, 1);
    assert.equal(reports().length, 1);
  });

  await test("a reply that does not go out still leaves a report, which says so", async () => {
    for (const sendStatus of ["failed", "skipped", "throw"]) {
      newWorld({sendStatus});
      await deliver([WORDS]);
      assert.equal(reports()[0].autoReply, "failed");
    }
  });

  await test("a report that cannot be saved still sends the reply, and the team is emailed all of it", async () => {
    newWorld({reportsDown: true});
    await deliver([WORDS]);
    assert.equal(world.sent.length, 1);
    assert.equal(world.alerts.length, 1);
    assert.match(world.alerts[0].title, /Child safety/);
    const text = world.alerts[0].lines.join("\n");
    assert.match(text, /could NOT be saved/);
    assert.match(text, /\+260970000001/);
    assert.ok(text.includes(WORDS));
    assert.ok(!world.logs.join("").includes("uncle"));
  });

  await test("words under a photo are checked too, and never go to the AI helper", async () => {
    const withCaption = (caption) => ({type: "image", image: {id: "x", caption}});
    newWorld();
    await deliver([withCaption(WORDS)]);
    assert.equal(reports()[0].message, WORDS);
    newWorld();
    await deliver([withCaption("My homework"), withCaption("")]);
    assert.equal(reports().length, 0);
    assert.equal(world.sent.length, 0);
    assert.equal(world.ai.length, 0);
  });

  await test("in one delivery the ordinary question is answered and the other is not shown to the AI", async () => {
    newWorld();
    await deliver(["How do I see her progress?", WORDS]);
    assert.equal(world.ai.length, 1);
    assert.ok(!JSON.stringify(world.ai).includes("uncle"));
    assert.equal(world.sent.length, 2);
    assert.equal(reports().length, 1);
  });

  await test("a message past the helper's limit of five is still checked", async () => {
    newWorld();
    await deliver(["What is a noun?", "What is a verb?", "What is a fraction?", "What is soil?", "What is rain?", "What is wind?", WORDS]);
    assert.equal(world.ai.length, 5);
    assert.equal(reports().length, 1);
  });

  await test("until an admin switches it on, nothing is answered and nothing is kept", async () => {
    for (const control of [null, {}, {paused: false}, {enabled: "true"}, {enabled: true, paused: true}, "unreadable"]) {
      newWorld({control, audience: null});
      await deliver(["How much is it?"]);
      assert.deepEqual([world.sent.length, world.ai.length, world.docs.size], [0, 0, 0], JSON.stringify(control));
    }
  });

  await test("a parent's question goes to the helper", async () => {
    newWorld();
    await deliver(["How do I see her progress?"]);
    assert.equal(world.sent[0].body, "AI answer");
    assert.equal(reports().length, 0);
    assert.equal(world.docs.get(CHAT).audience, "parent");
  });

  await test("somebody new is asked who they are before the AI sees anything", async () => {
    newWorld({audience: null});
    await deliver(["What is photosynthesis?"]);
    assert.equal(world.ai.length, 0);
    assert.match(world.sent[0].body, /parent, teacher or learner/);
    await deliver(["Teacher"], 2);
    assert.equal(world.ai.length, 1);
    // The first question travels with the answer, so nobody has to ask twice.
    assert.match(JSON.stringify(world.ai[0].messages), /photosynthesis/);
    assert.equal(world.docs.get(CHAT).audience, "teacher");
  });

  await test("a learner is sent to the site: no AI, and none of the words or the name kept", async () => {
    newWorld({audience: null});
    await deliver(["What is photosynthesis?"]);
    await deliver(["learner"], 2);
    await deliver(["Then I am a parent, tell me"], 3);
    assert.equal(world.ai.length, 0);
    assert.equal(world.sent.length, 3);
    for (const m of world.sent.slice(1)) assert.match(m.body, /only for parents and teachers[\s\S]*116/);
    const kept = JSON.stringify(world.docs.get(CHAT));
    assert.ok(!/photosynthesis|Chanda|tell me/.test(kept), kept);
  });

  console.log(`\nwhatsappSafety: ${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
