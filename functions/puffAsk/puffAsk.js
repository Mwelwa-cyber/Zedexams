/**
 * askPuff (body): Puff answers a teacher's question about ZedExams.
 *
 *   {do: 'left'}                     how many new answers are left today
 *   {do: 'ask', question, page}      the answer: a saved one, or a new one that is then saved
 *   {do: 'voice', id}                a saved answer in Puff's voice, recorded the first time
 *   {do: 'list'} {do: 'change', id, answer} {do: 'remove', id} {do: 'restore', id} {do: 'again'}
 *                                    admins only: the saved answers, and their own count again
 *
 * Opening a page is not here at all: the browser does that by the page's name
 * (src/features/puffGuide/lib/pageNames.js), with no AI and no count.
 *
 * What is kept, all of it closed to every browser (firestore.rules):
 *   puffAnswers/{id}         the plain question, the answer, its page, its voice. Never who asked.
 *   puffQuestionKeys/{hash}  a question's key (meaningCore.js) → the answer that fits it
 *   puffUsage/{uid}          how many new answers this teacher had today
 *   settings/puffVoiceCounts what the voice has used
 *
 * No question and no name is ever logged. Rules: askCore.js, meaningCore.js.
 */

"use strict";

const core = require("./askCore");
const {canBeSame, hangs, keyId, wordsToFind} = require("./meaningCore");
const ALL_FACTS = require("./puffFacts.json");

class BadRequest extends Error {}

const COUNTS_DOC = "settings/puffVoiceCounts";
const MOST_NEAR = 200; // saved answers looked through for a question whose key is new
const MOST_LISTED = 500;
const CLAIM_MS = 90 * 1000;
const WAITS = Object.freeze({every: 700, answer: 40 * 1000, voice: 30 * 1000});
const MOST_BYTES = 700 * 1024;

const idOf = (raw) => {
  if (typeof raw !== "string" || !/^[A-Za-z0-9_-]{6,64}$/.test(raw)) throw new BadRequest("No such answer.");
  return raw;
};
const shown = (id, a, over) => ({status: "answer", id, words: a.answer, part: a.part || null, ...over});

/**
 * @param {object} deps everything outside is passed in, so a plain-node test drives it:
 *   db, uid, isAdmin, plan, booksOpen, data, askAi(prompt) → string, isPaused(err), restsUntil(), overBudget(),
 *   speak(text) → {ok, audio}, recordVoice(letters), files {read(path) → Buffer|null, save(path, audio)},
 *   increment(n), stamp(), now(), newId(), sleep(ms)
 */
async function puffAsk(deps) {
  const {db, uid, isAdmin, data, now} = deps;
  const facts = core.factsNow(ALL_FACTS, deps);
  const answers = db.collection("puffAnswers");
  const keys = db.collection("puffQuestionKeys");
  const usage = db.collection("puffUsage").doc(uid);
  // An admin can try what another plan gets. A teacher's plan is never taken from the request.
  const plan = isAdmin ? (Object.hasOwn(core.A_DAY, data.tryPlan) ? data.tryPlan : "max") : deps.plan;
  const limit = core.A_DAY[plan] ?? core.A_DAY.free;

  const dataOf = async (ref) => {
    const snap = await ref.get();
    return snap.exists ? snap.data() : null;
  };
  const left = async () => core.leftOf(await dataOf(usage), limit, now());
  /** One change of one doc. `change` gets what is there and returns {write, back}. */
  const changeDoc = (ref, change) => db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const {write, back} = change(snap.exists ? snap.data() : null);
    if (write) tx.set(ref, write);
    return back;
  });

  /* ── A question ──────────────────────────────────────────────── */

  const giveSaved = async (id, a) => {
    await answers.doc(id).update({heard: deps.increment(1)}).catch(() => {});
    return shown(id, a, {fresh: false, left: await left()});
  };
  /** The saved answer that a key leads to: {id, a}, {making: true} while it is being written, or null. */
  async function savedFor(keyRef) {
    const key = await dataOf(keyRef);
    if (!key) return null;
    if (!key.answer) return now() - key.at < CLAIM_MS ? {making: true} : null;
    const a = await dataOf(answers.doc(key.answer));
    return a && a.status === "ready" ? {id: key.answer, a} : null;
  }
  /** Another teacher asked the same a moment ago: one answer is made, and both get it. */
  async function waitFor(look, most) {
    for (let waited = 0; waited < most; waited += WAITS.every) {
      await deps.sleep(WAITS.every);
      const found = await look();
      if (!found?.making) return found;
    }
    return null;
  }

  async function nearTo(question) {
    const words = wordsToFind(question);
    if (!words.length) return [];
    const {docs} = await answers.where("words", "array-contains-any", words).select("question", "status").limit(MOST_NEAR).get();
    return core.nearest(question, docs.map((d) => ({id: d.id, ...d.data()})).filter((a) => a.status === "ready"));
  }

  async function ask() {
    const question = core.cleanQuestion(data.question);
    if (!question) throw new BadRequest(`Type a question of up to ${core.MOST_LETTERS} letters.`);
    const page = facts.some((p) => p.id === data.page) ? data.page : null;
    const key = core.keyOf(question, page);
    if (!key) return {status: "unsure", part: null, left: await left()};
    const keyRef = keys.doc(keyId(key));

    let saved = await savedFor(keyRef);
    if (saved?.making) {
      saved = await waitFor(() => savedFor(keyRef), WAITS.answer);
      if (!saved) return {status: "later", left: await left()};
    }
    if (saved && (core.SAVED_AT_LIMIT || await left())) return giveSaved(saved.id, saved.a);

    const id = deps.newId();
    const askedMs = now();
    const place = await changeDoc(usage, (doc) => {
      const got = core.take(doc, {id, limit, nowMs: askedMs});
      return {write: got.next, back: got};
    });
    if (!place.ok) return place.why === "busy" ? {status: "busy", left: await left()} : {status: "limit", plan, left: 0};

    let counts = false;
    let mine = false; // whether the key's place is held for this answer
    try {
      mine = await changeDoc(keyRef, (doc) => (doc && !doc.answer && askedMs - doc.at < CLAIM_MS ?
        {back: false} : {write: {at: askedMs, by: id}, back: true}));
      if (!mine) {
        const other = await waitFor(() => savedFor(keyRef), WAITS.answer);
        return other ? await giveSaved(other.id, other.a) : {status: "later", left: await left()};
      }

      const near = hangs(question) ? [] : await nearTo(question);
      const askWith = async (list, tooLong) => core.readReply(await deps.askAi(core.askFor({question, page, facts, near: list, tooLong})), {question, page, facts, near: list});
      let reply = await askWith(near);
      // It said "the same" about a question that is not: once more, without the saved ones.
      if (reply.verdict === "again") reply = await askWith([]);
      // Right, but too long to listen to: once more for a shorter one. Then it is cut, or Puff says that it is not sure.
      if (reply.verdict === "long") {
        const long = reply;
        const again = await askWith([], long.answer).catch(() => null);
        const cut = [again, long].filter((r) => r?.verdict === "long").map((r) => ({...r, verdict: "answer", answer: core.cutShort(r.answer, r.part, facts)})).find((r) => r.answer);
        reply = again?.verdict === "answer" ? again : cut || {verdict: "unsure", part: long.part, fault: "long"};
      }

      if (reply.verdict === "same") {
        const a = await dataOf(answers.doc(reply.id));
        if (a?.status === "ready") {
          await keyRef.set({answer: reply.id, at: askedMs});
          mine = false;
          return await giveSaved(reply.id, a);
        }
      }
      if (reply.verdict === "off") return {status: "off", left: await left()};
      if (reply.verdict !== "answer") {
        if (reply.fault) console.warn("[puffAsk] a reply was not used:", reply.fault);
        return {status: "unsure", part: reply.part || null, left: await left()};
      }
      if (!reply.keep) {
        counts = core.COUNTS.answer;
        return {status: "answer", id: null, words: reply.answer, part: reply.part, fresh: true};
      }

      // In plain words it may be a question that has an answer already.
      const plainRef = keys.doc(keyId(core.keyOf(reply.question)));
      const before = plainRef.id === keyRef.id ? null : await savedFor(plainRef);
      if (before?.a && canBeSame(question, before.a.question)) {
        await keyRef.set({answer: before.id, at: askedMs});
        mine = false;
        return await giveSaved(before.id, before.a);
      }
      const a = {
        status: "ready", question: reply.question, answer: reply.answer, part: reply.part, uses: reply.uses,
        mark: core.markOf(facts, reply.uses), words: wordsToFind(reply.question), voice: null, heard: 0,
        createdAt: deps.stamp(), updatedAt: deps.stamp(),
      };
      await answers.doc(id).set(a);
      await keyRef.set({answer: id, at: askedMs});
      mine = false;
      if (plainRef.id !== keyRef.id && !before) await plainRef.set({answer: id, at: askedMs});
      counts = core.COUNTS.answer;
      return shown(id, a, {fresh: true});
    } catch (err) {
      if (deps.isPaused(err)) return {status: "resting", until: deps.restsUntil(), left: await left()};
      console.error("[puffAsk] no answer:", err?.code || "", err?.message || err);
      return {status: "later", left: await left()};
    } finally {
      if (mine) await changeDoc(keyRef, (doc) => ({write: doc?.by === id ? {at: 0} : null})).catch(() => {});
      await changeDoc(usage, (doc) => ({write: core.settle(doc, {id, askedMs, counts})}))
          .catch((err) => console.error("[puffAsk] count not settled:", err?.message || err));
    }
  }

  /* ── The voice ───────────────────────────────────────────────── */

  async function voice() {
    const ref = answers.doc(idOf(data.id));
    const countsRef = db.doc(COUNTS_DOC);
    const a = await dataOf(ref);
    if (!a || (a.status !== "ready" && !isAdmin)) return {status: "none"};
    const key = core.voiceKey(a.answer);
    const path = core.voicePath(key);
    const ready = (audio) => ({status: "ready", audioBase64: audio.toString("base64"), seconds: audio.length / core.VOICE.bytesPerSecond});
    const kept = async () => {
      const audio = await deps.files.read(path);
      return audio ? ready(audio) : null;
    };

    // The file itself says whether it is there: a recording is never paid for twice.
    const there = await kept();
    if (there) return there;
    if (await deps.overBudget()) return {status: "none", why: "resting"};
    const credits = a.answer.length;
    const place = await changeDoc(countsRef, (doc) => {
      const got = core.reserveVoice(doc, {key, credits, nowMs: now()});
      return {write: got.next, back: got};
    });
    if (!place.ok) {
      if (place.why !== "making") return {status: "none", why: place.why};
      const other = await waitFor(async () => {
        const audio = await kept();
        if (audio) return audio;
        return (await dataOf(countsRef))?.making?.[key] ? {making: true} : null;
      }, WAITS.voice);
      return other || {status: "none", why: "late"};
    }
    let audio = null;
    try {
      const made = await deps.speak(a.answer);
      if (made.ok && made.audio.length <= MOST_BYTES) {
        audio = made.audio;
        await deps.recordVoice(credits);
        await deps.files.save(path, audio);
        await ref.update({voice: key}).catch(() => {});
      } else console.error("[puffAsk] no voice:", made.error || "too long");
    } catch (err) {
      console.error("[puffAsk] no voice:", err?.message || err);
    }
    await changeDoc(countsRef, (doc) => ({write: core.settleVoice(doc, {key, ok: Boolean(audio), nowMs: now()})}))
        .catch((err) => console.error("[puffAsk] voice count not settled:", err?.message || err));
    return audio ? ready(audio) : {status: "none", why: "failed"};
  }

  /* ── For admins ──────────────────────────────────────────────── */

  async function list() {
    const [{docs}, counts] = await Promise.all([
      answers.orderBy("updatedAt", "desc").limit(MOST_LISTED).get(), dataOf(db.doc(COUNTS_DOC)),
    ]);
    const c = counts || {};
    const day = core.dayOf(now());
    return {
      answers: docs.map((d) => {
        const a = d.data();
        return {
          id: d.id, question: a.question, answer: a.answer, part: facts.find((p) => p.id === a.part)?.name || null, status: a.status, heard: a.heard || 0,
          byAdmin: a.byAdmin === true, hasVoice: a.voice === core.voiceKey(a.answer), pageChanged: a.mark !== core.markOf(facts, a.uses || []),
          at: a.updatedAt?.toMillis?.() ?? null,
        };
      }),
      more: docs.length === MOST_LISTED,
      voice: {
        today: c.day === day ? c.dayCredits || 0 : 0, month: c.month === day.slice(0, 7) ? c.monthCredits || 0 : 0,
        ...core.VOICE_LIMITS, voices: c.totalVoices || 0,
      },
      limits: core.A_DAY,
    };
  }
  async function change() {
    const id = idOf(data.id);
    const answer = typeof data.answer === "string" ? data.answer.replace(/\s+/g, " ").trim() : "";
    if (answer.length < 12 || answer.length > core.MOST_IN_ANSWER) throw new BadRequest(`An answer has 12 to ${core.MOST_IN_ANSWER} letters.`);
    return changeDoc(answers.doc(id), (a) => {
      if (!a) throw new BadRequest("No such answer.");
      // Looked at now, so it is right for the page as it is today.
      return {write: {...a, answer, byAdmin: true, mark: core.markOf(facts, a.uses || []), updatedAt: deps.stamp()}, back: {ok: true}};
    });
  }
  const mark = (status) => changeDoc(answers.doc(idOf(data.id)), (a) => {
    if (!a) throw new BadRequest("No such answer.");
    return {write: {...a, status, updatedAt: deps.stamp()}, back: {ok: true}};
  });

  const what = data.do;
  if (what === "left") return {left: await left(), limit, plan};
  if (what === "ask") {
    const out = await ask();
    // Read after the count is settled, so that the number on the screen is the true one.
    return {...out, left: out.left ?? await left()};
  }
  if (what === "voice") return voice();
  if (!["list", "change", "remove", "restore", "again"].includes(what)) throw new BadRequest("Unknown request.");
  if (!isAdmin) throw new BadRequest("Admins only.");
  if (what === "list") return list();
  if (what === "change") return change();
  if (what === "again") {
    await usage.delete();
    return {left: limit, limit, plan};
  }
  return mark(what === "remove" ? "removed" : "ready");
}

/** The callable's body. The builder (region, memory, keys) is in index.js. */
async function askPuffHandler(request, {anthropicApiKey}) {
  // Here, not at the top: CI runs the test without the functions packages.
  const {HttpsError} = require("firebase-functions/v2/https");
  const {FieldValue, getFirestore} = require("firebase-admin/firestore");
  const {getStorage} = require("firebase-admin/storage");
  const {randomUUID} = require("node:crypto");
  const {assertVerifiedAuth} = require("../authGuard");
  const {assertCallableRateLimit} = require("../rateLimit");
  const {callAnthropic, getAnthropicApiKey, getUserRole, isAdminRole} = require("../aiService");
  const {isOverBudget, recordAiTtsUsage} = require("../aiCostTracking");
  const {isAiPaused, aiRestsUntil} = require("../aiPause");
  const {getUserPlanContext} = require("../teacherTools/usageMeter");
  const {synthesize} = require("../elevenLabsClient");

  await assertVerifiedAuth(request);
  await assertCallableRateLimit(request, {action: "askPuff", userPerMin: 30});
  const uid = request.auth.uid;
  const db = getFirestore();
  const [role, settings, {plan}] = await Promise.all([getUserRole(uid), db.doc("settings/global").get(), getUserPlanContext(uid)]);
  const flags = (settings.exists && settings.data()?.featureFlags) || {};
  const isAdmin = isAdminRole(role);
  if (!isAdmin && !(role === "teacher" && flags.puffForTeachers === true && flags[core.SWITCH] === true)) {
    throw new HttpsError("permission-denied", "Puff does not take questions yet.");
  }
  const file = (path) => getStorage().bucket().file(path);
  try {
    return await puffAsk({
      db, uid, isAdmin, plan, booksOpen: flags.booksForTeachers === true, data: request.data || {},
      askAi: (prompt) => callAnthropic(getAnthropicApiKey(anthropicApiKey), {...prompt, track: {uid, tool: "puffAsk"}}),
      isPaused: isAiPaused, restsUntil: aiRestsUntil, overBudget: isOverBudget,
      speak: (text) => synthesize({text, voiceId: core.VOICE.id, modelId: core.VOICE.model, outputFormat: core.VOICE.format}),
      recordVoice: (characters) => recordAiTtsUsage({uid, voice: core.VOICE.id, characters, tool: "puff-answer", provider: "elevenlabs"}),
      files: {
        read: async (path) => {
          try {
            return (await file(path).download())[0];
          } catch (err) {
            if (err?.code === 404) return null;
            // Not "there is none": recording it again would be paid for again.
            throw err;
          }
        },
        save: (path, audio) => file(path).save(audio, {contentType: "audio/mpeg", metadata: {cacheControl: "private, no-store"}}),
      },
      increment: (n) => FieldValue.increment(n), stamp: () => FieldValue.serverTimestamp(),
      now: () => Date.now(), newId: randomUUID, sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
    });
  } catch (err) {
    if (err instanceof BadRequest) throw new HttpsError("invalid-argument", err.message);
    if (err instanceof HttpsError) throw err;
    console.error("[puffAsk] failed:", err?.message || err);
    throw new HttpsError("internal", "Puff could not answer just now.");
  }
}

module.exports = {BadRequest, puffAsk, askPuffHandler};
