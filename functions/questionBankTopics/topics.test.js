/**
 * Topics for bank questions, from the two real syllabuses.
 * Run: node functions/questionBankTopics/topics.test.js
 */

const assert = require("node:assert");
const Module = require("node:module");

// CI runs this without the functions packages. The syllabus is read from its file.
const load = Module._load;
Module._load = function(name, ...rest) {
  if (name === "firebase-admin/firestore") return {getFirestore: () => null};
  return load.call(this, name, ...rest);
};
const {getCurriculumDataTopics} = require("../teacherTools/syllabiCurriculumData");
const {questionBankTopics} = require("./topics");
const core = require("./topicMatchCore");
const grades = require("./topicGradeCore");
const {CUES_BY_SUBJECT, CUES_BY_TOPIC, SAME_IN_NEW, SAME_IN_OLD} = require("./gradeCues");
const {CUES, OWN_TOPICS} = require("./topicCues");
Module._load = load;

const both = Promise.all(["2013", "2023"].map((framework) => getCurriculumDataTopics(null, {framework}))).then((x) => x.flat());
const DELETE = Symbol("delete");
const RUN = "run-00001";

const mcq = (text, answer, others = ["x", "y"], extra = {}) => ({type: "mcq", text, options: [answer, ...others], correctAnswer: 0, ...extra});

async function topicOf(subject, question, grade = "7") {
  const topics = core.topicList(await both, {grade, subject});
  return core.suggestTopic(core.indexTopics(topics), {subject, question});
}
async function expectTopics(subject, rows) {
  for (const [question, topic, sure = true] of rows) {
    const got = await topicOf(subject, typeof question === "string" ? mcq(question, "") : question);
    assert.deepEqual([got && got.topic, got && got.sure], [topic, sure], question.text || question);
  }
}

function fakeDb(bank) {
  const rows = new Map(Object.entries(bank));
  const control = {};
  const get = (o, p) => p.split(".").reduce((v, k) => (v == null ? v : v[k]), o);
  const snap = (id) => ({id, exists: rows.has(id), data: () => rows.get(id)});
  const query = (filters = []) => ({
    where: (f, op, v) => query([...filters, [f, op, v]]), select: () => query(filters), orderBy: () => query(filters), limit: () => query(filters),
    get: async () => ({docs: [...rows.keys()].filter((id) => filters.every(([f, op, v]) =>
      (op === "in" ? v.includes(get(rows.get(id), f)) : get(rows.get(id), f) === v))).map(snap)}),
  });
  return {
    rows, control, getAll: async (...a) => a.filter((r) => r.id).map((r) => snap(r.id)),
    collection: () => ({...query(), doc: (id) => ({id})}),
    doc: () => ({get: async () => ({data: () => control}), set: async ({topics}) => {
      if (topics === DELETE) delete control.topics;
      else control.topics = topics;
    }}),
    runTransaction: (fn) => fn({
      getAll: async (...a) => a.filter((r) => r.id).map((r) => snap(r.id)),
      update: (ref, v) => {
        const next = {...rows.get(ref.id), ...v};
        for (const k of Object.keys(next)) if (next[k] === DELETE) delete next[k];
        rows.set(ref.id, next);
      },
    }),
  };
}
const ask = (db, data, askClaude) => questionBankTopics({
  db, uid: "admin", data, syllabus: () => both, askClaude, documentId: "id",
  serverTimestamp: () => "now", deleteField: () => DELETE, increment: (add) => add,
});
const row = (q, over = {}) => ({ownerId: "t", reviewStatus: "needs_admin", masterEligible: false, grade: "7", subject: "Integrated Science", data: JSON.stringify({passage: null, ...q}), ...over});

const digestion = mcq("Digestion of food begins from the …", "mouth");
const puzzle = mcq("Look at the drawing. Which letter is right?", "A", ["B", "C"]);

const tests = {
  "the grade decides the syllabus: old for Grade 7, new for a Form, both for Grades 1 to 6": async () => {
    const from = (grade) => core.syllabusGrades(core.levelOf(grade)).map((g) => `${g.framework} ${g.grade}`);
    assert.deepEqual(from("G7"), ["2013 G7", "2013 G6", "2013 G5", "2013 G4"]);
    assert.deepEqual(from("Grade 5"), ["2013 G5", "2023 G5", "2013 G4", "2023 G4"]);
    assert.deepEqual([from("2"), from("Form 2"), from("10"), from("ECE"), from("")], [["2013 G2", "2023 G2"], ["2023 G9"], ["2013 G10"], [], []]);
  },

  "a topic is listed once, clean, whatever the tables call it": async () => {
    const labels = (subject, grade = "7") => both.then((all) => core.topicList(all, {grade, subject}).map((t) => t.label));
    assert.equal(core.cleanLabel("7.5 SOCIAL & COMMERCIAL ARITHMETIC"), "Social and Commercial Arithmetic");
    assert.equal(core.cleanLabel("7.6Gardening"), "Gardening");
    assert.deepEqual((await labels("Integrated Science")).sort(), ["Health", "Materials and Energy", "Plants and Animals", "The Environment", "The Human Body"]);
    for (const subject of ["Mathematics", "English", "Social Studies", "creative-technology-studies", "Cinyanja"]) {
      const all = await labels(subject);
      assert.ok(all.length > 4, subject);
      assert.equal(new Set(all.map(core.labelKey)).size, all.length, subject);
      assert.ok(all.every((l) => /^[A-Z0-9]/.test(l) && l.length <= 60), subject);
    }
    assert.ok((await labels("creative-technology-studies")).includes("Needlework"));
    assert.ok((await labels("Physics", "Form 2")).length > 2);
  },

  "every cue names a real topic": async () => {
    for (const [subject, cues] of Object.entries(CUES)) {
      const known = new Set(core.topicList(await both, {grade: "7", subject}).map((t) => core.labelKey(t.label)));
      for (const [label] of cues) assert.ok(known.has(core.labelKey(label)), `${subject}: ${label}`);
    }
    assert.ok(OWN_TOPICS.english.length);
  },

  "Mathematics": () => expectTopics("Mathematics", [
    ["From the Venn diagram below, list down the members of set B only.", "Sets"],
    ["Calculate Bukata's profit percentage.", "Social and Commercial Arithmetic"],
    ["Express 0.15 as a percentage.", "Percentages"],
    ["A bus covered 720km at an average speed of 120km/h. Find the time taken.", "Measurement"],
    ["Find the median of 10, 7, 12 and 20", "Statistics"],
    ["Change 43 to a number in base 5.", "Number Bases"],
    ["What is the Highest Common Factor of 12, 18 and 24?", "Factors and Multiples"],
    ["Which of the marked angles below is a right angle?", "Plane Shapes"],
    // "Litres" alone is measurement. On a shopping bill or in a rounding question it is not.
    ["How many litres of water are in 3 500 millilitres?", "Measurement"],
    ["A parent bought 1 litre of milk at K15.00 and bread at K20.00. Find the total bill.", "Social and Commercial Arithmetic"],
    ["A motorist bought 18.54 litres of diesel. Express the litres to one decimal place.", "Approximation"],
    // A fraction drawn as maths, with no word for it.
    [mcq(JSON.stringify({type: "doc", content: [{type: "paragraph", content: [{type: "text", text: "Work out "}, {type: "mathFraction", attrs: {num: "1", den: "2"}}]}]}), "1"), "Fractions"],
  ]),

  "Integrated Science, by the words of the question and its answer": () => expectTopics("Integrated Science", [
    [digestion, "The Human Body"],
    [mcq("Which of the following diseases is waterborne?", "Cholera"), "Health"],
    [mcq("Chicken manure is an example of … fertiliser.", "organic"), "The Environment"],
    [mcq("Which part of the flower attracts insects?", "Petals"), "Plants and Animals"],
    [mcq("The … in an electric circuit protects appliances.", "fuse"), "Materials and Energy"],
    // Fits two topics: a person looks.
    [mcq("Which animals spread diseases to livestock through their skin?", "ticks"), "Plants and Animals", false],
  ]),

  "Social Studies and Creative and Technology Studies": async () => {
    await expectTopics("Social Studies", [["...... causes rapid population growth in an area.", "World Challenges"], ["Which arm of government is the judiciary?", "Governance"],
      ["Zambia became a democratic state in 1991. What is democracy?", "Governance"],
      // The Democratic Republic of Congo is a country, not a way of governing.
      [mcq("The lake marked L is shared by …", "Zambia, Democratic Republic of Congo and Tanzania"), "The World"]]);
    await expectTopics("creative-technology-studies", [["Identify the stitch shown in Figure 5.", "Needlework"], ["How many quaver notes are in a crotchet?", "Notation"], ["What is a website address called?", "The Internet"],
      [mcq("What activity is the learner doing?", "Circuit training"), "Health and Fitness Management"], [mcq("The figure below is a … circuit.", "parallel"), "Energy"],
      [mcq("Bleeding from a cut on the finger can be stopped by putting on …", "adhesive plaster"), "Safety"], ["Which adhesive joins two pieces of timber?", "Materials"],
      [mcq("Which artefact is made with seeds and glue?", "Mosaic"), "Crafts"]]);
  },

  "English, by the instruction, the passage or the choices": () => expectTopics("English", [
    [mcq("We should … adults.", "doubt", ["dout", "duobt"], {sharedInstruction: "Choose the word that is correctly spelt."}), "Spelling"],
    ["Which sentence is correctly punctuated?", "Punctuation"],
    ["According to the text, early marriages are … in Zambia.", "Intensive Reading"],
    [mcq("Sara is good … mathematics.", "at", ["in", "on", "with"]), "Prepositions"],
    [mcq("Eight people lost … bags.", "their", ["they", "there", "them"]), "Pronouns"],
    [mcq("The Kalambo Falls is the … falls in Zambia.", "deepest", ["deeper", "deep", "very deep"]), "Adjectives"],
    // The same choices, but the marked one says how it is done.
    [mcq("Namwinga smiled … at the visitors.", "cheerfully", ["cheerful", "more cheerful", "most cheerful"]), "Adverbs"],
    [mcq("The baby crawled … under the table.", "slowly", ["slow", "slower", "slowest"]), "Adverbs"],
    [mcq("This is … tree in the village.", "the tallest", ["the taller", "the tall", "the most tall"]), "Adjectives"],
    [mcq("Rover is a … dog.", "friendly", ["friend", "more friendly", "most friendly"]), "Adjectives"],
    [mcq("I have never … Jessy to behave so badly.", "known", ["knew", "know", "knowing"]), "Tenses"],
  ]),

  "the same words in people's names are not a comparison": async () => {
    const got = await topicOf("English", mcq("Who praised the club?", "The head teacher", ["The teacher", "The thenga", "The theatre"]));
    assert.ok(!got || !got.sure);
    const farm = await topicOf("English", mcq("Who ploughs the field?", "farmer", ["farm", "farmers", "farms"]));
    assert.ok(!farm || !farm.sure);
  },

  "a paper whose subject is only 'Technology' has the Technology Studies topics": () => expectTopics("Technology", [
    [mcq("Which of the following cannot be performed with graphic package?", "Getting pictures of objects"), "Graphics"],
    [mcq("A learner visited the website. She used a unique address known as ... to identify the website.", "Uniform Resource Locator"), "The Internet"],
  ]),

  "Special Papers are filed by the kind of question": () => expectTopics("special-paper-2", [
    ["WHICH ONE COMES NEXT?", "Picture Series"],
    ["Three of the following are ALIKE in some way. Which one is DIFFERENT?", "Odd One Out"],
    ["What comes NEXT in the series? 47, 56, 65, ▭", "Number Series"],
    ["What comes NEXT in the series? MNOP, OPQR, QRST, ?", "Letter Series"],
    ["CHURCH is to PRAY as LABORATORY is to ...", "Word Relationships"],
    ["If 1233435 is SLEEPER, then PEER is ...", "Codes"],
    ["A lodge ALWAYS has ...", "What a Thing Always Has"],
    ["Which word would come LAST if they were arranged in ALPHABETICAL order?", "Alphabetical Order"],
    ["Which word must be put in the box to complete the pattern? BULLET – BULL IMPACT – PACT MARKET –", "Word Patterns"],
    ["If two oranges cost K24.00, what is the cost of one?", "Reasoning Problems", false],
  ]),

  "every grade cue names a real sub-topic of the syllabus": async () => {
    for (const [subject, cues] of Object.entries(CUES_BY_SUBJECT)) {
      for (const syllabus of ["old", "new"]) {
        const known = new Set(grades.unitsOf(await both, {subject, syllabus, level: {grade: 7}}).map((u) => u.code));
        for (const cue of cues) if (cue[syllabus]) assert.ok(known.has(cue[syllabus]), `${subject} ${syllabus}: ${cue[syllabus]}`);
      }
    }
    for (const subject of ["english", "creative-technology-studies"]) {
      for (const [syllabus, other] of [["old", SAME_IN_OLD], ["new", SAME_IN_NEW]]) {
        const units = grades.unitsOf(await both, {subject, syllabus, level: {grade: 7}});
        for (const [topic, cues] of Object.entries(CUES_BY_TOPIC[subject])) {
          const names = [topic, ...(other[topic] || []).map(core.labelKey)];
          const known = new Set(units.filter((u) => names.includes(core.labelKey(u.topic))).map((u) => u.code));
          for (const cue of cues) if (cue[syllabus]) assert.ok(known.has(cue[syllabus]), `${topic} ${syllabus}: ${cue[syllabus]}`);
        }
      }
    }
  },

  "a topic is given the grade that teaches what the question asks, in each syllabus": async () => {
    const from = async (subject, question, grade = "7") => {
      const {topic, sure} = await topicOf(subject, question, grade);
      const {old, new: now} = grades.gradeOf(grades.indexGrades(await both, {subject, grade}), {topic, sure, question});
      return `${topic}: ${old || "-"} ${now || "-"}`;
    };
    for (const [text, expected] of [
      ["2/9 + 4/9 =", "Fractions: G4 G4"], ["3/5 + 1/3 =", "Fractions: G5 G5"], ["4/9 × 3/8 =", "Fractions: G6 G5"], ["2/3 ÷ 4 =", "Fractions: G6 G6"],
      ["Express 0.15 as a percentage.", "Percentages: G7 G6"], ["Change 43 to a number in base 5.", "Number Bases: G7 -"],
      ["What is the Highest Common Factor of 12, 18 and 24?", "Factors and Multiples: G5 G4"],
      ["In the fraction 7/9, which number is the numerator?", "Fractions: - -"], // four grades teach it: nobody guesses
    ]) assert.equal(await from("Mathematics", mcq(text, "")), expected, text);
    assert.equal(await from("Integrated Science", digestion), "The Human Body: G7 G6");
    assert.equal(await from("Integrated Science", mcq("What is the outer layer of the skin called?", "epidermis")), "The Human Body: G4 -");
    assert.equal(await from("Social Studies", mcq("Which arm of government is the judiciary?", "courts")), "Governance: G7 G6");
    // The new syllabus calls these Drawing and Painting, and Sewing, from Grade 4.
    for (const [question, expected] of [
      [mcq("What does the shading in this picture show?", "depth"), "Drawing and Colouring: - G5"],
      [mcq("Colours opposite each other on the colour wheel are called …", "complementary"), "Drawing and Colouring: G7 G6"],
      [mcq("Which two primary colours make green?", "yellow and blue"), "Drawing and Colouring: G4 G4"],
      [mcq("Name the tool used to protect the finger when sewing.", "Thimble"), "Needlework: G5 G4"],
      [mcq("Turning fabric edges to stop them fraying is called …", "hemming"), "Needlework: - G5"],
      [mcq("Which stitch is a temporary stitch?", "tacking"), "Needlework: G3 G3"],
    ]) assert.equal(await from("creative-technology-studies", question), expected, question.text);
    assert.equal(await from("Home Economics", mcq("Which raising agent is used for baking scones?", "baking powder")), "Food Preparation: G5 G5");
    const compare = ["tall", "more tall", "most tall"];
    assert.equal(await from("English", mcq("She is the … girl in class.", "tallest", compare)), "Adjectives: G7 G6");
    assert.equal(await from("English", mcq("He walked … to the door.", "slowly", ["slow", "more slow"])), "Adverbs: - G5");
    // A Grade 6 paper never asks Grade 7 work, and a Form has one grade.
    assert.equal(await from("Integrated Science", digestion, "6"), "The Human Body: - G6");
    const form = grades.indexGrades(await both, {subject: "Physics", grade: "Form 2"});
    assert.deepEqual([...new Set(form.new.units.map((u) => u.grade))], ["F2"]);
    assert.equal(form.old.units.length, 0);
  },

  "a Form's topics, numbered like Grade 3's and 4's, are not taken for them": async () => {
    const units = grades.unitsOf(await both, {subject: "English", syllabus: "new", level: {grade: 7}});
    assert.ok(units.length > 20);
    assert.ok(!units.some((u) => /phrasal verbs|relative clauses|comparison/i.test(u.topic)));
  },

  "Grade 5 lines the table put under Grade 4 are Grade 5": async () => {
    const units = grades.unitsOf(await both, {subject: "Integrated Science", syllabus: "old", level: {grade: 7}});
    assert.deepEqual([...new Set(units.filter((u) => u.code === "5.2.3").map((u) => u.grade))], ["G5"]);
  },

  "a guess at the topic does not become a grade": async () => {
    const byGrade = grades.indexGrades(await both, {subject: "Expressive Arts", grade: "7"});
    const question = mcq("How many colours are on the wheel?", "12");
    const single = core.topicList(await both, {grade: "7", subject: "Expressive Arts"}).find(({label}) => grades.gradesOf(byGrade, label).old.length === 1);
    assert.equal(grades.gradeOf(byGrade, {topic: single.label, question, sure: false}).old, "");
    assert.equal(grades.gradeOf(byGrade, {topic: single.label, question, sure: true}).old, grades.gradesOf(byGrade, single.label).old[0]);
  },

  "the plan asks once about copies, leaves out what has a topic, and writes nothing": async () => {
    const db = fakeDb({
      a: row(digestion), b: row(digestion, {reviewStatus: "duplicate"}), s: row(puzzle, {reviewStatus: "approved", masterEligible: true}),
      has: row(digestion, {topic: "Health"}), aside: row(digestion, {reviewStatus: "private_saved"}), broken: row({}, {data: "{", subject: ""}),
      special: row(puzzle, {subject: "special-paper-2"}),
    });
    const before = JSON.stringify([...db.rows]);
    const plan = await ask(db, {action: "plan"});
    assert.equal(plan.rows, 4);
    const [first] = plan.questions.filter((q) => q.ids.includes("a"));
    assert.deepEqual([first.ids, first.topic, first.subtopic, first.sure, first.answer], [["a", "b"], "The Human Body", "The Digestive System", true, "mouth"]);
    assert.deepEqual(plan.questions.filter((q) => !q.ids.includes("a")).map((q) => q.sure), [false, false]);
    assert.deepEqual(first.topicGrade, {old: "G7", new: "G6"});
    assert.deepEqual(plan.lists[first.list].find((t) => t.label === "Health").grades, {old: ["G7", "G6", "G5", "G4", "G3"], new: ["G6", "G5", "G4"]});
    assert.equal(JSON.stringify([...db.rows]), before);
  },

  "filing writes what a person confirmed, never over a topic, and can be undone": async () => {
    const bank = {a: row(digestion), b: row(digestion, {topic: "Set by a teacher"}), c: row(puzzle)};
    const db = fakeDb(bank);
    const items = [{ids: ["a", "b"], topic: " The Human  Body ", subtopic: "The Digestive System", topicGrade: {old: "G7", new: "G6"}}, {ids: ["c"], topic: "Health"}];
    assert.deepEqual(await ask(db, {action: "file", run: RUN, items}), {filed: 2, failed: 0});
    assert.deepEqual(["a", "b", "c"].map((id) => [db.rows.get(id).topic, db.rows.get(id).reviewStatus]),
      [["The Human Body", "needs_admin"], ["Set by a teacher", "needs_admin"], ["Health", "needs_admin"]]);
    // The topic's grade is kept beside it. The question's own grade does not change.
    assert.deepEqual(["a", "b", "c"].map((id) => [db.rows.get(id).topicGrade, db.rows.get(id).grade]), [[{old: "G7", new: "G6"}, "7"], [undefined, "7"], [undefined, "7"]]);
    assert.deepEqual([db.control.topics.run, db.control.topics.count], [RUN, 2]);
    assert.deepEqual(await ask(db, {action: "undo", run: RUN}), {back: 2, done: true});
    for (const id of ["a", "c"]) {
      const {updatedAt: _at, ...now} = db.rows.get(id);
      assert.deepEqual(now, bank[id]);
    }
    for (const bad of [[], [{ids: ["a"], topic: " "}], [{ids: [], topic: "Health"}], [{ids: ["a/b"], topic: "Health"}], [{ids: ["a"], topic: "Health", topicGrade: {old: "G13"}}]]) {
      await assert.rejects(ask(db, {action: "file", run: RUN, items: bad}));
    }
  },

  "Claude may only answer from the list, and nothing is written": async () => {
    const db = fakeDb({a: row(puzzle), b: row(digestion), m: row(digestion, {subject: "Mathematics"})});
    let sent;
    const reply = {topics: [{id: "a", topic: "materials and energy"}, {id: "b", topic: "Cooking"}, {id: "zz", topic: "Health"}]};
    const got = await ask(db, {action: "ask", ids: ["a", "b"]}, async (p) => { sent = p; return `\`\`\`json\n${JSON.stringify(reply)}\n\`\`\``; });
    assert.deepEqual(got, {topics: {a: "Materials and Energy"}, grades: {a: {old: "", new: ""}}});
    assert.match(sent.messages[0].content, /- The Human Body \(.*The Digestive System/);
    assert.match(sent.messages[0].content, /Marked answer: mouth/);
    assert.equal(db.rows.get("a").topic, undefined);
    await assert.rejects(ask(db, {action: "ask", ids: ["a", "m"]}, async () => "{}"));
    await assert.rejects(ask(db, {action: "ask", ids: Array.from({length: 31}, (_, i) => `q${i}`)}, async () => "{}"));
  },
};

(async () => {
  for (const [name, fn] of Object.entries(tests)) {
    await fn();
    console.log(`  ✓ ${name}`);
  }
  console.log(`\n✓ ${Object.keys(tests).length} question bank topic tests passed.`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
