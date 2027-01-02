/**
 * questionBankTopics (body): gives the bank questions that have no topic one
 * from the syllabus ("Topics" on /admin/question-review). Admins only.
 *
 *   {action: 'plan'}                              a suggestion for each. No AI, writes nothing.
 *   {action: 'ask', subject, grade, ids}          Claude's suggestion for up to 30. Writes nothing.
 *   {action: 'file', run, items}                  items: [{ids, topic, subtopic, topicGrade}], what a person confirmed
 *   {action: 'undo', run}                         takes one press back
 *
 * Only `file` writes, and only to a question that still has no topic, so a topic
 * a teacher gave is never replaced. An AI topic counts only once a person files it.
 * `topicGrade` is the grade the TOPIC is taught in, {old: 'G5', new: 'G4'} (the two
 * syllabuses), '' where nobody has said. The question's own grade never changes.
 * Rules: topicMatchCore.js, topicCues.js, topicGradeCore.js, gradeCues.js, topicAskCore.js.
 */

const match = require("./topicMatchCore");
const grades = require("./topicGradeCore");
const {ASK_AT_ONCE, MOST_PER_CALL_USD, REPLY_TOKENS, buildAsk, readAnswers} = require("./topicAskCore");
const {WAITING, identityOf, marked} = require("../questionBankTidy/tidyCore");
const rowsOf = require("../questionBankTidy/bankRows");
const {notHidden} = require("../questionBankTidy/specialPapers");
const {BadRequest, idsOf, runOf, readAll, eachOf, settleGroup, remember} = rowsOf;

const LIMITS = Object.freeze({itemsPerCall: 200, topicChars: 80});

const hasTopic = (row) => Boolean(String(row.topic || "").trim());
const listKey = (row) => `${match.subjectKey(row.subject)}|${String(row.grade || "").trim()}`;

function parse(data) {
  try {
    const q = JSON.parse(data);
    return q && typeof q === "object" ? q : null;
  } catch {
    return null;
  }
}

/** Every topic list these rows need, each worked out once: {topics, index, byGrade}. */
function listsFor(rows, syllabus) {
  const lists = new Map();
  for (const row of rows) {
    if (lists.has(listKey(row))) continue;
    const topics = match.topicList(syllabus, row);
    lists.set(listKey(row), {topics, index: match.indexTopics(topics), byGrade: grades.indexGrades(syllabus, row)});
  }
  return lists;
}

async function plan({bank, documentId, syllabus}) {
  const [waiting, shared] = await Promise.all([
    readAll(bank.where("reviewStatus", "in", [...WAITING]), documentId),
    readAll(bank.where("masterEligible", "==", true), documentId),
  ]);
  const rows = notHidden([...new Map([...shared, ...waiting].map((r) => [r.id, r])).values()]).filter((r) => !hasTopic(r));
  const lists = listsFor(rows, syllabus);

  // Copies of one question are asked about once and filed together.
  const once = new Map();
  for (const row of rows) {
    const same = `${listKey(row)}|${identityOf(row) || row.id}`;
    if (once.has(same)) once.get(same).ids.push(row.id);
    else once.set(same, {ids: [row.id], row});
  }
  const questions = [...once.values()].map(({ids, row}) => {
    const question = parse(row.data);
    const read = match.readableQuestion(question);
    const idea = question && match.suggestTopic(lists.get(listKey(row)).index, {subject: row.subject, question});
    return {
      ids, list: listKey(row), subject: String(row.subject || ""), grade: String(row.grade || ""),
      text: (read.stem || "(no words)").slice(0, 200), answer: read.answer.slice(0, 80),
      topic: idea ? idea.topic : "", subtopic: idea ? idea.subtopic : "", sure: Boolean(idea && idea.sure),
      topicGrade: idea ? grades.gradeOf(lists.get(listKey(row)).byGrade, {topic: idea.topic, question, sure: idea.sure}) : {old: "", new: ""},
    };
  });
  return {
    rows: rows.length, questions, askAtOnce: ASK_AT_ONCE, mostPerCallUsd: MOST_PER_CALL_USD,
    lists: Object.fromEntries([...lists].map(([key, {topics, byGrade}]) =>
      [key, topics.map(({label, subtopics}) => ({label, subtopics, grades: grades.gradesOf(byGrade, label)}))])),
  };
}

async function ask({db, bank, data, syllabus, askClaude}) {
  const ids = idsOf(data.ids, ASK_AT_ONCE, 1);
  const snaps = await db.getAll(...ids.map((id) => bank.doc(id)), {fieldMask: ["data", "subject", "grade"]});
  const rows = snaps.filter((s) => s.exists).map((s) => ({...s.data(), id: s.id}));
  if (new Set(rows.map(listKey)).size > 1) throw new BadRequest("Ask about one subject and grade at a time.");
  const {topics, byGrade} = (rows.length && listsFor([rows[0]], syllabus).get(listKey(rows[0]))) || {topics: []};
  if (!topics.length) return {topics: {}, grades: {}};
  const {systemPrompt, messages} = buildAsk({
    subject: rows[0].subject, grade: rows[0].grade, topics,
    questions: rows.map((r) => ({id: r.id, ...match.readableQuestion(parse(r.data))})),
  });
  const reply = await askClaude({systemPrompt, messages, maxTokens: REPLY_TOKENS});
  const answers = readAnswers(reply, {ids, topics});
  return {
    topics: answers,
    grades: Object.fromEntries(rows.filter((r) => answers[r.id])
      .map((r) => [r.id, grades.gradeOf(byGrade, {topic: answers[r.id], question: parse(r.data), sure: true})])),
  };
}

const GRADE = /^(G([1-9]|1[0-2])|F[1-4])$/;
/** {old, new} as sent, each a grade or ''. Anything else is refused. */
function gradesSaid(value) {
  const said = {old: String((value && value.old) || ""), new: String((value && value.new) || "")};
  if ([said.old, said.new].some((g) => g && !GRADE.test(g))) throw new BadRequest("That is not a grade.");
  return said;
}

const label = (value) => String(value || "").replace(/\s+/g, " ").trim().slice(0, LIMITS.topicChars);

/**
 * @param {{db, uid: string, data: object, syllabus: () => Promise<object[]>, askClaude: Function, documentId,
 *   serverTimestamp, deleteField, increment}} deps everything outside is passed in, so a plain-node test drives it
 */
async function questionBankTopics({db, uid, data, syllabus, askClaude, documentId, serverTimestamp, deleteField, increment}) {
  const bank = db.collection("questionBank");
  const {action} = data || {};
  if (action === "plan") return plan({bank, documentId, syllabus: await syllabus()});
  if (action === "ask") return ask({db, bank, data, syllabus: await syllabus(), askClaude});

  const run = runOf(data && data.run);
  if (action === "undo") return rowsOf.undo({db, bank, field: "topics", run, serverTimestamp, deleteField});
  if (action !== "file") throw new BadRequest("Unknown action.");

  const items = (Array.isArray(data.items) ? data.items : []).map((item) => {
    const topic = label(item && item.topic);
    if (!topic) throw new BadRequest("Every question needs a topic.");
    return {ids: idsOf(item.ids, rowsOf.LIMITS.idsPerGroup, 1), topic, subtopic: label(item.subtopic), topicGrade: gradesSaid(item.topicGrade)};
  });
  if (!items.length || items.length > LIMITS.itemsPerCall || items.reduce((n, i) => n + i.ids.length, 0) > rowsOf.LIMITS.idsPerCall) {
    throw new BadRequest(`Send 1 to ${LIMITS.itemsPerCall} questions.`);
  }
  const stamp = {run, uid, serverTimestamp};
  const results = await eachOf(items, ({ids, topic, subtopic, topicGrade}) => settleGroup({
    db, bank, ids, counts: () => true,
    writesFor: (rows) => rows.filter((r) => !hasTopic(r)).map((r) => ({id: r.id, update: marked(r, {topic, subtopic, ...(topicGrade.old || topicGrade.new ? {topicGrade} : {})}, stamp)})),
  }));
  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length) console.warn("[question bank topics] not saved", failed.length, failed[0].reason && failed[0].reason.message);
  const filed = results.reduce((n, r) => n + (r.value || 0), 0);
  if (filed) await remember({db, field: "topics", run, uid, done: filed, serverTimestamp, increment});
  return {filed, failed: failed.length};
}

/** Both syllabuses, read once per instance. */
let loaded = null;
function bothSyllabuses() {
  const {getCurriculumDataTopics} = require("../teacherTools/syllabiCurriculumData");
  loaded ||= Promise.all(["2013", "2023"].map((framework) => getCurriculumDataTopics(null, {framework}))).then((x) => x.flat())
    .catch((err) => {
      loaded = null;
      throw err;
    });
  return loaded;
}

/** The callable's body. The builder (region, memory, key, cap) is in index.js. */
async function questionBankTopicsHandler(request, anthropicApiKey) {
  // Here, not at the top: CI runs the test without the functions packages.
  const {HttpsError} = require("firebase-functions/v2/https");
  const {FieldPath, FieldValue, getFirestore} = require("firebase-admin/firestore");
  const {assertVerifiedAuth} = require("../authGuard");
  const {assertCallableRateLimit} = require("../rateLimit");
  const {callAnthropic, getAnthropicApiKey, getUserRole, isAdminRole} = require("../aiService");
  await assertVerifiedAuth(request);
  await assertCallableRateLimit(request, {action: "questionBankTopics", userPerMin: 60});
  if (!isAdminRole(await getUserRole(request.auth.uid))) throw new HttpsError("permission-denied", "Admins only.");
  try {
    return await questionBankTopics({
      db: getFirestore(), uid: request.auth.uid, data: request.data, syllabus: bothSyllabuses,
      askClaude: (prompt) => callAnthropic(getAnthropicApiKey(anthropicApiKey), {
        ...prompt, temperature: 0.1, json: true, track: {uid: request.auth.uid, tool: "questionBankTopics"},
      }),
      documentId: FieldPath.documentId(), serverTimestamp: () => FieldValue.serverTimestamp(),
      deleteField: () => FieldValue.delete(), increment: (n) => FieldValue.increment(n),
    });
  } catch (err) {
    if (err instanceof BadRequest) throw new HttpsError("invalid-argument", err.message);
    if (err instanceof HttpsError) throw err; // the AI budget's own message, for one
    console.error("[question bank topics] failed", err);
    throw new HttpsError("internal", "The topics could not be worked out just now.");
  }
}

module.exports = {LIMITS, questionBankTopics, questionBankTopicsHandler};
