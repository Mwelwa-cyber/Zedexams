/**
 * The WhatsApp helper's ready answers — plain `node` assertions. Sends nothing.
 *
 * Run: npm run test:whatsapp-answers
 */

const assert = require("node:assert/strict");
const {
  MENU, answerText, matchTopic, menuText, readLetter, readyAnswer, smallTalk, NOT_SURE, CANNOT_OPEN, PERSON_WAIT_MS,
} = require("./runners/bongaAnswers");
const {mayUseAi, assertsAccountState, LEARNER_REPLY} = require("./runners/bonga");
const {fileWhatsAppMessage} = require("./bongaHandover");
const {CHAT_KEEP_DAYS, chatRow, pruneWhatsAppChats} = require("./whatsappChatLog");
const {
  isWhatsAppUserId, buildTextPayload, parseInboundMessages, parseWordlessMessages, parseStaffReplies,
} = require("../metaWhatsAppCore");
const {PLANS} = require("../plans");
const {PLAN_LIMITS, STARTER_PAPERS} = require("../teacherTools/teacherPlans");

let passed = 0;
const eq = (actual, expected, name) => {
  assert.deepEqual(actual, expected, name);
  passed += 1;
};
const ok = (name, cond) => eq(Boolean(cond), true, name);
const NOW = 1e12;
const ask = (text, more) => readyAnswer({text, audience: "parent", now: NOW, ...more});

// ── The AI is a second switch ────────────────────────────────────────────────
eq(mayUseAi({enabled: true, aiReplies: true}), true);
for (const c of [null, {}, {enabled: true}, {aiReplies: true}, {enabled: true, aiReplies: "yes"}, {enabled: true, aiReplies: true, paused: true}]) {
  eq(mayUseAi(c), false, JSON.stringify(c));
}

// ── Every answer: there, short, plain, and safe to send ──────────────────────
for (const audience of ["parent", "teacher"]) {
  for (const topic of [...MENU.map(([, t]) => t), "remove"]) {
    const text = answerText(topic, audience);
    const name = `${topic} for a ${audience}`;
    ok(`${name} is there`, text.length > 60);
    ok(`${name} fits a phone screen (${text.length})`, text.length <= 620);
    ok(`${name} leads on to a person`, /P for a person\.$/.test(text));
    ok(`${name} claims nothing about an account`, !assertsAccountState(text));
    ok(`${name} has nothing unfilled`, !/undefined|NaN|null/.test(text));
    ok(`${name} does not offer a card`, !/\bcards?\b/i.test(text));
    for (const url of text.match(/zedexams\.com\S*/g) || []) {
      ok(`${name} names a real page: ${url}`, /^zedexams\.com(\/(register|login|papers|pricing|delete-account))?[.,]?$/.test(url));
    }
  }
}
ok("asking for a payment's details never asks for the PIN", /Never send your PIN/.test(answerText("paid", "parent")));
ok("the menu fits", menuText(NOT_SURE).length < 400);
ok("nothing is promised on a voice message but the helpline is given", /116/.test(CANNOT_OPEN));
ok("a learner is shown no price", !/\bK ?\d/.test(LEARNER_REPLY));

// Prices and amounts are the ones the server charges and meters.
const has = (text, ...parts) => parts.forEach((p) => ok(`"${p}"`, text.includes(p)));
has(answerText("prices", "parent"), `K${PLANS.day_pass.priceZMW} for 24 hours`, `K${PLANS.weekly.priceZMW} for a week`, `K${PLANS.monthly.priceZMW} for a month`);
eq([PLANS.day_pass, PLANS.weekly, PLANS.monthly].map((p) => p.durationDays), [1, 7, 30], "the lengths the answer states");
has(answerText("prices", "teacher"), `K${PLANS.pro_monthly.priceZMW} a month`, `K${PLANS.pro_yearly.priceZMW} a year`, `K${PLANS.max_monthly.priceZMW} a month`, "K1,490 a year", `${PLAN_LIMITS.pro.lesson_plan} lesson plans`);
has(answerText("join", "teacher"), `${STARTER_PAPERS.lesson_plan} lesson plans`, "1 scheme of work", "1 test paper with AI");

// ── Letters ──────────────────────────────────────────────────────────────────
for (const [said, letter] of [["B", "B"], ["b", "B"], [" c. ", "C"], ["(D)", "D"], ["option e", "E"], ["p", "P"], ["A 👍", "A"], ["m", "M"], ["x", null], ["ab", null], ["a parent", null], ["1", null], ["", null]]) {
  eq(readLetter(said), letter, said);
}
for (const [letter, topic] of MENU) eq(ask(letter).reply, answerText(topic, "parent"), letter);
eq(ask("b", {audience: "teacher"}).reply, answerText("prices", "teacher"));

// ── Typed words ──────────────────────────────────────────────────────────────
for (const [said, topic] of [
  ["How much is it?", "prices"], ["what are your prices", "prices"], ["Is it free?", "prices"], ["how much is premium per month", "prices"],
  ["How do I pay?", "pay"], ["can I use airtel money", "pay"], ["how can I subscribe for my son", "pay"], ["do you take visa", "pay"],
  ["I paid but it's not opening", "paid"], ["I have paid K50 and nothing", "paid"], ["money was deducted", "paid"], ["payment failed", "paid"],
  ["I want a refund", "paid"], ["I’ve already paid", "paid"], ["my payment is still pending", "paid"],
  ["where can I get past papers", "papers"], ["ECZ papers for grade 7", "papers"], ["do you have pastpapers", "papers"],
  ["I forgot my password", "signin"], ["my son can't log in", "signin"], ["cant sign in", "signin"], ["reset password", "signin"],
  ["how do I register my daughter", "join"], ["how to join", "join"], ["I did not get the approval email", "join"], ["sign up", "join"],
  ["what is ZedExams", "about"], ["which grades do you have", "about"], ["what do you offer", "about"],
  ["please delete my account", "remove"],
]) {
  eq(matchTopic(said), topic, said);
}
for (const said of ["What is photosynthesis?", "my child is sick", "explain fractions", "the pictures are too small", "", "I like it"]) {
  eq(matchTopic(said), null, said);
}

// ── Small talk ───────────────────────────────────────────────────────────────
for (const [said, kind] of [["Hello", "hello"], ["good morning!", "hello"], ["menu", "hello"], ["Muli bwanji", "hello"], ["Thank you 🙏", "thanks"], ["ok", "thanks"], ["👍", "thanks"], ["Zikomo", "thanks"], ["Hi, how much is it?", null], ["Hello I would like to know about the notes", null]]) {
  eq(smallTalk(said), kind, said);
}
eq(ask("Thank you").reply, "", "thanks needs no paid reply");
ok("hello gets the menu", /A = Join/.test(ask("Hello").reply));
ok("answering who they are gets the menu", /send your question[\s\S]*A = Join/.test(ask("1", {justSaidWho: true}).reply));
eq(ask("The thing did it again"), null, "not followed: the caller decides");

// ── A person ─────────────────────────────────────────────────────────────────
for (const said of ["P", "p", "I want to talk to a person", "can I speak to someone", "customer care", "is there a real person", "Call me please"]) {
  const a = ask(said);
  eq([a.kind, a.askingPerson, a.toPerson], ["person", true, false], said);
}
const WAITING = {personAskedAt: NOW - 60000};
eq(ask("How much did I pay last month?", WAITING).toPerson, true, "waiting: the words go to a person, not to the price list");
eq(ask("B", WAITING).kind, "prices", "waiting: a letter is still a letter");
eq(ask("ok", WAITING).askingPerson, true, "waiting: 'ok' is not the message");
eq(ask("How much is it?", {personAskedAt: NOW - PERSON_WAIT_MS}).kind, "prices", "it does not wait for ever");

// ── What Meta sends and is sent ──────────────────────────────────────────────
const ID = "ZM.13491208655302741918";
ok("a user id is known", isWhatsAppUserId(ID) && isWhatsAppUserId("ZM.ENT.118157") && !isWhatsAppUserId("260977000000") && !isWhatsAppUserId("ZM.1/../x"));
eq([buildTextPayload({to: ID, body: "x"}).recipient, buildTextPayload({to: ID, body: "x"}).to], [ID, undefined]);
eq([buildTextPayload({to: "260977000000", body: "x"}).recipient, buildTextPayload({to: "260977000000", body: "x"}).to], [undefined, "260977000000"]);
eq(buildTextPayload({to: ID, body: "y".repeat(5000)}).text.body.length, 1600);

const hook = (value, field = "messages") => ({entry: [{changes: [{field, value}]}]});
const [named] = parseInboundMessages(hook({
  contacts: [{user_id: ID, profile: {name: "Mwila", username: "@mwila"}}],
  messages: [{from_user_id: ID, id: "w1", type: "text", text: {body: "Hello"}}],
}));
eq([named.from, named.name, named.username], [ID, "Mwila", "@mwila"], "a message with no phone number is not lost");
const media = hook({messages: [
  {from: "260977000000", id: "a", type: "audio", audio: {id: "1"}},
  {from: "260977000000", id: "b", type: "image", image: {id: "2", caption: "hi"}},
  {from: "260977000000", id: "c", type: "reaction", reaction: {emoji: "👍"}},
  {from: "260977000000", id: "d", type: "text", text: {body: "hi"}},
]});
eq(parseWordlessMessages(media).map((m) => m.messageId), ["a"], "a voice message, not a caption, a reaction or text");
eq(parseStaffReplies(hook({message_echoes: [{from: "260977740465", to: "260977000000"}, {to: "260977000000"}, {to_user_id: ID}]}, "smb_message_echoes")), ["260977000000", ID]);
eq(parseStaffReplies(media), []);
eq([parseWordlessMessages(null), parseStaffReplies(null)], [[], []]);

// ── The row a person reads ───────────────────────────────────────────────────
(async () => {
  const saved = new Map();
  const db = {collection: (c) => ({doc: (id) => ({create: async (d) => {
    if (saved.has(id)) throw Object.assign(new Error("exists"), {code: 6});
    saved.set(id, {c, ...d});
  }})})};
  const msg = {from: "260977000000", messageId: "w9", text: "Please help", name: "Mwila", type: "image"};
  await fileWhatsAppMessage({db, msg, audience: "teacher", now: "now"});
  await fileWhatsAppMessage({db, msg, audience: "teacher", now: "now"});
  eq([...saved.values()], [{
    c: "contactMessages", source: "whatsapp", name: "Mwila", role: "teacher", phone: "+260977000000",
    message: "Please help\n\n(Sent with a picture or file that cannot be opened here.)", status: "new", createdAt: "now",
  }]);
  await assert.rejects(fileWhatsAppMessage({
    db: {collection: () => ({doc: () => ({create: async () => {
      throw new Error("UNAVAILABLE");
    }})})}, msg, audience: "parent", now: "now",
  }));

  // ── The chats page: 30 days, then gone ─────────────────────────────────────
  eq(CHAT_KEEP_DAYS, 30);
  const page = await import("../../src/features/adminFeedback/lib/whatsappChatsCore.js");
  eq(page.CHAT_KEEP_DAYS, CHAT_KEEP_DAYS, "the page and the server agree");
  const privacy = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../src/features/marketing/pages/PrivacyPolicy.jsx"), "utf8");
  ok("/privacy states the same days", new RegExp(`for ${CHAT_KEEP_DAYS} days so that our team can check`).test(privacy));

  const DAY = 86400000;
  let rows = Array.from({length: 1000}, (_, i) => ({n: i, at: NOW - (i < 900 ? 31 : 29) * DAY}));
  const old = {
    collection: (c) => ({where: (f, op, cutoff) => ({limit: (n) => ({get: async () => {
      eq([c, f, op], ["whatsappChats", "at", "<"]);
      ok("the cutoff is a time, not a number", cutoff instanceof Date);
      const docs = rows.filter((r) => r.at < cutoff.getTime()).slice(0, n).map((r) => ({ref: r}));
      return {docs, empty: docs.length === 0};
    }})})}),
    batch: () => {
      const gone = new Set();
      return {delete: (r) => gone.add(r), commit: async () => {
        rows = rows.filter((r) => !gone.has(r));
      }};
    },
  };
  eq(await pruneWhatsAppChats({db: old, now: NOW}), 900);
  eq(rows.length, 100, "the last 30 days stay");
  eq(await pruneWhatsAppChats({db: old, now: NOW}), 0);

  const row = (id, chat, minute, more) => ({id, ...chatRow({
    msg: {from: chat, messageId: id, text: `question ${id}`, name: "Mwila", type: "text"},
    audience: "parent", kind: "prices", answer: "K50", status: "sent", now: NOW + minute * 60000,
  }).data, ...more});
  const list = [row("c", "2609", 3, {kind: "unsure"}), row("b", "2608", 2, {role: "teacher", name: "Banda"}), row("a", "2609", 1)];
  const all = page.groupChats(list);
  eq(all.map((c) => [c.chat, c.messages.map((m) => m.id)]), [["2609", ["a", "c"]], ["2608", ["b"]]], "newest chat first, oldest message first");
  eq(page.groupChats(list, {filter: "teacher"}).map((c) => c.name), ["Banda"]);
  eq(page.groupChats(list, {filter: "unsure"})[0].messages.length, 2, "read with what came before it");
  eq(page.groupChats(list, {search: "banda k50"}).length, 1);
  eq(page.groupChats(null), []);
  eq([page.notDelivered({answer: "x", status: "failed"}), page.notDelivered({answer: "", status: "not-needed"})], [true, false]);

  console.log(`bongaAnswers.test.js: ${passed} assertions passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
