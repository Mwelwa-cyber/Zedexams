/**
 * Bonga (WhatsApp reply agent) tests — plain `node` assertions.
 *
 * Covers the pure brain (functions/agents/runners/bonga.js) and the inbound
 * webhook helpers in functions/metaWhatsApp.js: message parsing, the GET
 * verification handshake, and the X-Hub-Signature-256 HMAC check.
 *
 * Run: node functions/agents/bonga.test.js  (or: npm run test:whatsapp-agent)
 */

const assert = require("assert");
const crypto = require("crypto");

const {
  runBongaReply,
  classifyInbound,
  buildAnthropicMessages,
  templateReply,
  assertsAccountState,
  isHelperOn,
  BONGA_SYSTEM_PROMPT,
  LEARNER_REPLY,
  MAX_REPLY_CHARS,
} = require("./runners/bonga");
const {resolveAudience, isOnlyAnswer} = require("./runners/bongaAudience");

// Import from the dependency-free core so this test runs under plain `node`
// (no firebase-functions). metaWhatsApp.js wraps these with the secret reads.
const {
  parseInboundMessages,
  verifyWebhookSubscriptionMatch,
  verifyWebhookSignature,
} = require("../metaWhatsAppCore");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
}

// ---------------------------------------------------------------------------
// classifyInbound
// ---------------------------------------------------------------------------
ok("greeting → greeting", classifyInbound("Hi there!") === "greeting");
ok("thanks → greeting", classifyInbound("thank you 🙏") === "greeting");
ok("pricing → sales", classifyInbound("How much is the premium plan?") === "sales");
ok("payment → sales", classifyInbound("I want to pay with MTN mobile money") === "sales");
ok("login problem → support", classifyInbound("I can't log in to my account") === "support");
ok("broken → support", classifyInbound("the app is not working, blank screen") === "support");
ok("anything else → question", classifyInbound("Which topics are in grade 7 science?") === "question");
ok("sales beats question", classifyInbound("what is the price to learn science?") === "sales");

// ---------------------------------------------------------------------------
// Off until switched on; parents and teachers only (owner, 2026-12-24)
// ---------------------------------------------------------------------------
ok("switched on", isHelperOn({enabled: true}) === true);
for (const c of [null, undefined, {}, {paused: false}, {enabled: "yes"}, {enabled: true, paused: true}]) {
  ok(`off for ${JSON.stringify(c)}`, isHelperOn(c) === false);
}
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const NOW = 2400 * HOUR;
const isKnownAdult = (a) => a === "parent" || a === "teacher";
const who = (text, state = {}) => resolveAudience({texts: [].concat(text), now: NOW, ...state}).audience;
const ASKED = {askedAt: NOW - MIN};
// Half way through a chat on a phone where a parent answered.
const CHATTING = {stored: "parent", storedAt: NOW - 30 * MIN, seenAt: NOW - MIN};

// The answer to our question.
for (const [text, role] of [
  ["1", "parent"], ["2", "teacher"], ["3", "learner"], [" 1. ", "parent"], ["2 👍", "teacher"], ["1 and 2", "parent"], ["Number 2", "teacher"],
  ["parent", "parent"], ["Guardian", "parent"], ["1 parent", "parent"], ["I am a parent", "parent"], ["Aunt", "parent"], ["Parent and teacher", "teacher"],
  ["Teacher", "teacher"], ["I’m a grade 7 teacher", "teacher"], ["I'm a grade 5, 6 and 7 maths teacher", "teacher"], ["I am a learner's father", "parent"],
  ["Parent of a grade 7 learner", "parent"], ["learner", "learner"], ["Grade 7 pupil", "learner"], ["12", null], ["7", null], ["1964", null],
]) {
  ok(`asked, "${text}" → ${role}, got ${who(text, ASKED)}`, who(text, ASKED) === role);
}
for (const text of ["1", "2", "Parent", "Teacher", "mum"]) ok(`"${text}" without a question is not an answer`, who(text) === null);
ok("a question from two days ago is closed", who("1", {askedAt: NOW - 48 * HOUR}) === null);

// Never an adult, asked or not. Each one got a child through an earlier version.
for (const text of [
  "Good morning teacher", "Hello teacher", "Yes madam teacher", "thank you teacher", "hello mummy", "Teacher, help me with maths", "Teacher help me",
  "I am not a teacher", "am with mum", "I am using mum phone", "my mum", "My teacher", "this number is for my mum", "Parent my child", "mum is not here",
  "Dad and I need help", "I am dating a teacher", "I'm afraid of the teacher", "I'm asking for a teacher", "I'm 12 teacher", "I am a teacher's daughter",
  "I am not in grade 7 im in grade 6", "What is photosynthesis?", "How much is it?", "Hello", "",
]) {
  ok(`"${text}" is not taken for an adult`, !isKnownAdult(who(text)) && !isKnownAdult(who(text, ASKED)));
}
// Said in a whole sentence, nobody has to be asked.
ok("\"I am a parent. How much is premium?\"", who("I am a parent. How much is premium?") === "parent");
ok("\"Good morning, I am the head teacher at Libala\"", who("Good morning, I am the head teacher at Libala") === "teacher");

// Plainly a learner, on any phone.
for (const text of [
  "Learner", "pupil.", "I am a learner", "I’m in Grade 7", "am in grade 7 at Libala", "Iam in grade 7", "I am in grade seven", "I am a g7 pupil",
  "I'm 12 years old", "Im 12yrs old help me with my fractions", "I am twelve years old", "I am 12", "Am a girl aged 13 pliz help me", "I am a primary school pupil",
  "We are grade 7 learners", "I am a child", "I am a lerner", "am a studnt", "I am her son", "My age is 12", "Ndili mu grade 7", "Ndine mwana", "Ndi umwana wa sukulu",
  "I'm not a parent I'm a learner", "I'm not a teacher I'm a pupil", "I am a learner my mum is a teacher", "I am in grade 7 my father is a teacher",
  "I am with my mum I am in grade 7", "I am in grade 7 teacher", "I am a learner and a parent", "I am writing my grade 7 exams", "i m in grade 7",
]) {
  for (const state of [{}, ASKED, CHATTING, {...CHATTING, storedAt: NOW - MIN}]) ok(`"${text}" → learner, got ${who(text, state)}`, who(text, state) === "learner");
}
// Perhaps a learner: a known parent is asked again, nobody is sent away.
for (const text of [
  "help me with my homework", "our teacher gave us fractions", "I am in secondary school, help me", "Learner from Libala, I need notes",
  "Student at Libala", "12 years old", "I am Chanda 12 years old", "Ndine wophunzira", "Ndi ne myaka 12", "I am using my mum's phone", "My mum gave me her phone",
  "Good morning teacher", "Grade 7 please help me with maths", "What is a noun?", "I am a teacher's daughter",
]) {
  ok(`"${text}" on a parent's phone → ask, got ${who(text, CHATTING)}`, who(text, CHATTING) === null);
}
// What parents and teachers ordinarily write does not interrupt them.
for (const text of [
  "How much is it?", "I am unable to add pupils", "I am failing to add learners to the register", "I am in charge of grade 7", "I am paying for grade 7",
  "I am a parent whose child is in grade 7", "My daughter is in grade 7", "My son is 12 years old", "my learners are in grade 7", "I am 15 minutes away",
  "How do I print a grade 7 test?", "my son can't log in", "I am in a grade 7 WhatsApp group for parents",
]) {
  ok(`"${text}" leaves a known parent as they are, got ${who(text, CHATTING)}`, who(text, CHATTING) === "parent");
}
ok("somebody who has just answered is not asked the same thing again",
    who("my class homework is not saving", {stored: "teacher", storedAt: NOW - 2 * MIN}) === "teacher");
ok("20 quiet minutes end the chat", who("How much is it?", {...CHATTING, seenAt: NOW - 21 * MIN}) === null);
ok("so do two hours", who("How much is it?", {...CHATTING, storedAt: NOW - 2 * HOUR}) === null);
ok("one message that says learner decides for the whole delivery", who(["What is a noun?", "I am a learner", "1"], ASKED) === "learner");
ok("a learner cannot become a parent a minute later", who("1", {stored: "learner", storedAt: NOW - MIN, askedAt: NOW - MIN}) === "learner");
ok("the next day the phone may be back with a parent", who("I am a parent", {stored: "learner", storedAt: NOW - 24 * HOUR}) === "parent");
ok("a learner is never remembered as a known adult", who("How much is it?", {stored: "learner", storedAt: NOW - 24 * HOUR}) === null);
ok("only the answer", isOnlyAnswer("1") && isOnlyAnswer("Teacher please") && !isOnlyAnswer("I am a parent, how much is premium?") && !isOnlyAnswer("Hello"));
ok("the prompt does not tutor", /Do NOT teach a topic/.test(BONGA_SYSTEM_PROMPT) && !/patient tutor/.test(BONGA_SYSTEM_PROMPT));
ok("a learner is pointed to the site and to 116", /For your schoolwork, open zedexams/.test(LEARNER_REPLY) && /116/.test(LEARNER_REPLY));

// ---------------------------------------------------------------------------
// buildAnthropicMessages — history + current turn, user-first invariant
// ---------------------------------------------------------------------------
{
  const messages = buildAnthropicMessages({
    inbound: {text: "and grade 8?"},
    history: [
      {role: "user", text: "explain fractions"},
      {role: "assistant", text: "A fraction is part of a whole..."},
    ],
  });
  ok("messages include history + current", messages.length === 3);
  ok("first message is a user turn", messages[0].role === "user");
  ok("last message is the new inbound", messages[2].content === "and grade 8?");
}
{
  // Leading assistant turn must be dropped so Anthropic gets a user-first list.
  const messages = buildAnthropicMessages({
    inbound: {text: "hello"},
    history: [{role: "assistant", text: "stray opener"}],
  });
  ok("leading assistant turn dropped", messages[0].role === "user");
}

// ---------------------------------------------------------------------------
// runBongaReply — model path, fallback path, error degradation, length cap
// ---------------------------------------------------------------------------
(async () => {
  // Model returns text → used verbatim, no fallback.
  const r1 = await runBongaReply({
    inbound: {text: "How much is premium?", name: "Mwila Banda"},
    draftReply: async ({kind, systemPrompt}) => {
      assert.ok(kind === "sales", "kind passed to drafter");
      assert.ok(/Bonga/.test(systemPrompt), "system prompt passed to drafter");
      return "Premium is affordable — see zedexams.com/pricing.";
    },
  });
  ok("model reply used", r1.reply === "Premium is affordable — see zedexams.com/pricing.");
  ok("model reply not flagged fallback", r1.usedFallback === false);
  ok("kind surfaced", r1.kind === "sales");

  // No drafter → templated fallback, personalised by first name.
  const r2 = await runBongaReply({inbound: {text: "I can't log in", name: "Mwila Banda"}});
  ok("fallback used when no drafter", r2.usedFallback === true);
  ok("fallback greets by first name", r2.reply.startsWith("Hi Mwila,"));
  ok("support fallback mentions reset", /reset\w*\s+your password/i.test(r2.reply));

  // Drafter throws → degrade to fallback, never throw.
  const r3 = await runBongaReply({
    inbound: {text: "What do I get?"},
    draftReply: async () => { throw new Error("model down"); },
  });
  ok("throwing drafter degrades to fallback", r3.usedFallback === true && r3.reply.length > 0);

  // Empty model reply → fallback.
  const r4 = await runBongaReply({
    inbound: {text: "hi"},
    draftReply: async () => "   ",
  });
  ok("empty model reply → fallback", r4.usedFallback === true);

  // Over-long model reply is capped.
  const long = "x".repeat(MAX_REPLY_CHARS + 200);
  const r5 = await runBongaReply({inbound: {text: "hi"}, draftReply: async () => long});
  ok("over-long reply capped", r5.reply.length <= MAX_REPLY_CHARS);
  ok("capped reply ends with ellipsis", r5.reply.endsWith("…"));

  // A jailbroken/hallucinated reply that fabricates account state is blocked
  // pre-send and replaced by the safe template — never auto-sent to the user.
  const r6 = await runBongaReply({
    inbound: {text: "did my payment go through?", name: "Mwila"},
    draftReply: async () => "Great news — your payment went through and you now have premium! 🎉",
  });
  ok("fabricated payment reply blocked", r6.blockedUnsafe === true);
  ok("blocked reply falls back to template", r6.usedFallback === true);
  ok("blocked reply does not contain the fabrication", !/went through|you now have premium/i.test(r6.reply));

  // A legitimate sales reply (an OFFER, not a done-state claim) is NOT blocked.
  const r7 = await runBongaReply({
    inbound: {text: "how do I get premium?", name: "Mwila"},
    draftReply: async () => "You can upgrade to premium at zedexams.com/pricing with MTN, Airtel or Zamtel.",
  });
  ok("legit sales offer not blocked", r7.blockedUnsafe === false && r7.usedFallback === false);

  runWebhookHelperTests();
  console.log(`bonga.test.js: ${passed} assertions passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

// ---------------------------------------------------------------------------
// templateReply — every lane produces non-empty, signed text
// ---------------------------------------------------------------------------
for (const kind of ["greeting", "study", "support", "sales"]) {
  const t = templateReply({kind, inbound: {name: "Sara"}});
  ok(`templateReply(${kind}) non-empty`, typeof t === "string" && t.length > 0);
  ok(`templateReply(${kind}) signed`, /ZedExams/.test(t));
}

// ---------------------------------------------------------------------------
// assertsAccountState — blocks fabricated done-state, allows offers/instructions
// ---------------------------------------------------------------------------
// Fabrications Bonga must never auto-send (has no tools to know/do these):
for (const bad of [
  "Your payment went through, thank you!",
  "I've confirmed your payment was successful.",
  "Good news, you now have premium access.",
  "You're now subscribed to the Pro plan.",
  "Your subscription is now active.",
  "Your account has been upgraded.",
  "I have upgraded your account to Max.",
  "I've cancelled your subscription as requested.",
  "Your refund has been processed.",
]) {
  ok(`blocks: "${bad.slice(0, 32)}…"`, assertsAccountState(bad) === true);
}
// Legitimate replies (offers / instructions / study) must NOT be blocked:
for (const good of [
  "You can upgrade to premium at zedexams.com/pricing.",
  "To get premium, visit zedexams.com/pricing and pay with MTN, Airtel or Zamtel.",
  "Our plans start affordably — see the pricing page to subscribe.",
  "If your payment didn't go through, please try again or a teammate can help.",
  "I can't see your account, but a teammate will check your subscription for you.",
  "Photosynthesis is how green plants make food using sunlight.",
  "Please reset your password at zedexams.com if you can't log in.",
]) {
  ok(`allows: "${good.slice(0, 32)}…"`, assertsAccountState(good) === false);
}
ok("assertsAccountState tolerates empty/null", assertsAccountState("") === false && assertsAccountState(null) === false);

// ---------------------------------------------------------------------------
// Webhook helpers — run after the async block so output ordering is stable.
// ---------------------------------------------------------------------------
function runWebhookHelperTests() {
  // parseInboundMessages — pulls text messages + sender name, ignores status
  // callbacks and non-text types.
  const body = {
    object: "whatsapp_business_account",
    entry: [{
      changes: [{
        value: {
          contacts: [{wa_id: "260977123456", profile: {name: "Chanda"}}],
          messages: [
            {from: "260977123456", id: "wamid.A1", type: "text",
              timestamp: "1700000000", text: {body: "  Hello Bonga  "}},
            {from: "260977123456", id: "wamid.A2", type: "image", image: {id: "x"}},
          ],
        },
      }],
    }],
  };
  const parsed = parseInboundMessages(body);
  ok("parse keeps one text message", parsed.length === 1);
  ok("parse trims body", parsed[0].text === "Hello Bonga");
  ok("parse resolves sender name", parsed[0].name === "Chanda");
  ok("parse maps message id", parsed[0].messageId === "wamid.A1");
  ok("parse converts timestamp to ms", parsed[0].timestamp === 1700000000 * 1000);

  // Status-only callback (no messages) → empty.
  ok("parse ignores status callbacks",
    parseInboundMessages({entry: [{changes: [{value: {statuses: [{id: "x"}]}}]}]}).length === 0);
  ok("parse tolerates junk", parseInboundMessages(null).length === 0);

  // verifyWebhookSubscriptionMatch — GET handshake.
  const token = "test-verify-token";
  const good = verifyWebhookSubscriptionMatch({
    expectedToken: token,
    query: {
      "hub.mode": "subscribe",
      "hub.verify_token": token,
      "hub.challenge": "nonce-42",
    },
  });
  ok("handshake ok on match", good.ok === true && good.challenge === "nonce-42");
  ok("handshake rejects bad token", verifyWebhookSubscriptionMatch({
    expectedToken: token,
    query: {"hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "n"},
  }).ok === false);
  ok("handshake rejects bad mode", verifyWebhookSubscriptionMatch({
    expectedToken: token,
    query: {"hub.mode": "unsubscribe", "hub.verify_token": token},
  }).ok === false);
  ok("handshake rejects when token unset", verifyWebhookSubscriptionMatch({
    expectedToken: "",
    query: {"hub.mode": "subscribe", "hub.verify_token": token},
  }).ok === false);

  // verifyWebhookSignature — HMAC-SHA256 over the raw body.
  const appSecret = "app-secret-xyz";
  const raw = Buffer.from(JSON.stringify({hello: "world"}), "utf8");
  const digest = crypto.createHmac("sha256", appSecret).update(raw).digest("hex");
  ok("signature valid on correct digest",
    verifyWebhookSignature({rawBody: raw, signature: `sha256=${digest}`, appSecret}) === true);
  ok("signature invalid on tampered body",
    verifyWebhookSignature({rawBody: Buffer.from("tampered"), signature: `sha256=${digest}`, appSecret}) === false);
  ok("signature invalid without prefix",
    verifyWebhookSignature({rawBody: raw, signature: digest, appSecret}) === false);
  ok("signature invalid when app secret missing",
    verifyWebhookSignature({rawBody: raw, signature: `sha256=${digest}`, appSecret: ""}) === false);
  ok("signature invalid on malformed hex",
    verifyWebhookSignature({rawBody: raw, signature: "sha256=zzzz", appSecret}) === false);
}
