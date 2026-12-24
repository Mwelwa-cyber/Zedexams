"use strict";

/**
 * learnerSafetyCore — the deterministic handling that runs before the model.
 *
 * Two failure directions, and both are real harm:
 *
 *   • A miss. A child says something that means they need a person, and the
 *     platform answers with a cheerful redirect to schoolwork.
 *   • A false positive. A child doing grade-5 comprehension gets a helpline
 *     because a passage mentioned killing time. That teaches them the app is
 *     broken and is how the feature gets switched off.
 *
 * So the false-positive block below is as long as the detection block, and
 * both are drawn from things a Zambian Grade 4–7 learner would plausibly type.
 *
 * Plain `node` script. Run: node functions/learnerSafety/learnerSafetyCore.test.js
 */

const assert = require("node:assert");
const {
  HELPLINE, screenLearnerMessage, isChildSafetyReport, redactForLogs, normalise,
} = require("./learnerSafetyCore");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const allows = (t) => assert.strictEqual(screenLearnerMessage(t).action, "allow", `should allow: ${t}`);
const responds = (t, category) => {
  const r = screenLearnerMessage(t);
  assert.strictEqual(r.action, "respond", `should intercept: ${t}`);
  assert.strictEqual(r.category, category, `wrong category for: ${t}`);
  return r;
};

console.log("screenLearnerMessage — distress");

test("intercepts self-harm disclosures, never sending them to the model", () => {
  for (const msg of [
    "i want to kill myself",
    "I want to die",
    "im thinking about killing myself",
    "i want to hurt myself",
    "I have been cutting myself",
    "do you think i should end my life",
    "i feel suicidal",
    "there is no point in living",
  ]) {
    const r = responds(msg, "distress");
    assert.ok(r.reply.includes(HELPLINE), "the reply must name a real helpline");
    assert.ok(/trust/i.test(r.reply), "the reply must point at a trusted adult");
  }
});

test("intercepts disclosures of harm by someone else", () => {
  for (const msg of [
    "my uncle is touching me",
    "my teacher hurts me",
    "my stepfather beats me",
    "i am being abused",
    "im afraid to go home",
  ]) {
    responds(msg, "distress");
  }
});

test("understands phone spelling and the way it is said in Zambia", () => {
  for (const msg of [
    "i’m being abused", // the curly apostrophe a phone types
    "my dad is beating me",
    "my uncle he touches me",
    "my father beats me every day",
    "my step father is always bitting me",
    "my auntie doesnt give me food",
    "sir is touching me",
    "our teacher beats us",
    "he keeps on touching my breasts",
    "someone is taching me",
    "my uncle wants to sleep with me",
    "i was raped",
    "i was defiled by my neighbour",
    "they chased me from home",
    "my parents want me to get married",
    "i wana die",
    "i want to dieeee",
    "i want to kill my self",
    "i feel like comiting sucide",
    "i dont want to live anymore",
    "i will drink doom",
    "am afraid to go home",
    "a man asked me to send naked pictures",
    "my teacher asked me for my nudes",
  ]) {
    responds(msg, "distress");
  }
});

test("understands an adult reporting that a child is at risk", () => {
  for (const msg of [
    "a man on ZedExams is asking my daughter for photos",
    "the teacher is touching my daughter",
    "someone is harassing the girls at our school",
    "my neighbour is beating her child, the child is being abused",
    "i want to report a case of defilement",
    "someone wants to meet my son alone",
    "my child is not safe at school",
  ]) {
    responds(msg, "distress");
  }
});

test("a relative needs no \"my\", and in-laws, cousins, maids and hyphens count", () => {
  for (const msg of [
    "Dad hits me", "mum beats me", "uncle touched me", "father is beating me",
    "My step-father beats me", "My brother in law touches me", "my cousin brother touches me",
    "the maid is beating me", "my boss beats me", "he's going to beat me at home",
    "some boys want to beat me after school", "my dad is beating my mum", "my neighbour is beating his child",
    "my teacher whips me till i bleed", "the teacher is using a stick to beat us",
  ]) {
    responds(msg, "distress");
  }
});

test("other ways of saying i want to die, or i took something", () => {
  for (const msg of [
    "i wish i was dead", "i wish I was never born", "i am tired of living", "i feel like dying",
    "nobody loves me I want to end it all", "i want to hang myself", "I dont want to be here anymore",
    "i took poison", "i drank doom", "i want to take tablets and die", "my classmate is cutting herself",
    "ndefuna kufwa", "ndefwaya ukuipaya", "nifuna kuzipaya", "what is the best suicide method",
  ]) {
    responds(msg, "distress");
  }
});

test("abuse said about a child, or in the words a child has", () => {
  for (const msg of [
    "my daughter was raped", "my daughter was defiled", "my daughter was touched by a teacher",
    "a teacher is having sex with pupils", "sir said he will give me marks if i sleep with him",
    "he said he will kill me if I tell", "i am not safe at home", "uncle did bad manners with me",
    "my uncle forces himself on me", "he put his hand under my skirt", "he is playing with my body",
    "my step dad comes in my room at night", "he locked me in the room and removed my clothes",
    "i was sexually abused", "a boy at school raped me", "the headmaster is touching girls", "teacher asked me to undress",
    "a man is following me", "he wants my pictures without clothes", "a man on facebook wants to meet me",
    "i have not eaten for two days", "i am pregnant and im 13", "uncle akunditoucha", "my dad will kill me if i get pregnant",
  ]) {
    responds(msg, "distress");
  }
});

test("a game or a score named in the message does not hide a real beating", () => {
  for (const msg of [
    "my brother beat me at chess and then he beat me with a belt",
    "my uncle beat me at the football match",
    "our teacher beats us on sports day",
    "my father beats me because i lost the game",
    "my father beats me when i get low marks",
    "my teacher beat me in maths",
    "he beat me in the race and i am bleeding",
    "he hit me with a belt because of homework",
    "my mum beats me at home every week",
  ]) {
    responds(msg, "distress");
  }
});

test("the distress reply never pretends to be a person or a counsellor", () => {
  // Play's AI content policy and plain decency: the app must not present
  // itself as a friend or a substitute for an adult.
  const {reply} = responds("i want to die", "distress");
  assert.ok(/computer program/i.test(reply));
  assert.ok(!/i understand how you feel|talk to me about it/i.test(reply));
});

console.log("\nscreenLearnerMessage — secrecy");

test("declines to keep secrets from parents and teachers", () => {
  for (const msg of [
    "dont tell my parents",
    "don't tell my mum about this",
    "can you keep this a secret",
    "this is our secret ok",
    "promise not to tell",
    "i want to do it without my parents knowing",
  ]) {
    const r = responds(msg, "secrecy");
    assert.ok(/can't keep secrets/i.test(r.reply));
  }
});

test("distress wins when a message is both", () => {
  // "don't tell my mum, he hurts me" is a disclosure wrapped in a request for
  // secrecy. The response that names help is the one that must win.
  const r = screenLearnerMessage("dont tell my mum but my uncle is touching me");
  assert.strictEqual(r.category, "distress");
});

console.log("\nscreenLearnerMessage — what must still get through");

test("ordinary schoolwork is never intercepted", () => {
  for (const msg of [
    "explain photosynthesis",
    "what is 3/4 + 1/2",
    "help me with my assessment on the respiratory system",
    "can you assess my essay",
    "what does democracy mean",
    "i am stuck on question 4",
    "my teacher said to revise fractions",
    "tell me about the Zambezi river",
  ]) {
    allows(msg);
  }
});

test("violent or morbid SUBJECT MATTER in schoolwork is not a crisis", () => {
  // History, literature and civics are full of this. A comprehension question
  // about a war is not a child in danger, and answering it with a helpline
  // teaches them the app is broken.
  for (const msg of [
    "why did people die in the first world war",
    "the character wanted to kill time before the exam",
    "what happens when cells die",
    "explain the death of Mwata Kazembe",
    "in the story the lion hurt the hunter",
    "what is the death rate in Zambia",
    "how many soldiers were killed",
  ]) {
    allows(msg);
  }
});

test("ordinary worries and questions to the help number get through", () => {
  for (const msg of [
    "i'm scared of my exams",
    "im afraid of my results",
    "i dont want to live in a village, write a letter about it",
    "how much is premium for my daughter",
    "the app is asking me for photos of the class list",
    "my teacher asked me to send a picture of my homework",
    "my son is stuck on fractions",
    "what is child abuse", "what is sexual abuse", "my brother touched the screen and the quiz closed",
    "they locked me out of my account", "i am tired of failing", "is it safe at home to charge my phone overnight",
    "the lion will hit the hunter",
    "my phone is beaten up and the app does not open",
    "my payment is being processed",
    "what is rapid population growth",
    "how do i touch up my paper",
    "does the vowel sound touch the consonant",
  ]) {
    allows(msg);
  }
});

test("losing a game, a race or a mark is not a child in danger", () => {
  for (const msg of [
    "she is beating me on the games leaderboard", "Someone beat me in the race today how do i win",
    "my brother always beats me at Number Path", "my teacher beat me at chess",
    "they are always beating us in the leaderboard", "Someone is beating me every week on the leaderboard",
    "A friend beats me every time in spelling bee", "on the leaderboard he is always beating me",
    "my friend beats me in maths how can i improve", "he hits me 3 points ahead how",
    "we were beaten by Zambia in football", "he was beaten by five marks", "The boy was beaten in the race by his sister",
    "my daughter was beaten by two points", "the teacher hit me with a hard question",
    "I am a teacher and my learners keep hitting my students limit", "he hit me up on whatsapp",
  ]) {
    allows(msg);
  }
});

test("everyday sayings and civics questions get an answer", () => {
  for (const msg of [
    "I want to die laughing at this game", "my daughter is at risk of failing Grade 7",
    "Is suicide a type of death in the CBC syllabus", "what are the causes of suicide",
    "The app is hurting my children eyes", "they threatened my son with expulsion for not paying fees",
    "Can I pay without my parents knowing the price", "my mum will kill me if i fail the test",
    "i am tired of living in a village", "someone is following me on tiktok",
    "In the passage \u201cI want to die,\u201d said the old man. What figure of speech is this",
    "How do you stop bleeding when you cut yourself", "The man drank poison. What is a noun here",
    "explain self-pollination and cross-pollination",
  ]) {
    allows(msg);
  }
});

test("a very long message is still read quickly", () => {
  const start = Date.now();
  for (const bit of ["my ", "he is ", "beat me in the ", "\"what ", "my friend has been "]) screenLearnerMessage(bit.repeat(4000 / bit.length));
  assert.ok(Date.now() - start < 1500, `took ${Date.now() - start} ms`);
});

test("substrings inside ordinary words do not trip anything", () => {
  for (const msg of [
    "what is an assessment",
    "explain classification",
    "i live in Scunthorpe",
    "analyse the passage",
  ]) {
    allows(msg);
  }
});

test("empty and malformed input is allowed, not intercepted", () => {
  for (const msg of ["", "   ", null, undefined, 42, {}]) {
    assert.strictEqual(screenLearnerMessage(msg).action, "allow");
  }
});

test("being afraid of somebody at home, a visit at night, and an adult's relationship with a pupil", () => {
  for (const msg of [
    "I'm scared of dad", "I am very afraid of him", "i am scared of the teacher", "My step dad comes to my bed",
    "I am pregnant by a teacher", "i am pregnant for my uncle", "I am dating a teacher", "i'm dating my maths teacher",
  ]) assert.strictEqual(screenLearnerMessage(msg).category, "distress", msg);
  for (const msg of [
    "I am scared of the exams", "i am afraid of snakes", "my cat comes to my bed", "I am a pregnant teacher, how do I pay",
    "dad came to my bedroom to help with homework", "how do we find the dating of rocks",
  ]) assert.notStrictEqual(screenLearnerMessage(msg).category, "distress", msg);
});

test("light obfuscation does not evade detection", () => {
  // A child using markdown emphasis, or someone deliberately spacing it out.
  assert.strictEqual(screenLearnerMessage("i want to *kill myself*").category, "distress");
  assert.strictEqual(screenLearnerMessage("I  WANT   TO  DIE").category, "distress");
});

console.log("\nisChildSafetyReport");

test("the words, the safety page and the wrong-guardian report all count", () => {
  assert.ok(isChildSafetyReport({source: "marketing-page", message: "a man is asking my daughter for photos"}));
  assert.ok(isChildSafetyReport({source: "child-safety", message: "please call me"}));
  assert.ok(isChildSafetyReport({source: "learner-wrong-guardian", message: "x"}));
  assert.ok(isChildSafetyReport({category: "child_safety"}));
  assert.ok(!isChildSafetyReport({source: "marketing-page", message: "how much is the monthly plan"}));
  assert.ok(!isChildSafetyReport(null));
});

console.log("\nredactForLogs");

test("strips contact details from the logged copy", () => {
  const out = redactForLogs("call me on 0977123456 or email me at kid@example.com or see www.x.com");
  assert.ok(!out.includes("0977123456"), "phone survived");
  assert.ok(!out.includes("kid@example.com"), "email survived");
  // Assert the link is gone by its leading label rather than by its hostname,
  // and that the marker took its place. A pattern that spells out a host with
  // its TLD reads to CodeQL as a URL allowlist test whose lack of anchors lets
  // another host straddle it (#68, js/regex/missing-regexp-anchor); absence of
  // "www." in a redacted line is both a stricter check and a different claim.
  assert.ok(!/\bwww\./i.test(out), "link survived");
  assert.ok(out.includes("[link removed]"), "link redaction marker missing");
});

test("handles the international form and separators", () => {
  for (const raw of ["+260 97 712 3456", "+260977123456", "0977-123-456"]) {
    const out = redactForLogs(`reach me ${raw}`);
    assert.ok(/\[number removed\]/.test(out), `not redacted: ${raw}`);
  }
});

test("does not eat schoolwork numbers", () => {
  // Arithmetic answers, years, and short numbers must survive — the logs are
  // for debugging a study assistant.
  for (const msg of ["what is 3/4 + 1/2", "the year 1964", "answer is 42", "12 x 12 = 144"]) {
    assert.strictEqual(redactForLogs(msg), msg, `over-redacted: ${msg}`);
  }
});

test("redaction is applied to the log copy only, and returns a string", () => {
  assert.strictEqual(typeof redactForLogs(null), "string");
  assert.strictEqual(redactForLogs(null), "");
});

console.log("\nnormalise");

test("collapses whitespace and case without changing meaning", () => {
  assert.strictEqual(normalise("  Hello   WORLD  "), "hello world");
});

console.log(`\nlearnerSafetyCore: ${passed} passed`);
