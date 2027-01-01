"use strict";

/**
 * The lock on ZedExams' own books, tried from every side.
 *
 * The real handler, the real sign-in guard (authGuard.js) and the real plan
 * reader (usageMeter.js) run here; only the database, the token check and the
 * bucket are stand-ins. The book is made up: this repository is public, so no
 * page, heading or sentence of a real one may be written here.
 *
 * Run: node functions/teacherBooks/teacherBooks.test.js  (test:teacher-books)
 */

const assert = require("node:assert/strict");
const Module = require("node:module");
const {modularAdminModules} = require("../testFixtures/modularAdminStub");

let store = {};
const snapOf = (path) => ({exists: store[path] !== undefined, data: () => store[path]});
const refOf = (path) => ({path, get: async () => snapOf(path)});
const db = {doc: refOf, getAll: async (...refs) => refs.map((r) => snapOf(r.path))};
const firestore = () => db;
firestore.FieldValue = {serverTimestamp: () => null, increment: (n) => n};
firestore.Timestamp = {fromDate: (d) => ({toDate: () => d})};
class HttpsError extends Error {
  constructor(code, message, details) {
    super(message); this.code = code; this.details = details;
  }
}
const adminStub = {firestore};
const realLoad = Module._load;
Module._load = function(request, ...rest) {
  if (request === "firebase-admin") return adminStub;
  if (request.startsWith("firebase-admin/")) return modularAdminModules(adminStub)[request];
  if (request === "firebase-functions/v2/https") return {HttpsError};
  return realLoad.call(this, request, ...rest);
};
const {assertDecodedVerified} = require("../authGuard");
const {getUserPlanContext} = require("../teacherTools/usageMeter");
const {applyCors} = require("../cors");
const core = require("./teacherBooksCore");
const workbooks = require("./workbooksCore");
const {createTeacherBooksHandler, STANDING_TTL_MS} = require("./teacherBooksHandler");

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

// ── A made-up book of three units, ten pages each ───────────────────────
const [ENTRY] = core.BOOKS;
const ID = ENTRY.id;
const unit = (n, title) => {
  const from = 5 + (n - 1) * 10;
  return {n, title, covers: `about ${title}`, topic: 1, from, to: from + 9, test: from + 7, answers: from + 8, notes: from + 9,
    headings: [[from + 1, "Example words"], [from + 3, `More ${title}`]]};
};
const BOOK = {title: "A made-up book", pages: 35, topics: [{n: 1, title: "Topic", colour: "#123456"}],
  units: [unit(1, "Kites"), unit(2, "Drums"), unit(3, "Boats")]};
const FREE_TO = 24;
const FIRST_LOCKED = 25;
const TEXT = Array.from({length: 35}, (_, i) => `page ${i + 1} common word ${i + 1 >= FIRST_LOCKED ? "harbour secretword" : "string openword"} ≡`);
const files = new Map([
  [core.contentsPath(ENTRY.folder), JSON.stringify(BOOK)],
  [core.textPath(ENTRY.folder), JSON.stringify(TEXT)],
  [`teacher-books/${ENTRY.folder}/cover.webp`, Buffer.from("cover")],
]);
for (let p = 1; p <= 35; p++) files.set(core.pagePath(ENTRY.folder, p), Buffer.from(`picture of page ${p}`));
for (let n = 1; n <= 3; n++) files.set(`teacher-books/${ENTRY.folder}/units/0${n}.webp`, Buffer.from(`unit ${n}`));

// ── Who comes to the door ───────────────────────────────────────────────
const stamp = (ms) => ({toDate: () => new Date(ms), toMillis: () => ms});
const DAY = 24 * 60 * 60 * 1000;
const soon = stamp(Date.now() + 5 * DAY);
const past = stamp(Date.now() - DAY);
const PEOPLE = {
  "learner": {role: "learner"},
  "learner with a paid plan": {role: "learner", subscriptionTier: "premium", teacherPlan: "pro", teacherPlanExpiresAt: soon},
  "parent": {role: "parent"},
  "account with no role": {},
  "unpaid teacher": {role: "teacher"},
  "teacher on Free": {role: "teacher", teacherPlan: "free"},
  "Free starter teacher": {role: "teacher", teacherPlan: "trial", teacherTrialKind: "papers"},
  "old 3-day trial teacher": {role: "teacher", teacherPlan: "trial", teacherTrialEndsAt: soon},
  "teacher whose trial ended": {role: "teacher", teacherPlan: "trial", teacherTrialEndsAt: past},
  "teacher whose Pro ended": {role: "teacher", teacherPlan: "pro", teacherPlanExpiresAt: past},
  "teacher whose Max ended": {role: "teacher", teacherPlan: "max", teacherPlanExpiresAt: past},
  "teacher with top-up credits only": {role: "teacher", teacherPlan: "free", generationCredits: 9},
  "teacher with an unknown plan": {role: "teacher", teacherPlan: "gold"},
  "Pro teacher": {role: "teacher", teacherPlan: "pro", teacherPlanExpiresAt: soon},
  "Max teacher": {role: "teacher", teacherPlan: "max", teacherPlanExpiresAt: soon},
  "teacher on the old name of Pro": {role: "teacher", teacherPlan: "individual", teacherPlanExpiresAt: soon},
  "admin": {role: "admin"},
  "super admin": {role: "superAdmin"},
};
const WHOLE = ["Pro teacher", "Max teacher", "teacher on the old name of Pro", "admin", "super admin"];
const PART = ["unpaid teacher", "teacher on Free", "Free starter teacher", "old 3-day trial teacher", "teacher whose trial ended",
  "teacher whose Pro ended", "teacher whose Max ended", "teacher with top-up credits only", "teacher with an unknown plan"];
const NOBODY = ["learner", "learner with a paid plan", "parent", "account with no role"];
assert.deepEqual([...WHOLE, ...PART, ...NOBODY].sort(), Object.keys(PEOPLE).sort(), "everybody is in one of the three lists");
const userPath = (who) => `users/${who}`;

function door({open = true, clock = {ms: 0}, bucket = files, limited = false} = {}) {
  const reads = [];
  const handler = createTeacherBooksHandler({
    applyCors, assertDecodedVerified,
    verifyIdToken: async (req) => req.token || null,
    softVerifyAppCheckHttp: async () => null,
    guardHttpRateLimit: async (req, res) => {
      if (limited) res.status(429).json({error: "slow down"});
      return limited;
    },
    readRole: async (uid) => store[userPath(uid)]?.role,
    readPlan: async (uid) => (await getUserPlanContext(uid)).plan,
    readSwitch: async () => open,
    readFile: async (path) => {
      reads.push(path);
      if (!bucket.has(path)) throw Object.assign(new Error("No such object"), {code: 404});
      return bucket.get(path);
    },
    now: () => clock.ms,
  });
  return {
    reads,
    ask: async (who, query = {}, extra = {}) => {
      const res = {headers: {}, code: 200, body: undefined,
        set(k, v) { this.headers[k] = v; return this; }, status(c) { this.code = c; return this; },
        json(b) { this.body = b; return this; }, send(b) { this.body = b; return this; }};
      const token = who === null ? null : {uid: who, email: "someone@example.com", email_verified: true, ...extra.token};
      await handler({method: "GET", query, token, get: () => undefined, ...extra.req}, res);
      return res;
    },
  };
}
const reset = () => {
  store = {};
  for (const [who, data] of Object.entries(PEOPLE)) store[userPath(who)] = data;
};

(async () => {
  console.error = () => {};
  reset();

  await test("signed out: nothing at all, whatever is asked for", async () => {
    const d = door();
    for (const q of [{}, {book: ID}, {book: ID, page: "1"}, {book: ID, page: "30"}, {book: ID, picture: "cover"}, {book: ID, find: "openword"}]) {
      assert.equal((await d.ask(null, q)).code, 401);
    }
    assert.deepEqual(d.reads, [], "no file is even looked at");
  });

  for (const who of NOBODY) {
    await test(`${who}: nothing, not even the free units`, async () => {
      const d = door();
      for (const q of [{}, {book: ID}, {book: ID, page: "1"}, {book: ID, page: "5"}, {book: ID, page: "30"}, {book: ID, picture: "cover"}, {book: ID, find: "openword"}]) {
        const res = await d.ask(who, q);
        assert.equal(res.code, 403);
        assert.equal(res.body.reason, "not-a-teacher");
      }
      assert.deepEqual(d.reads, []);
    });
  }

  for (const who of PART) {
    await test(`${who}: every page up to the end of Unit 2, and none after it`, async () => {
      const d = door();
      for (let p = 1; p <= 35; p++) {
        const res = await d.ask(who, {book: ID, page: String(p)});
        if (p <= FREE_TO) {
          assert.equal(res.code, 200, `page ${p}`);
          assert.equal(String(res.body), `picture of page ${p}`);
        } else {
          assert.equal(res.code, 403, `page ${p}`);
          assert.equal(res.body.reason, "locked");
        }
      }
      assert.ok(!d.reads.some((f) => /pages\/00(2[5-9]|3\d)/.test(f)), "a locked page is never read from the bucket");
    });
    await test(`${who}: the contents and the search give away nothing of a locked unit`, async () => {
      const d = door();
      const {body} = await d.ask(who, {book: ID});
      assert.equal(body.whole, false);
      assert.equal(body.freeTo, FREE_TO);
      assert.deepEqual(body.units[2], {n: 3, title: "Boats", topic: 1, from: 25, to: 34});
      assert.equal(body.units[1].headings.length, 2);
      assert.ok(!JSON.stringify(body).includes("More Boats"));
      const hidden = (await d.ask(who, {book: ID, find: "secretword"})).body;
      assert.deepEqual(hidden, {total: 0, split: false, units: [], hits: []}, "a word only in locked pages is not found, and not counted");
      const both = (await d.ask(who, {book: ID, find: "common word"})).body;
      assert.equal(both.total, 20);
      assert.ok(both.hits.every((h) => h.page <= FREE_TO));
      const named = (await d.ask(who, {book: ID, find: "boats"})).body;
      assert.deepEqual(named.units.map((u) => u.n), [3], "a locked unit is still found by its public title");
      assert.equal(named.total, 0);
    });
  }

  for (const who of WHOLE) {
    await test(`${who}: every page, every heading, every word`, async () => {
      const d = door();
      for (let p = 1; p <= 35; p++) assert.equal(String((await d.ask(who, {book: ID, page: String(p)})).body), `picture of page ${p}`);
      const {body} = await d.ask(who, {book: ID});
      assert.equal(body.whole, true);
      assert.equal(body.units[2].headings.length, 2);
      assert.equal((await d.ask(who, {book: ID, find: "secretword"})).body.total, 11);
    });
  }

  await test("a page number written in a clever way opens nothing", async () => {
    const d = door();
    for (const page of ["0", "-1", "36", "9999", "25.0", "2 5", " 25", "+25", "0x19", "1e1", "٢٥", "25,1", "1/../0025", "../pages/0025", "%32%35", "", "NaN",
      ["1", "25"], {gt: "1"}, true]) {
      const res = await d.ask("unpaid teacher", {book: ID, page});
      assert.equal(res.code, 404, JSON.stringify(page));
    }
    // Leading zeros are the same number, so the same lock.
    assert.equal((await d.ask("unpaid teacher", {book: ID, page: "0025"})).code, 403);
    assert.equal((await d.ask("unpaid teacher", {book: ID, page: "0024"})).code, 200);
  });

  await test("a picture name cannot reach another file", async () => {
    const d = door();
    for (const picture of ["../pages/0025", "unit-3/../../pages/0025", "unit-99", "unit-0", "pages/0025", "book", "text.json", "", ["cover"], "COVER"]) {
      assert.equal((await d.ask("unpaid teacher", {book: ID, picture})).code, 404, JSON.stringify(picture));
    }
    assert.equal(String((await d.ask("unpaid teacher", {book: ID, picture: "unit-3"})).body), "unit 3", "the card's small picture is for every teacher");
    assert.equal(String((await d.ask("unpaid teacher", {book: ID, picture: "cover"})).body), "cover");
  });

  await test("only a book on the list opens", async () => {
    const d = door();
    for (const book of ["other", "", "../secret", "constructor", "__proto__", [ID], `${ID}/`]) {
      assert.equal((await d.ask("admin", {book, page: "1"})).code, 404, JSON.stringify(book));
    }
  });

  await test("the switch is off: teachers see an empty shelf and no page, paid or not; an admin sees all", async () => {
    const d = door({open: false});
    for (const who of ["unpaid teacher", "Pro teacher", "Max teacher"]) {
      assert.deepEqual((await d.ask(who)).body, {books: [], forAdminsOnly: false});
      for (const q of [{book: ID}, {book: ID, page: "1"}, {book: ID, picture: "cover"}, {book: ID, find: "openword"}]) {
        assert.equal((await d.ask(who, q)).code, 404);
      }
    }
    assert.deepEqual(d.reads, [], "nothing was read for them");
    const shelf = (await d.ask("admin")).body;
    assert.equal(shelf.books.length, 1);
    assert.equal(shelf.forAdminsOnly, true);
    assert.equal((await d.ask("admin", {book: ID, page: "30"})).code, 200);
  });

  await test("the files are not in the bucket yet: an empty shelf, for everybody", async () => {
    const d = door({bucket: new Map()});
    assert.deepEqual((await d.ask("Pro teacher")).body, {books: [], forAdminsOnly: false});
    assert.deepEqual((await d.ask("admin")).body.books, []);
    assert.equal((await d.ask("admin", {book: ID, page: "1"})).code, 404);
  });

  await test("a Teacher's Guide: admins only, from the bucket, by a note key and nothing else", async () => {
    const guide = JSON.stringify({noteKey: "g7sci_ss_9_9", title: "A made-up guide"});
    const bucket = new Map([...files, ["teacher-guides/g7sci_ss_9_9.json", Buffer.from(guide)]]);
    assert.equal(core.guidePath("g7sci_ss_9_9"), "teacher-guides/g7sci_ss_9_9.json");
    for (const bad of ["../teacher-books/x", "g7sci_ss_9_9.json", "g7sci_ss_9_9/..", "G7SCI_SS", "", "g7sci ss", "teacher-guides/g7sci_ss_9_9"]) {
      assert.equal(core.guidePath(bad), null, `not a note key: ${bad}`);
    }
    for (const who of ["admin", "super admin"]) {
      const d = door({bucket, open: false});
      const res = await d.ask(who, {guide: "g7sci_ss_9_9"});
      assert.equal(res.code, 200);
      assert.equal(String(res.body), guide);
      assert.equal(res.headers["Cache-Control"], "private, no-store");
      assert.match(res.headers["Content-Type"], /^application\/json/);
      assert.equal((await d.ask(who, {guide: "g7sci_ss_8_8"})).code, 404, "a guide not in the bucket yet");
      assert.equal((await d.ask(who, {guide: "../teacher-books/x"})).body.reason, "no-guide");
      assert.equal((await d.ask(who, {guide: ["g7sci_ss_9_9"]})).code, 404, "a repeated parameter is not a key");
    }
    for (const who of ["Max teacher", "unpaid teacher", "learner", "parent"]) {
      const d = door({bucket});
      assert.notEqual((await d.ask(who, {guide: "g7sci_ss_9_9"})).code, 200, `${who} reads no guide`);
      assert.ok(!d.reads.some((f) => f.startsWith("teacher-guides/")), `nothing was read for ${who}`);
    }
    assert.equal((await door({bucket}).ask(null, {guide: "g7sci_ss_9_9"})).code, 401);
  });

  await test("a book's own line about itself is sent only when its book.json has one", async () => {
    assert.equal(core.aboutOf({...BOOK, about: "  A made-up teacher's guide.  "}), "A made-up teacher's guide.");
    assert.equal(core.aboutOf({...BOOK, about: "   "}), "");
    assert.equal(core.aboutOf({...BOOK, about: 7}), "");
    assert.equal(core.aboutOf({...BOOK, about: "x".repeat(300)}).length, 200);
    assert.equal(core.contentsFor(ENTRY, {...BOOK, about: "Made-up words."}, true).about, "Made-up words.");
    assert.equal("about" in core.contentsFor(ENTRY, BOOK, true), false);
  });

  await test("the shelf says what this teacher may read", async () => {
    const d = door();
    assert.deepEqual((await d.ask("unpaid teacher")).body.books,
        [{id: ID, title: "A made-up book", pages: 35, units: 3, freeUnits: 2, whole: false}]);
    assert.equal((await d.ask("Pro teacher")).body.books[0].whole, true);
  });

  await test("an email not verified, a suspended account and a deleted one are refused", async () => {
    const d = door();
    const res = await d.ask("Pro teacher", {book: ID, page: "1"}, {token: {email_verified: false}});
    assert.equal(res.code, 403);
    assert.equal(res.body.reason, "email-unverified");
    store[userPath("Max teacher")] = {...PEOPLE["Max teacher"], status: "suspended"};
    assert.equal((await d.ask("Max teacher", {book: ID, page: "1"})).body.reason, "account-suspended");
    store["accountPurgeJobs/unpaid teacher"] = {status: "running"};
    assert.equal((await d.ask("unpaid teacher", {book: ID, page: "1"})).code, 403);
    reset();
  });

  await test("paying opens the book at once; a plan that ends closes it within a minute", async () => {
    const clock = {ms: 1000};
    const d = door({clock});
    const locked = {book: ID, page: "30"};
    assert.equal((await d.ask("unpaid teacher", locked)).code, 403);
    store[userPath("unpaid teacher")] = PEOPLE["Pro teacher"];
    assert.equal((await d.ask("unpaid teacher", locked)).code, 200, "asked again straight after paying");
    store[userPath("unpaid teacher")] = PEOPLE["teacher whose Pro ended"];
    clock.ms += STANDING_TTL_MS;
    assert.equal((await d.ask("unpaid teacher", locked)).code, 403);
    reset();
  });

  await test("one person's standing is never another's", async () => {
    const d = door();
    assert.equal((await d.ask("Pro teacher", {book: ID, page: "30"})).code, 200);
    assert.equal((await d.ask("unpaid teacher", {book: ID, page: "30"})).code, 403);
    assert.equal((await d.ask("learner", {book: ID, page: "30"})).code, 403);
  });

  await test("when the database cannot be read, nothing opens", async () => {
    const d = door();
    const {doc} = db;
    db.doc = () => ({get: async () => { throw new Error("offline"); }});
    const res = await d.ask("Pro teacher", {book: ID, page: "30"});
    db.doc = doc;
    assert.equal(res.code, 500);
    assert.ok(!JSON.stringify(res.body).includes("offline"), "and the reason stays on the server");
  });

  await test("no answer may be kept by the browser, Hosting or the next person", async () => {
    const d = door();
    for (const q of [{}, {book: ID}, {book: ID, page: "1"}, {book: ID, page: "30"}, {book: ID, find: "openword"}]) {
      assert.equal((await d.ask("unpaid teacher", q)).headers["Cache-Control"], "private, no-store");
    }
    assert.equal((await d.ask("unpaid teacher", {book: ID, page: "1"})).headers["Content-Type"], "image/webp");
  });

  await test("only the cover and a unit's small picture may stay in the teacher's own browser, for a day", async () => {
    const d = door();
    for (const picture of ["cover", "unit-3"]) {
      const res = await d.ask("unpaid teacher", {book: ID, picture});
      assert.equal(res.code, 200);
      assert.equal(res.headers["Cache-Control"], "private, max-age=86400", picture);
      assert.ok(!res.headers["Cache-Control"].includes("public"), "never Hosting");
    }
    const page = await d.ask("Pro teacher", {book: ID, page: "30"});
    assert.equal(page.headers["Cache-Control"], "private, no-store", "a page is never kept");
  });

  await test("the book list is read a few at a time, and keeps its order", async () => {
    const {inTurns} = require("./teacherBooksHandler");
    let now = 0;
    let most = 0;
    const out = await inTurns([5, 1, 4, 2, 3, 0, 6], 3, async (n) => {
      now += 1;
      most = Math.max(most, now);
      await new Promise((done) => setTimeout(done, n));
      now -= 1;
      return n * 10;
    });
    assert.deepEqual(out, [50, 10, 40, 20, 30, 0, 60]);
    assert.equal(most, 3);
    assert.deepEqual(await inTurns([], 3, async () => 1), []);
  });

  await test("only GET, and the phone app's question before it", async () => {
    const d = door();
    for (const method of ["POST", "PUT", "DELETE", "HEAD"]) assert.equal((await d.ask("admin", {}, {req: {method}})).code, 405);
    const res = await d.ask(null, {}, {req: {method: "OPTIONS", get: (h) => (h === "origin" ? "https://localhost" : undefined)}});
    assert.equal(res.code, 204);
    assert.equal(res.headers["Access-Control-Allow-Origin"], "https://localhost");
  });

  await test("too many searches are slowed down", async () => {
    assert.equal((await door({limited: true}).ask("Pro teacher", {book: ID, find: "openword"})).code, 429);
  });

  await test("search: plurals, phrases, signs, and words that would break a pattern", async () => {
    const find = (query) => core.searchBook({entry: ENTRY, book: BOOK, text: TEXT, query, whole: true});
    assert.equal(find("openwords").total, 20, "a plural finds the word");
    assert.equal(find("≡").total, 31, "one maths sign is enough");
    assert.equal(find("w").total, 0, "one letter is not");
    assert.equal(find("page 7").hits[0].page, 7);
    assert.equal(find("word common").split, true, "all the words, though not side by side");
    for (const q of ["(", "[a-", "\\", "a|b", "(a+)+$", "?".repeat(500), "x ".repeat(500)]) assert.equal(typeof find(q).total, "number", q.slice(0, 9));
    const [hit] = find("string").hits;
    assert.equal(hit.words.map(([t]) => t).join("").includes("string"), true);
    assert.deepEqual(hit.words.filter(([, on]) => on), [["string", true]]);
    assert.equal(find("kites").hits.length, 0);
    assert.deepEqual(find("kites").units, [{n: 1, title: [["Kites", true]]}]);
  });

  // ── The workbooks ─────────────────────────────────────────────────────
  const [WB, WB2] = core.workbooksOf(ID);
  const EARLIES = core.BOOKS.filter((b) => b.section === "early-childhood");
  const EARLY = EARLIES[0];
  const ofClass = (name) => EARLIES.filter((b) => b.className === name);
  const [EARLY2, SHEETS2] = ofClass("Nursery Two");
  const wbUnit = (n, from, to, more = {}) => ({n, title: `Made-up ${n}`, from, to, headings: [[from, `First work ${n}`], [from + 7, `Later work ${n}`]], ...more});
  const size = (folds, books, answers) => ({folds, answers, books: books.map(([n, from, to, cover]) => ({
    n, title: `Unit ${n}`, from, to, sheets: 3, saveAs: `Made-up ${folds} ${n}.pdf`, cover: cover ? `Made-up ${folds} ${n}, cover.pdf` : null}))});
  const WORKBOOK = {
    title: "A made-up workbook", short: "Workbook", term: 1, edition: "A4", pages: 24, answers: true,
    units: [wbUnit(1, 1, 10), wbUnit(3, 11, 20), wbUnit(90, 21, 24, {plain: true, title: "Notes"})],
    print: {
      a3: size("A4", [[1, 1, 12, true]], "Made-up A3 answers.pdf"),
      a4: size("A5", [[1, 1, 10, true], [2, 11, 20, false], [3, 21, 24, false]], "Made-up A4 answers.pdf"),
    },
  };
  const NO_ANSWERS = {...WORKBOOK, title: "A made-up first workbook", forWhom: "3 to 4 years", answers: false,
    print: {a4: size("A5", [[1, 1, 20, false]], null)}};
  const FILES = ["a3-1", "a3-1-cover", "a3-answers", "a4-1", "a4-1-cover", "a4-2", "a4-3", "a4-answers"];
  const withWorkbooks = new Map(files);
  for (const [entry, made] of [[WB, WORKBOOK], [EARLY, NO_ANSWERS]]) {
    withWorkbooks.set(core.contentsPath(entry.folder), JSON.stringify(made));
    withWorkbooks.set(`teacher-books/${entry.folder}/cover.webp`, Buffer.from("its cover"));
    for (let p = 1; p <= 24; p++) {
      withWorkbooks.set(core.pagePath(entry.folder, p), Buffer.from(`learner page ${p}`));
      withWorkbooks.set(core.answersPath(entry.folder, p), Buffer.from(`answers ${p}`));
    }
    for (const f of FILES) withWorkbooks.set(core.printPath(entry.folder, f), Buffer.from(`pdf ${f}`));
  }
  const wdoor = (more = {}) => door({bucket: withWorkbooks, ...more});
  const PRO = ["Pro teacher", "teacher on the old name of Pro"];
  const ALL_OF_IT = ["Max teacher", "admin", "super admin"];
  const SAMPLE = workbooks.WORKBOOK_RULES.free.pages;

  await test("workbooks: signed out, a learner, a parent and an account with no role get nothing, and no file is looked at", async () => {
    const d = wdoor();
    const asks = [{book: WB.id}, {book: WB.id, page: "1"}, {book: WB.id, page: "1", answers: "1"}, {book: WB.id, picture: "cover"},
      ...FILES.map((file) => ({book: WB.id, file}))];
    for (const q of asks) {
      assert.equal((await d.ask(null, q)).code, 401);
      for (const who of NOBODY) assert.equal((await d.ask(who, q)).body.reason, "not-a-teacher");
    }
    assert.deepEqual(d.reads, []);
  });

  for (const who of PART) {
    await test(`workbooks, ${who}: the sample pages, no answers, no file`, async () => {
      const d = wdoor();
      for (let p = 1; p <= 24; p++) {
        assert.equal((await d.ask(who, {book: WB.id, page: String(p)})).code, p <= SAMPLE ? 200 : 403, `page ${p}`);
        assert.equal((await d.ask(who, {book: WB.id, page: String(p), answers: "1"})).body.reason, "locked", `answers ${p}`);
      }
      for (const file of FILES) assert.equal((await d.ask(who, {book: WB.id, file})).body.reason, "locked", file);
      assert.ok(!d.reads.some((f) => /\/(answers|print)\//.test(f)), "neither the answers nor a file is ever read from the bucket");
      const {body} = await d.ask(who, {book: WB.id});
      assert.equal(body.whole, false);
      assert.equal(body.freeTo, SAMPLE);
      assert.equal(body.answers.open, false);
      assert.ok(!JSON.stringify(body).includes("Later work"), "a heading past the sample is not told");
    });
  }

  for (const who of PRO) {
    await test(`workbooks, ${who}: every page and the answers on the screen, and NO file: printing comes with Max`, async () => {
      const d = wdoor();
      assert.equal(String((await d.ask(who, {book: WB.id, page: "24"})).body), "learner page 24");
      assert.equal(String((await d.ask(who, {book: WB.id, page: "24", answers: "1"})).body), "answers 24");
      for (const file of FILES) {
        assert.equal((await d.ask(who, {book: WB.id, file})).body.reason, "locked", file);
      }
      assert.ok(!d.reads.some((f) => f.includes("/print/")), "no file is ever read from the bucket");
      const {body} = await d.ask(who, {book: WB.id});
      const a4 = body.prints.find((p) => p.paper === "a4");
      assert.deepEqual(a4.books.map((b) => [b.id, b.open, b.comesWith]), [["a4-1", false, "Max"], ["a4-2", false, "Max"], ["a4-3", false, "Max"]]);
      assert.equal(a4.answers.comesWith, "Max");
      assert.deepEqual([body.canPrint, body.printWith], [false, "Max"]);
      const card = (await d.ask(who)).body.books.find((b) => b.id === WB.id);
      assert.deepEqual([card.canPrint, card.printWith], [false, "Max"], "the shelf knows it too");
    });
  }

  for (const who of ALL_OF_IT) {
    await test(`workbooks, ${who}: every page and every file, in both sizes`, async () => {
      const d = wdoor();
      for (const file of FILES) {
        const res = await d.ask(who, {book: WB.id, file});
        assert.equal(String(res.body), `pdf ${file}`);
        assert.equal(res.headers["Content-Type"], "application/pdf");
        assert.equal(res.headers["Cache-Control"], "private, no-store");
      }
      const {body} = await d.ask(who, {book: WB.id});
      assert.equal(body.canPrint, true);
      assert.ok(body.prints.every((p) => p.answers.open && p.books.every((b) => b.open)));
    });
  }

  await test("workbooks: a file's name opens that file only, and a cover is its own size's and number's", async () => {
    const d = wdoor();
    for (const file of ["", "a4", "a4-0", "a4-9", "a4-10", "a5-1", "A4-1", "a4-2-cover", "a4-1-answers", "a4-1.pdf", "../book.json", "a4-1/../a4-2", " a4-1", ["a4-1"], {a: "a4-1"}, "__proto__", "constructor"]) {
      assert.equal((await d.ask("admin", {book: WB.id, file})).code, 404, JSON.stringify(file));
    }
    const {body} = await d.ask("admin", {book: WB.id});
    for (const p of body.prints) for (const b of p.books) if (b.cover) assert.equal(b.cover.id, `${p.paper}-${b.n}-cover`);
    assert.equal(body.prints.find((p) => p.paper === "a4").books[1].cover, null, "a cover inside the file is not offered apart");
  });

  await test("workbooks: a book has no files and no answer pages, and a workbook with no teacher's copy says so", async () => {
    const d = wdoor();
    assert.equal(String((await d.ask("unpaid teacher", {book: ID, page: "30", answers: "1"})).body.reason), "locked");
    assert.equal((await d.ask("admin", {book: ID, file: "a4-1"})).headers["Content-Type"], undefined);
    assert.equal((await d.ask("admin", {book: EARLY.id, page: "1", answers: "1"})).code, 404);
    assert.equal((await d.ask("admin", {book: EARLY.id, file: "a4-answers"})).code, 404);
    assert.equal((await d.ask("admin", {book: EARLY.id, file: "a3-1"})).code, 404);
    for (const answers of ["0", "true", "", ["1"]]) assert.equal((await d.ask("admin", {book: WB.id, page: "1", answers})).code, 404);
    assert.equal((await d.ask("admin", {book: WB.id, find: "words"})).code, 404);
    assert.equal((await d.ask("admin", {book: WB.id, picture: "unit-1"})).code, 404);
  });

  await test("workbooks: each stands under its own book, the early ones on their own, and only when its files are there", async () => {
    const d = wdoor();
    const {books} = (await d.ask("unpaid teacher")).body;
    assert.deepEqual(books.map((b) => b.id), [ID, WB.id, EARLY.id]);
    assert.deepEqual([books[1].goesWith, books[1].units, books[1].papers], [ID, [1, 3], ["a3", "a4"]]);
    assert.deepEqual([books[2].goesWith, books[2].section, books[2].forWhom], [null, "early-childhood", "3 to 4 years"]);
    assert.deepEqual((await d.ask("unpaid teacher", {book: ID})).body.workbooks.map((w) => w.id), [WB.id]);
    const {body} = await d.ask("Pro teacher", {book: WB.id});
    assert.deepEqual(body.parent, {id: ID, title: "A made-up book"});
    assert.deepEqual(body.units.map((u) => u.inBook), [5, 25, 0], "a unit knows where it starts in the book");
    assert.equal((await d.ask("admin", {book: WB2.id})).code, 404);
  });

  await test("workbooks: two classes of one age are told apart by the class name, on the shelf and inside", async () => {
    assert.deepEqual([...new Set(EARLIES.map((b) => b.className))], ["Nursery One", "Nursery Two", "Reception"]);
    assert.equal(new Set(core.BOOKS.map((b) => b.id)).size, core.BOOKS.length);
    assert.equal(new Set(core.BOOKS.map((b) => b.folder)).size, core.BOOKS.length);
    const bucket = new Map(withWorkbooks);
    bucket.set(core.contentsPath(EARLY2.folder), JSON.stringify({...NO_ANSWERS, cards: true}));
    const d = door({bucket});
    const early = (await d.ask("admin")).body.books.filter((b) => b.section === "early-childhood");
    assert.deepEqual(early.map((b) => [b.title, b.short, b.forWhom]), [
      ["Nursery One: A made-up first workbook", "Nursery One: Workbook", "3 to 4 years"],
      ["Nursery Two: A made-up first workbook", "Nursery Two: Workbook", "3 to 4 years"],
    ], "and Reception waits for its files");
    const {body} = await d.ask("admin", {book: EARLY2.id});
    assert.deepEqual([body.title, body.cards, body.middle], ["Nursery Two: A made-up first workbook", true, false]);
    assert.equal((await d.ask("admin", {book: WB.id})).body.title, WORKBOOK.title, "a workbook of a grade keeps its title");
  });

  // ── The worksheets ──────────────────────────────────────────────────
  const SET = {
    title: "Made-up worksheets", short: "Worksheets", forWhom: "3 to 4 years", term: 1, pages: 9, numbered: 9, answers: false,
    units: [1, 4, 7].map((from, i) => ({n: i + 1, word: "Topic", title: `Made-up topic ${i + 1}`, from, to: from + 2, headings: [0, 1, 2].map((k) => [from + k, `Made-up sheet ${from + k}`])})),
    worksheets: {kids: [3, 5, 6, 7, 8, 9, 10, 11, 12], pages: 20, root: 19, size: 21, xref: 999},
    print: {a4: {folds: null, answers: null, books: [{n: 1, title: "", from: 1, to: 9, sheets: 9, saveAs: "Made-up worksheets.pdf", cover: null}]}},
  };
  const setDoor = () => {
    const bucket = new Map(withWorkbooks);
    bucket.set(core.contentsPath(SHEETS2.folder), JSON.stringify(SET));
    for (let p = 1; p <= 9; p++) bucket.set(core.pagePath(SHEETS2.folder, p), Buffer.from(`sheet ${p}`));
    bucket.set(core.printPath(SHEETS2.folder, "a4-1"), Buffer.from("pdf of every sheet"));
    return door({bucket});
  };

  await test("worksheets: each class has a set, right after its workbook, with the class name", async () => {
    for (const name of ["Nursery One", "Nursery Two", "Reception"]) {
      const [workbook, set, ...more] = ofClass(name);
      assert.deepEqual([workbook.id.endsWith("worksheets"), set.id.endsWith("worksheets"), more.length], [false, true, 0], name);
      assert.equal(core.BOOKS.indexOf(set), core.BOOKS.indexOf(workbook) + 1, name);
    }
    const {books} = (await setDoor().ask("admin")).body;
    const card = books.find((b) => b.id === SHEETS2.id);
    assert.deepEqual([card.short, card.worksheets, card.section], ["Nursery Two: Worksheets", 9, "early-childhood"]);
    assert.ok(books.filter((b) => b.kind === "workbook" && b.id !== SHEETS2.id).every((b) => b.worksheets === 0));
  });

  await test("worksheets: they have a rule of their own, today the same as the workbooks'", async () => {
    for (const plan of ["free", "pro", "max", "admin", "trial"]) assert.deepEqual(workbooks.rulesFor(plan, SET), workbooks.rulesFor(plan, WORKBOOK), plan);
    const {free, pro, max} = workbooks.WORKSHEET_RULES;
    const d = setDoor();
    const seen = async (who) => (await d.ask(who, {book: SHEETS2.id})).body;
    for (const [who, rules] of [["unpaid teacher", free], ["Pro teacher", pro], ["Max teacher", max], ["admin", max]]) {
      const body = await seen(who);
      const prints = rules.print > 0;
      assert.equal(body.canPrint, prints, who);
      assert.equal(Boolean(body.inFile), prints, `${who}: where the sheets are in the file`);
      assert.equal((await d.ask(who, {book: SHEETS2.id, file: "a4-1"})).code, prints ? 200 : 403, who);
      for (let p = 1; p <= 9; p++) assert.equal((await d.ask(who, {book: SHEETS2.id, page: String(p)})).code, p <= rules.pages ? 200 : 403, `${who}, sheet ${p}`);
      assert.equal(body.units.flatMap((u) => u.headings).length, Math.min(9, rules.pages), `${who}: a locked sheet's title is not told`);
      assert.equal(body.answers.has, false);
    }
    assert.equal((await d.ask("admin", {book: EARLY.id})).body.inFile, null, "a workbook is not taken apart");
    for (const file of ["a3-1", "a4-2", "a4-answers", "a4-1-cover"]) assert.equal((await d.ask("admin", {book: SHEETS2.id, file})).code, 404, file);
  });

  await test("workbooks: closed to every teacher while the switch is off", async () => {
    const d = wdoor({open: false});
    for (const q of [{book: WB.id}, {book: WB.id, page: "1"}, {book: WB.id, file: "a4-1"}, {book: WB.id, picture: "cover"}]) {
      assert.equal((await d.ask("Max teacher", q)).code, 404);
      assert.equal((await d.ask("admin", q)).code, 200);
    }
  });

  await test("workbooks: moving from Pro to Max opens the rest at once; an ended plan closes the files", async () => {
    const clock = {ms: 1000};
    const d = wdoor({clock});
    const second = {book: WB.id, file: "a4-2"};
    assert.equal((await d.ask("Pro teacher", second)).code, 403);
    store[userPath("Pro teacher")] = PEOPLE["Max teacher"];
    assert.equal((await d.ask("Pro teacher", second)).code, 200);
    store[userPath("Pro teacher")] = PEOPLE["teacher whose Max ended"];
    clock.ms += STANDING_TTL_MS;
    assert.equal((await d.ask("Pro teacher", second)).code, 403);
    assert.equal((await d.ask("Pro teacher", {book: WB.id, page: "24", answers: "1"})).code, 403);
    reset();
  });

  await test("workbooks: too many files are slowed down, and a missing file breaks nothing", async () => {
    assert.equal((await wdoor({limited: true}).ask("Max teacher", {book: WB.id, file: "a4-1"})).code, 429);
    const bucket = new Map(withWorkbooks);
    bucket.delete(core.printPath(WB.folder, "a4-1"));
    assert.equal((await wdoor({bucket}).ask("Max teacher", {book: WB.id, file: "a4-1"})).code, 500);
  });

  console.log(`\n${passed} checks passed.`);
})().catch((err) => {
  process.stderr.write(`${err.stack}\n`);
  process.exit(1);
});
