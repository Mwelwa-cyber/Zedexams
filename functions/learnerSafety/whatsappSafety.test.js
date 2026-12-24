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
      return {shouldProcess: !seen, key: parts[0]};
    }, releaseWebhookEvent: async ({key}) => world.claimed.delete(key)};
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
  const db = {
  runTransaction: async (fn) => {
    if (world.failSaves > 0) {
      world.failSaves -= 1;
      throw new Error("UNAVAILABLE");
    }
    return fn({get: (ref) => ref.get(), set: (ref, d) => ref.set(d)});
  },
  collection: (c) => ({doc: (id) => ({
    get: async () => (c === "agentControl" ?
      (control === "unreadable" ? Promise.reject(new Error("UNAVAILABLE")) : {exists: Boolean(control), data: () => control}) :
      world.chatDown && c === "whatsappConversations" ? Promise.reject(new Error("UNAVAILABLE")) :
      {exists: world.docs.has(`${c}/${id}`), data: () => world.docs.get(`${c}/${id}`)}),
    set: async (d) => world.docs.set(`${c}/${id}`, d),
    create: async (d) => {
      if (reportsDown) throw new Error("UNAVAILABLE");
      if (world.docs.has(`${c}/${id}`)) throw Object.assign(new Error("exists"), {code: 6});
      world.docs.set(`${c}/${id}`, d);
    },
  })})};
  if (audience) world.docs.set(CHAT, {audience, audienceAt: Date.now() - 60000, seenAt: Date.now() - 60000});
  world.handler = buildHttpSurfaceHandlers({
    getFirestore: () => db,
    FieldValue: {serverTimestamp: () => "now", increment: (n) => n},
    getAnthropicApiKey: () => key,
    callAnthropic: async (_k, args) => {
      world.ai.push(args);
      await world.whileThinking?.();
      return "AI answer";
    },
  }).apiWhatsAppWebhook;
}

const real = {log: console.log, warn: console.warn, error: console.error};
let busy = 0; // deliveries can overlap
async function deliver(texts, firstId = 1, code = 200) {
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
  for (const k of Object.keys(real)) console[k] = (...a) => world.logs.push(JSON.stringify(a));
  busy += 1;
  try {
    await world.handler({method: "POST", body, get: () => "sig"}, res);
  } finally {
    busy -= 1;
    if (!busy) Object.assign(console, real);
  }
  assert.equal(res.code, code);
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
    assert.ok(!/uncle|Chanda/.test(JSON.stringify(world.docs.get(CHAT))));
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

  await test("after a safety message the helper keeps quiet, and asks who is writing next time", async () => {
    newWorld();
    await deliver(["How do I see her progress?", WORDS]);
    assert.equal(world.ai.length, 0);
    assert.equal(world.sent.length, 1);
    assert.equal(reports().length, 1);
    await deliver(["What should I do now?"], 3);
    assert.equal(world.ai.length, 0);
    assert.match(world.sent[1].body, /Who is writing/);
    newWorld();
    await deliver(["I am 12 years old and my uncle is beating me"]);
    assert.equal(world.docs.get(CHAT).audience, "learner");
  });

  await test("a message past the helper's limit of five is still checked", async () => {
    newWorld();
    await deliver(["What is a noun?", "What is a verb?", "What is a fraction?", "What is soil?", "What is rain?", "What is wind?", WORDS]);
    assert.equal(world.ai.length, 0);
    assert.equal(reports().length, 1);
  });

  await test("at most five answers for one delivery", async () => {
    newWorld();
    await deliver(["How much?", "Is it monthly?", "Which phones?", "Is it safe?", "Who made it?", "Where are you?"]);
    assert.equal(world.ai.length, 5);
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

  await test("somebody new is asked who they are, once, and none of it is kept or seen by the AI", async () => {
    newWorld({audience: null});
    await deliver(["Good morning", "What is photosynthesis?", "my name is Chanda"]);
    assert.equal(world.ai.length, 0);
    assert.equal(world.sent.length, 1);
    assert.match(world.sent[0].body, /1 = parent[\s\S]*2 = teacher[\s\S]*3 = learner/);
    assert.ok(!/photosynthesis|Chanda/.test(JSON.stringify(world.docs.get(CHAT))));
    await deliver(["Good morning teacher"], 4);
    assert.match(world.sent[1].body, /only the number 1, 2 or 3/);
    await deliver(["2"], 5);
    assert.match(world.sent[2].body, /send your question/);
    assert.equal(world.ai.length, 0);
    await deliver(["How do I make a test?"], 6);
    assert.equal(world.ai.length, 1);
    assert.equal(world.docs.get(CHAT).audience, "teacher");
    await deliver(["And a scheme of work?"], 7);
    assert.match(JSON.stringify(world.ai[1].messages), /How do I make a test/);
  });

  await test("a learner is sent to the site: no AI, and none of the words or the name kept", async () => {
    newWorld();
    await deliver(["How much is it?"]);
    assert.match(JSON.stringify(world.docs.get(CHAT)), /How much/);
    world.sent.length = world.ai.length = 0;
    await deliver(["What is photosynthesis?", "I am in grade 7"], 2);
    await deliver(["1", "tell me"], 4);
    assert.equal(world.ai.length, 0);
    assert.equal(world.sent.length, 2);
    for (const m of world.sent) assert.match(m.body, /only for parents and teachers[\s\S]*116/);
    const kept = JSON.stringify(world.docs.get(CHAT));
    assert.ok(!/photosynthesis|Chanda|tell me|How much/.test(kept), kept);
  });

  await test("a parent on the same phone is let back in a day after the learner wrote, however often they ask", async () => {
    newWorld({audience: null});
    const HOUR = 3600000;
    world.docs.set(CHAT, {audience: "learner", audienceAt: Date.now() - 20 * HOUR});
    await deliver(["I am a parent"]);
    assert.equal(world.docs.get(CHAT).audience, "learner");
    assert.ok(Date.now() - world.docs.get(CHAT).audienceAt > 19 * HOUR);
    world.docs.get(CHAT).audienceAt -= 5 * HOUR;
    await deliver(["I am a parent"], 2);
    assert.equal(world.docs.get(CHAT).audience, "parent");
  });

  await test("\"learner\" said while the AI is still writing is not saved over", async () => {
    newWorld();
    world.whileThinking = async () => {
      world.whileThinking = null;
      await deliver(["I am a learner"], 9);
    };
    await deliver(["What do you have?", "What is a verb?"]);
    assert.deepEqual([world.docs.get(CHAT).audience, "history" in world.docs.get(CHAT)], ["learner", false]);
    assert.equal(world.ai.length, 1, "the rest of the batch is not read");
    assert.equal(world.sent.length, 1, "only the learner's own reply went out");
  });

  await test("an answer counts for the next message, however quickly it follows", async () => {
    for (const [first, reads] of [["I am a learner", 0], ["3", 0], ["1", 1]]) {
      newWorld({audience: null});
      world.docs.set(CHAT, {audience: null, askedAt: Date.now() - 1000});
      const send = world.send;
      world.send = async (m) => {
        await new Promise((done) => setTimeout(done, 40));
        return send(m);
      };
      const one = deliver([first]);
      await new Promise((done) => setTimeout(done, 10));
      await Promise.all([one, deliver(["How does it work?"], 2)]);
      assert.equal(world.ai.length, reads, first);
    }
  });

  await test("words under a photo can say who is writing", async () => {
    newWorld();
    await deliver([{type: "image", image: {id: "x", caption: "I am in grade 7, please solve this"}}, "Number 4 only"]);
    assert.equal(world.ai.length, 0);
    assert.equal(world.docs.get(CHAT).audience, "learner");
  });

  await test("an answer that could not be saved is delivered again, not lost", async () => {
    newWorld();
    world.failSaves = 2; // it is tried twice
    await deliver(["I am a learner"], 1, 503);
    assert.equal(world.sent.length, 0);
    await deliver(["I am a learner"]);
    await deliver(["What do you have?"], 2);
    assert.equal(world.ai.length, 0);
    assert.equal(world.docs.get(CHAT).audience, "learner");
  });

  await test("when the saved answer cannot be read, nobody is answered", async () => {
    newWorld();
    world.chatDown = true;
    await deliver(["I am a parent, what is a noun?"], 1, 503);
    assert.deepEqual([world.sent.length, world.ai.length], [0, 0]);
  });

  console.log(`\nwhatsappSafety: ${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
