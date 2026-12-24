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
const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;
const who = (text, stored = null, storedAt = NOW) =>
  resolveAudience({texts: [].concat(text), stored, storedAt, now: NOW}).audience;
const LEARNERS = [
  "Learner", "I am a learner", "I’m in Grade 7", "am in grade 7 at Libala", "I'm 12 years old", "pupil.", "am a student",
  "help with my homework", "my teacher gave us fractions", "I am a child", "Our teacher gave us homework",
  "I am in grade seven", "Iam in grade 7", "I am at grade 7", "i am a g7 pupil", "Grade 7 pupil here", "Grade 7 learner",
  "Learner here", "Learner please", "yes, learner", "learners", "leaner", "Am a leaner in grade 7", "We are grade 7 learners",
  "I am 12", "I'm aged 12", "Am a girl aged 13 pliz help me with fractions", "I am a girl in grade 7",
  "I am a primary school pupil", "I am still a pupil", "I am her son", "I'm his daughter", "I am writing my grade 7 exams",
  "Ndili mu grade 7", "Hi, I am Chanda, a learner", "I am using my mum's phone", "my maths teacher said so",
];
for (const text of LEARNERS) {
  ok(`"${text}" → learner`, who(text) === "learner");
  // The same on a phone where a parent answered before.
  ok(`"${text}" on a parent's phone → learner`, who(text, "parent") === "learner");
}
const ADULTS = {
  parent: [
    "Parent", "a parent", "I am a parent", "I’m her mother", "I am a learner's father", "Dad 👍", "am the guardian", "parents",
    "I am a grade 7 parent", "I am a grade 7 learner's father", "I am a grade 7 pupil's mum", "Mother of a pupil",
    "Parent of a grade 7 learner", "Grandmother", "I am a parent and my kids father paid", "I am a parent, how much is premium?",
  ],
  teacher: [
    "teacher", "I am a teacher", "am a grade 7 teacher", "I'm a Grade 5 maths teacher", "I teach at Libala", "Teacher please",
    "I am a student teacher", "Yes, teacher", "teachers", "Teacher, grade 7", "I am a teacher, my head teacher wants a scheme",
    "I'm a teacher and my fellow teacher told me about this", "I'm a grade 5, 6 and 7 teacher",
    "I'm a grade 7 mathematics and science teacher", "Good morning, I am the head teacher at Libala",
  ],
};
for (const [audience, texts] of Object.entries(ADULTS)) {
  for (const text of texts) ok(`"${text}" → ${audience}, got ${who(text)}`, who(text) === audience);
}
// Not an answer: these get the question, never a guess that lets the AI in.
for (const text of [
  "How much is it?", "Hello", "What is photosynthesis?", "Is grade 7 open?", "", "I am not a teacher", "am not the teacher",
  "I am looking for a teacher", "I'm asking for a teacher", "I'm afraid of the teacher", "I am dating a teacher",
  "I am with mum", "Hi, am with mum, what is a noun?", "am with dad", "I am using mum phone", "I am asking dad to pay",
  "I am not parent", "my kid brother and I need help with maths", "my boy friend is in my class", "Dad and I need help",
  "Teacher, help me with maths", "mum is not here", "My daughter is in grade 7 at Libala", "my son can't log in",
  "my school headteacher wants lesson plans", "my childs homework is not opening", "My daughter teacher told me about this",
  "I'm doing grade 7 with my son", "I am looking for grade 7 papers", "I am 15 minutes away",
]) {
  const got = who(text);
  ok(`"${text}" is not taken for an adult, got ${got}`, got !== "parent" && got !== "teacher");
}
for (const text of ["my childs homework is not opening", "my son homework is not opening", "My daughter teacher told me about this", "I'm doing grade 7 with my son", "I am looking for grade 7 papers", "I am 15 minutes away", "my learners are in grade 7", "How much is it?"]) {
  ok(`"${text}" does not make a known parent a learner`, who(text, "parent") === "parent");
}
ok("one message that says learner decides for the whole delivery", who(["What is a noun?", "I am a learner", "I am a parent"]) === "learner");
ok("a learner cannot become a parent a minute later", who("I am a parent", "learner") === "learner");
ok("the next day the phone may be back with a parent", who("I am a parent", "learner", NOW - DAY) === "parent");
ok("a learner is never remembered as a known adult", who("How much is it?", "learner", NOW - DAY) === null);
ok("a parent is asked again after a week", who("How much is it?", "parent", NOW - 8 * DAY) === null);
ok("only the answer", isOnlyAnswer("Teacher please") && !isOnlyAnswer("I am a parent, how much is premium?") && !isOnlyAnswer("Hello"));
ok("the prompt does not tutor", /Do NOT teach a topic/.test(BONGA_SYSTEM_PROMPT) && !/patient tutor/.test(BONGA_SYSTEM_PROMPT));
ok("a learner is pointed to the site and to 116", /zedexams\.com/.test(LEARNER_REPLY) && /116/.test(LEARNER_REPLY));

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
