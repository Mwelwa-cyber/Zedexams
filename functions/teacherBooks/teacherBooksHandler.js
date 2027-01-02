"use strict";

/**
 * GET /api/teacher/books — the only way to a book's pages (rules: teacherBooksCore.js).
 *
 *   (nothing)                 the shelf: what each open book is called
 *   ?book=<id>                its contents, without the headings of locked units
 *   ?book=<id>&page=<n>       one page, as a picture
 *   ?book=<id>&picture=<name> the cover or a unit's small picture
 *   ?book=<id>&find=<words>   search
 *
 * and for a workbook (its rules: workbooksCore.js)
 *   ?book=<id>&page=<n>&answers=1  the same page with the answers
 *   ?book=<id>&file=<name>         a PDF to print
 *
 * and, for admins only,
 *   ?guide=<noteKey>               one Teacher's Guide, as JSON (teacherBooksCore.js guidePath)
 *
 * The bytes go through this function, never through a Storage link: a link can
 * be sent on to somebody who has not paid. Every answer is `no-store`, so
 * neither Hosting nor the next person on a shared computer keeps a page. The one
 * exception is the cover and a unit's small picture (`?picture=`): every
 * teacher may see them, locked unit or not, so the teacher's own browser keeps
 * them for a day (`private`: never Hosting) and the shelf does not ask the
 * server for them again on every visit (2027-01-01, the owner: books were slow).
 *
 * A book is hidden from teachers until settings/global.featureFlags
 * .booksForTeachers is on (Admin → Settings → Developer). Admins read it as
 * soon as its files are in the bucket, so it can be tried first. With no files
 * the shelf is empty and the page says books are coming soon.
 *
 * Everything it needs from Firebase is passed in, so the tests run the real
 * handler with plain node.
 */

const core = require("./teacherBooksCore");
const workbooks = require("./workbooksCore");

// How long an instance trusts that somebody has the whole book. Only that
// answer is kept: a teacher who has just paid is asked about again at once.
const STANDING_TTL_MS = 60 * 1000;
const SHELF_TTL_MS = 60 * 1000;
// A cover or unit picture, in the teacher's own browser. A new edition is a new
// folder with the same book id, so a changed cover can be a day late.
const PICTURE_CACHE = "private, max-age=86400";

// How many book.json files are read at once (the owner asked for a few at a time, 2027-01-01).
const READ_AT_ONCE = 3;

/** `fn` over `list`, at most `limit` at a time, answers in the list's order. */
async function inTurns(list, limit, fn) {
  const out = new Array(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await fn(list[i]);
    }
  };
  await Promise.all(Array.from({length: Math.min(limit, list.length)}, worker));
  return out;
}

const notFound = (err) => err && (err.code === 404 || err.code === "storage/object-not-found");

function createTeacherBooksHandler({
  applyCors, verifyIdToken, assertDecodedVerified, softVerifyAppCheckHttp, guardHttpRateLimit,
  readRole, readPlan, readSwitch, readFile, now = Date.now,
}) {
  const standings = new Map(); // uid → {at, standing}
  const books = new Map(); // folder → {at, book} | {at, book: null}
  const texts = new Map(); // folder → string[]

  async function standingOf(decoded, {afresh = false} = {}) {
    const kept = standings.get(decoded.uid);
    if (!afresh && kept && now() - kept.at < STANDING_TTL_MS) return kept.standing;
    standings.delete(decoded.uid);
    // Side by side: the database is far from this function. The first decides.
    const [ok, role, plan] = await Promise.allSettled([
      assertDecodedVerified(decoded), readRole(decoded.uid), readPlan(decoded.uid),
    ]);
    if (ok.status === "rejected") throw ok.reason;
    if (role.status === "rejected") throw role.reason;
    if (plan.status === "rejected") throw plan.reason;
    const who = core.readerRole(role.value);
    const standing = {
      who,
      whole: Boolean(who) && (who === "admin" || core.readsWholeBook(plan.value)),
      plan: who === "admin" ? "admin" : plan.value,
    };
    if (standing.whole) {
      if (standings.size > 2000) standings.clear();
      standings.set(decoded.uid, {at: now(), standing});
    }
    return standing;
  }

  /** The book's contents, or null when its files are not in the bucket (yet). */
  async function loadBook(entry) {
    const kept = books.get(entry.folder);
    if (kept && (kept.book || now() - kept.at < SHELF_TTL_MS)) return kept.book;
    let book = null;
    try {
      book = JSON.parse(String(await readFile(core.contentsPath(entry.folder))));
    } catch (err) {
      if (!notFound(err)) throw err;
    }
    books.set(entry.folder, {at: now(), book});
    return book;
  }

  async function loadText(entry) {
    if (!texts.has(entry.folder)) texts.set(entry.folder, JSON.parse(String(await readFile(core.textPath(entry.folder)))));
    return texts.get(entry.folder);
  }

  return async function handleTeacherBooks(req, res) {
    applyCors(req, res);
    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    if (req.method === "OPTIONS") return res.status(204).send("");
    if (req.method !== "GET") return res.status(405).json({error: "GET only"});
    const refuse = (status, reason, error) => res.status(status).json({error, reason});

    try {
      const decoded = await verifyIdToken(req);
      if (!decoded) return refuse(401, "signed-out", "Please sign in first.");
      let standing;
      try {
        standing = await standingOf(decoded);
      } catch (err) {
        // The guard's own refusals (email not verified, suspended, deleted) carry a code; anything else is ours.
        if (!err || !err.code || !["permission-denied", "failed-precondition"].includes(err.code)) throw err;
        return refuse(403, (err.details && err.details.reason) || "account", err.message);
      }
      if (!standing.who) return refuse(403, "not-a-teacher", "These books are for teachers.");
      try {
        await softVerifyAppCheckHttp(req, "apiTeacherBooks");
      } catch {
        return refuse(403, "app-check", "App Check verification failed.");
      }

      const open = standing.who === "admin" || await readSwitch();
      const query = req.query || {};
      // A repeated parameter arrives as a list; only plain text is ever used.
      const ask = (name) => (typeof query[name] === "string" ? query[name] : undefined);

      if (query.guide !== undefined) {
        // Teachers have no guides today; a teacher is told only that there is none.
        const path = standing.who === "admin" ? core.guidePath(ask("guide")) : null;
        if (!path) return refuse(404, "no-guide", "There is no such guide.");
        let bytes;
        try {
          bytes = await readFile(path);
        } catch (err) {
          if (!notFound(err)) throw err;
          return refuse(404, "no-guide", "There is no such guide.");
        }
        res.set("Content-Type", "application/json; charset=utf-8");
        return res.status(200).send(bytes);
      }

      if (query.book === undefined) {
        const shelf = [];
        // A few side by side: on a fresh instance each book.json is a read of its own.
        const entries = open ? core.BOOKS : [];
        const loaded = await inTurns(entries, READ_AT_ONCE, loadBook);
        for (const [i, entry] of entries.entries()) {
          const book = loaded[i];
          if (!book) continue;
          if (core.isWorkbook(entry)) {
            shelf.push({...workbooks.cardFor(entry, book, workbooks.rulesFor(standing.plan, book)), section: entry.section || null});
            continue;
          }
          shelf.push({
            id: entry.id, title: book.title, pages: book.pages, units: book.units.length,
            freeUnits: entry.freeUnits, whole: standing.whole,
            ...(core.aboutOf(book) ? {about: core.aboutOf(book)} : {}),
          });
        }
        return res.status(200).json({books: shelf, forAdminsOnly: standing.who === "admin" && !(await readSwitch())});
      }

      const entry = core.bookById(ask("book"));
      const book = entry && open ? await loadBook(entry) : null;
      if (!book) return refuse(404, "no-book", "This book is not here.");
      if (core.isWorkbook(entry)) return await answerWorkbook({req, res, refuse, ask, query, entry, book, decoded, standing});

      if (query.page !== undefined) {
        const page = core.pageNumber(ask("page"), book);
        if (!page) return refuse(404, "no-page", "This book has no such page.");
        if (core.isLocked(page, core.lastFreePage(book, entry.freeUnits), standing.whole)) {
          return refuse(403, "locked", "This page comes with Pro.");
        }
        return sendPicture(res, core.pagePath(entry.folder, page));
      }

      if (query.picture !== undefined) {
        const path = core.picturePath(entry.folder, ask("picture"), book);
        if (!path) return refuse(404, "no-picture", "This book has no such picture.");
        return sendPicture(res, path, {keep: true});
      }

      if (query.find !== undefined) {
        if (await guardHttpRateLimit(req, res, {action: "teacher-books-find", uid: decoded.uid, userPerMin: 60, ipPerMin: 600})) return undefined;
        return res.status(200).json(core.searchBook({
          entry, book, text: await loadText(entry), query: ask("find"), whole: standing.whole,
        }));
      }

      const under = [];
      const these = core.workbooksOf(entry.id);
      const theirs = await inTurns(these, READ_AT_ONCE, loadBook);
      for (const [i, one] of these.entries()) {
        const its = theirs[i];
        if (its) under.push(workbooks.cardFor(one, its, workbooks.rulesFor(standing.plan, its)));
      }
      return res.status(200).json({...core.contentsFor(entry, book, standing.whole), workbooks: under});
    } catch (err) {
      console.error("[apiTeacherBooks] failed", err && (err.message || err));
      return refuse(500, "failed", "The book could not open. Please try again.");
    }
  };

  async function answerWorkbook({req, res, refuse, ask, query, entry, book, decoded, standing}) {
    const rules = workbooks.rulesFor(standing.plan, book);

    if (query.page !== undefined) {
      const page = core.pageNumber(ask("page"), book);
      if (!page) return refuse(404, "no-page", "This workbook has no such page.");
      if (!workbooks.pageOpen(rules, page)) return refuse(403, "locked", "This page comes with a plan.");
      if (query.answers === undefined) return sendPicture(res, core.pagePath(entry.folder, page));
      if (!book.answers || ask("answers") !== "1") return refuse(404, "no-page", "This workbook has no such page.");
      if (!rules.answers) return refuse(403, "locked", "The answers come with a plan.");
      return sendPicture(res, core.answersPath(entry.folder, page));
    }

    if (query.picture !== undefined) {
      const path = core.picturePath(entry.folder, ask("picture"), book);
      if (!path) return refuse(404, "no-picture", "This workbook has no such picture.");
      return sendPicture(res, path, {keep: true});
    }

    if (query.file !== undefined) {
      const file = workbooks.printFile(ask("file"), book);
      if (!file) return refuse(404, "no-file", "This workbook has no such file.");
      // The plan is read again before a no: a teacher who has just moved from Pro to Max is let in at once.
      const open = workbooks.fileOpen(rules, file) ||
        workbooks.fileOpen(workbooks.rulesFor((await standingOf(decoded, {afresh: true})).plan, book), file);
      if (!open) return refuse(403, "locked", "This file comes with a plan.");
      if (await guardHttpRateLimit(req, res, {action: "teacher-books-file", uid: decoded.uid, userPerMin: 20, ipPerMin: 200})) return undefined;
      const bytes = await readFile(core.printPath(entry.folder, workbooks.fileId(file)));
      res.set("Content-Type", "application/pdf");
      res.set("Content-Disposition", "attachment");
      return res.status(200).send(bytes);
    }

    if (query.find !== undefined) return refuse(404, "no-search", "A workbook is not searched.");

    const parentEntry = entry.goesWith ? core.bookById(entry.goesWith) : null;
    const parent = parentEntry ? await loadBook(parentEntry) : null;
    return res.status(200).json(workbooks.workbookFor({entry, book, rules, parent}));
  }

  /** `keep`: a cover or unit picture, which every teacher may see, stays in their browser for a day. */
  async function sendPicture(res, path, {keep = false} = {}) {
    const bytes = await readFile(path);
    if (keep) res.set("Cache-Control", PICTURE_CACHE);
    res.set("Content-Type", "image/webp");
    return res.status(200).send(bytes);
  }
}

module.exports = {createTeacherBooksHandler, STANDING_TTL_MS, PICTURE_CACHE, inTurns};
