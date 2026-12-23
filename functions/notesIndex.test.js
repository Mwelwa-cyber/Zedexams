/**
 * Node test for the notes list. Run: node functions/notesIndex.test.js
 *
 * Three things matter: a body never gets into the list, the trigger rebuilds
 * exactly when a list changes, and Home and the Notes hub reach the same answers
 * from the list as from the full notes. The last is run over the real Grade 7 set.
 */
const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const {
  hasReadableContent, lightNote, listedGrade, gradesToRebuild, listsByGrade,
} = require("./notesIndexHelpers");

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

const NOTE = {
  title: "1.1 Fractions", subject: "Mathematics", topic: "Fractions", term: 1, grade: "7",
  noteFormat: "study", blocks: [{type: "text", text: "SECRET BODY"}], content: "SECRET BODY",
  searchText: "SECRET BODY", createdBy: "admin1", isPublished: true,
};

ok("an entry holds where a note belongs and never what it says", () => {
  assert.deepEqual(lightNote("n1", NOTE), {
    id: "n1", title: "1.1 Fractions", subject: "Mathematics", topic: "Fractions", term: "1",
    grade: "7", noteFormat: "study", hasContent: true, slideCount: 0, reader: false,
  });
  // Firestore refuses undefined, so a bare document must still give an entry.
  assert.ok(Object.values(lightNote("n2", {})).every((v) => v !== undefined));
  assert.equal(lightNote("n3", {slides: [{}, {}]}).slideCount, 2);
});

ok("a reader note also carries what the Notes hub shows, as words and never sentences", () => {
  const entry = lightNote("n1", {...NOTE, seedKey: "g7math_n_1_1", blocks: [
    {type: "heading", text: "What a fraction is"},
    {type: "paragraph", text: "SECRET BODY " + "word ".repeat(400)},
    {type: "keypoints", items: ["A **fraction** is part of a [[whole]].", "Halves are fractions."]},
    {type: "image", url: "https://zedexams.com/notes/a.png"}, {type: "image", url: "/notes/a.png"},
    {type: "practice", q: "q"}, {type: "quiz", quizId: "quiz-1"}, {type: "quiz", quizId: "quiz-1"},
  ]});
  assert.equal(entry.reader, true);
  assert.deepEqual(entry.quizIds, ["quiz-1"]);
  assert.equal(entry.minutes, 3);
  assert.equal(entry.pictures, 2);
  assert.equal(entry.seedKey, "g7math_n_1_1");
  assert.equal(entry.words, "what fraction part whole halves are fractions");
  assert.ok(!/secret/i.test(JSON.stringify(entry)));
});

ok("only published notes with a usable grade are listed", () => {
  assert.equal(listedGrade(NOTE), "7");
  assert.equal(listedGrade({...NOTE, isPublished: false}), null);
  assert.equal(listedGrade({...NOTE, grade: null}), null);
  assert.equal(listedGrade({...NOTE, grade: "7/x"}), null);
  assert.equal(listedGrade(null), null);
});

ok("the trigger rebuilds when a list changes and only then", () => {
  const draft = {...NOTE, isPublished: false};
  assert.deepEqual(gradesToRebuild(null, draft), [], "a new draft");
  assert.deepEqual(gradesToRebuild(draft, {...draft, title: "x"}), [], "a draft being typed");
  assert.deepEqual(gradesToRebuild(draft, NOTE), ["7"], "published");
  assert.deepEqual(gradesToRebuild(NOTE, draft), ["7"], "taken down");
  assert.deepEqual(gradesToRebuild(NOTE, null), ["7"], "deleted");
  assert.deepEqual(gradesToRebuild(NOTE, {...NOTE, title: "New"}), ["7"], "renamed");
  assert.deepEqual(gradesToRebuild(NOTE, {...NOTE, grade: "6"}), ["7", "6"], "moved grade");
  assert.deepEqual(gradesToRebuild(NOTE, {...NOTE, blocks: []}), ["7"], "emptied");
  assert.deepEqual(
      gradesToRebuild(NOTE, {...NOTE, blocks: [{type: "text", text: "fixed"}]}), [], "body edited");
});

// ── The write guard: an older reading never replaces a newer one ─────────
const Module = require("node:module");
const realLoad = Module._load;
Module._load = function(request, ...rest) {
  if (request === "firebase-admin/firestore") {
    return {FieldValue: {serverTimestamp: () => "now"}, getFirestore: () => null};
  }
  return realLoad.call(this, request, ...rest);
};
const {rebuildAll, rebuildGrade} = require("./notesIndex");
Module._load = realLoad;

const at = (ms) => ({toMillis: () => ms});
function fakeDb(published, lists, readTime) {
  const lessons = {
    filters: [],
    where(field, _op, value) {
      return {...this, filters: [...this.filters, [field, value]]};
    },
    limit() {
      return this;
    },
    async get() {
      const docs = published.filter((d) => this.filters.every(([f, v]) => d[f] === v));
      return {readTime: at(readTime), docs: docs.map((d) => ({id: d.id, data: () => d}))};
    },
  };
  const index = {
    doc: (id) => ({id}),
    listDocuments: async () => Object.keys(lists).map((id) => ({id})),
  };
  return {
    collection: (name) => (name === "lessons" ? lessons : index),
    runTransaction: (fn) => fn({
      get: async (ref) => ({exists: ref.id in lists, data: () => lists[ref.id]}),
      set: (ref, data) => {
        lists[ref.id] = data;
      },
    }),
  };
}

async function main() {
  const six = {...NOTE, id: "a", grade: "6"};
  const seven = {...NOTE, id: "b"};
  const lists = {5: {notes: [{id: "gone"}], builtFrom: at(1)}};
  await rebuildAll(fakeDb([six, seven, {...NOTE, id: "c", isPublished: false}], lists, 10));
  ok("the hourly run builds every grade and empties one with nothing left", () => {
    assert.deepEqual(lists["6"].notes.map((n) => n.id), ["a"]);
    assert.deepEqual(lists["7"].notes.map((n) => n.id), ["b"]);
    assert.deepEqual(lists["5"].notes, []);
  });

  await rebuildGrade(fakeDb([], lists, 5), "7");
  ok("a slow rebuild that read the notes earlier does not undo a later one", () => {
    assert.equal(lists["7"].count, 1);
  });
  await rebuildGrade(fakeDb([], lists, 20), "7");
  ok("a later one does replace it", () => assert.equal(lists["7"].count, 0));

  // ── The browser's side, over the real notes ────────────────────────────
  const src = "../src/features/learnerHome/lib";
  const {noteHasReadableContent, isSlideLesson, pickStartHere, normalizeTerm} =
    await import(`${src}/learnerHomeCore.js`);
  const {computeSubjectProgress, subjectIdOf, orderSubjectNotes} =
    await import(`${src}/subjectProgressCore.js`);
  const {weakTopicPractice} = await import(`${src}/weakTopicPractice.js`);

  const shapes = [
    NOTE, {...NOTE, blocks: []}, {noteFormat: "rich_text", content: "<p>Hi</p>"},
    {noteFormat: "rich_text", content: "<p> </p>"}, {noteFormat: "rich_text", content: "<img src=x>"},
    {noteFormat: "file", fileUrl: "u"}, {noteFormat: "file"}, {noteFormat: "visual_slides", deck: {slides: []}},
    {noteFormat: "visual_slides", deck: {}}, {noteFormat: "slides", slides: [{}]}, {slides: []}, {slides: [{}]},
    {content: "x"}, {}, {noteFormat: "something new"},
  ];
  ok("server and browser agree on which notes have anything to read", () => {
    for (const doc of shapes) {
      const entry = lightNote("x", doc);
      assert.equal(hasReadableContent(doc), noteHasReadableContent(doc), JSON.stringify(doc));
      assert.equal(noteHasReadableContent(entry), noteHasReadableContent(doc), JSON.stringify(doc));
      assert.equal(isSlideLesson(entry), isSlideLesson(doc), JSON.stringify(doc));
    }
  });

  const seed = require("../src/features/notes/seed/grade7Seed.json");
  const full = seed.notes.map((n, i) => ({
    noteFormat: "study", isPublished: true, ...n, id: `s${i}`, grade: String(n.grade),
  }));
  const light = listsByGrade(full.map((data) => ({id: data.id, data}))).get("7");
  const inIdOrder = [...light].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  ok("every Grade 7 note is on the list", () => assert.equal(light.length, full.length));

  ok("Home and the subject pages say the same from the list as from the notes", () => {
    const subjects = [...new Set(full.map((n) => subjectIdOf(n.subject)))];
    assert.ok(subjects.length >= 3 && !subjects.includes(null), String(subjects));
    const view = (notes) => subjects.flatMap((subjectId) => [1, 2, 3].map((term) => {
      const subjectNotes = notes.filter((n) => subjectIdOf(n.subject) === subjectId);
      const {summary, topics} = computeSubjectProgress({
        subjectId, grade: "7", term, subjectNotes,
        termNotes: subjectNotes.filter((n) => [null, term].includes(normalizeTerm(n.term))),
        noteProgress: [{noteId: "s0", status: "completed"}, {noteId: "s3", status: "in-progress"}],
      });
      return {
        summary,
        rows: topics.map((t) => [t.name, t.status, t.noteTarget?.id, t.noteTarget?.title]),
        start: pickStartHere([{id: subjectId, label: subjectId, topics}]),
        order: orderSubjectNotes({subjectId, grade: "7", notes: subjectNotes}),
        weak: weakTopicPractice({topic: topics[0]?.name, subject: subjectId}, {notes}),
      };
    }));
    assert.deepEqual(view(inIdOrder), view(full));
  });

  // ── The Notes hub, from the list and from the notes ─────────────────────
  const {hubNote, hasHubFields} = await import("../src/features/notes/lib/hubNote.js");
  const {READER_BLOCK_TYPES} = await import("../src/features/notes/reader/readerCore.js");
  ok("the Notes hub shows the same row from the list as from the note", () => {
    assert.ok(hasHubFields(light) && !hasHubFields([...light, {id: "old"}]) && !hasHubFields(full));
    assert.deepEqual(inIdOrder.map(hubNote), full.map(hubNote));
    assert.ok(full.filter(hubNote).length >= 60, "most of the set is reader notes");
  });
  ok("and for a note holding any one block type", () => {
    const types = [...READER_BLOCK_TYPES, "heading", "paragraph", "quiz", "quickcheck", "keyidea", "table"];
    for (const type of types) {
      const block = {type, text: "Some words here", q: "one two", caption: "c",
        items: ["alpha beta"], url: "/notes/p.png", lines: ["l"], quizId: "z"};
      for (const blocks of [[block], [block, {type: "glossary", entries: []}, null]]) {
        const note = {...NOTE, id: "x", blocks};
        assert.deepEqual(hubNote(lightNote("x", note)), hubNote(note), type);
      }
    }
    for (const note of [{...NOTE, id: "x", noteFormat: null}, {id: "x"}]) {
      assert.equal(hubNote(note), null);
      assert.equal(hubNote(lightNote("x", note)), null);
    }
  });

  const size = (v) => {
    const json = Buffer.from(JSON.stringify(v));
    return {raw: json.length, gz: zlib.gzipSync(json).length};
  };
  const [was, is] = [size(full), size(light)];
  console.log(`  Grade 7, ${full.length} notes: ${was.raw} bytes (${was.gz} compressed) in full, ` +
    `${is.raw} (${is.gz}) as the list`);
  // Raised from 300 bytes a note when the hub's fields joined (2026-12-23): the
  // whole grade is still about a fortieth of the notes the hub used to download.
  ok("the list stays small", () => {
    assert.ok(is.raw < 750 * full.length, `${is.raw} bytes`);
    assert.ok(is.gz < 25000, `${is.gz} bytes compressed`);
  });

  console.log(`\nnotesIndex: ${passed} passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
