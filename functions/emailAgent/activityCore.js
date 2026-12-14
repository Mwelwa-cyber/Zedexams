"use strict";

/**
 * activityCore — what Posta says about what a person actually did.
 *
 * Posta's welcome and reminder emails used to be the same for everyone with
 * the same role. This module reads a person's own ZedExams activity (handed
 * in as plain rows by ./index.js) and picks ONE thing worth mentioning, with
 * one next step to suggest:
 *
 *   learners  note    — a note they started and did not finish
 *             topic   — the past-paper topic they miss most often
 *             streak  — their best run of days in a row
 *   teachers  plan-to-test — made lesson plans, no test yet
 *             test-to-plan — made tests, no lesson plan yet
 *             register     — makes documents, no class register yet
 *             library      — uses both studios and the register
 *
 * No useful activity → no hook, and the email is the general one as before.
 *
 * Only the person's own ZedExams activity is used, never anyone else's, and
 * nothing beyond what the product itself shows them. Every piece of text that
 * reaches an email is cleaned here (one line, short, no links, no addresses),
 * because a note title or a lesson-plan topic can be typed by a person.
 *
 * Pure: no firebase-admin, `now` passed in. Tested by activityCore.test.js.
 */

const {toMillis} = require("./emailAgentCore");

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// A topic is "the one to work on" only with enough questions behind it.
const WEAK_MIN_SEEN = 4;
const WEAK_MIN_RATE = 0.4;
// A best run worth mentioning.
const STREAK_MIN_DAYS = 3;
// Notes opened longer ago than this are not "what they were doing".
const NOTE_MAX_AGE_DAYS = 120;

// Rows ./index.js fetches per source (also the most a count can say).
const GENERATION_LIMIT = 50;
const NOTE_LIMIT = 60;
const TOPIC_LIMIT = 150;
const REGISTER_LIMIT = 5;

// What teachers make in the studios. Anything else in aiGenerations (a
// diagram, a revised question, a suggested answer) is a helper call, not a
// document, and is not counted.
const TOOL_LABELS = {
  lesson_plan: "lesson plan",
  lesson_plan_studio: "lesson plan",
  full_lesson: "full lesson",
  scheme_of_work: "scheme of work",
  weekly_forecast: "weekly forecast",
  record_of_work: "record of work",
  mark_schedule: "mark schedule",
  class_timetable: "class timetable",
  worksheet: "worksheet",
  flashcards: "set of flashcards",
  rubric: "rubric",
  notes: "set of teacher notes",
  homework: "homework sheet",
  lesson_activities: "set of exercises",
  assessment: "test paper",
  exam_paper: "exam paper",
  quiz: "quiz",
  sba_task: "SBA task",
  sba_plan: "SBA plan",
  sba_mark_sheet: "SBA mark sheet",
};
const PLAN_TOOLS = new Set(["lesson_plan", "lesson_plan_studio", "full_lesson", "scheme_of_work", "weekly_forecast"]);
const TEST_TOOLS = new Set(["assessment", "exam_paper", "quiz", "sba_task"]);
const DONE_STATUSES = new Set(["complete", "completed"]);

/**
 * One short line of text that is safe to put in an email, or "" when it is not.
 * Refuses anything that looks like a link or an address, since a title or a
 * topic can be typed by a person and an email must not carry what they typed
 * as a link.
 */
function cleanLabel(value, max = 60) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const s = String(value).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return "";
  if (/https?:|www\.|:\/\/|@|[<>{}[\]\\|`]/i.test(s)) return "";
  if (/\.(com|net|org|zm|io|co|app|link|xyz)\b/i.test(s)) return "";
  if (s.length > max * 2) return "";
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "")}…`;
}

/** "Grade 5" from 5, "5" or "Grade 5"; "Form 2" stays; "" when unclear. */
function gradeLabel(value) {
  if (value === null || value === undefined || value === "") return "";
  const s = String(value).trim();
  if (/^[0-9]{1,2}$/.test(s)) return `Grade ${Number(s)}`;
  if (/^(grade|form|ece|reception|pre-?school)\b[\w\s-]{0,10}$/i.test(s)) return cleanLabel(s, 20);
  return "";
}

/** Safe for a /notes/{id} link (our own ids are [A-Za-z0-9_-]). */
function cleanId(value) {
  const s = typeof value === "string" ? value.trim() : "";
  return /^[A-Za-z0-9_-]{1,128}$/.test(s) ? s : "";
}

function int(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function shortDate(ms) {
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms + 2 * 60 * 60 * 1000); // Lusaka
  return d.toLocaleDateString("en-GB", {day: "numeric", month: "short", timeZone: "UTC"});
}

// ── Learners ───────────────────────────────────────────────────────────────

/**
 * How far through a note: the reader's section counter when it has one
 * (step of maxStep), else the stored percent.
 */
function notePercent(row) {
  const step = int(row.step);
  const max = int(row.maxStep);
  if (max > 0 && step >= 0) return Math.max(0, Math.min(99, Math.round((step / max) * 100)));
  return Math.max(0, Math.min(99, int(row.percent)));
}

/**
 * @param {object} args
 * @param {object|null} args.stats learnerStats/{uid}
 * @param {object[]} args.notes noteProgress rows, each with `lesson` = the
 *   lessons/{noteId} document when it exists ({title, subject, isPublished})
 * @param {object[]} args.topics learnerTopicStats rows
 * @param {Date} [args.now]
 */
function summarizeLearner({stats = null, notes = [], topics = [], now = new Date()} = {}) {
  const nowMs = now.getTime();
  const s = stats && typeof stats === "object" ? stats : {};

  let unfinishedNote = null;
  let notesCompleted = 0;
  for (const row of Array.isArray(notes) ? notes : []) {
    if (!row || typeof row !== "object") continue;
    // Slide lessons share the collection; only reader notes link to /notes/{id}.
    if (row.resourceType && row.resourceType !== "note") continue;
    if (row.status === "completed") {
      notesCompleted += 1;
      continue;
    }
    if (row.status !== "in-progress") continue;
    const lesson = row.lesson && typeof row.lesson === "object" ? row.lesson : null;
    // The title comes from the published note itself, never from the
    // learner's own progress record.
    if (!lesson || lesson.isPublished !== true) continue;
    const title = cleanLabel(lesson.title, 70);
    const noteId = cleanId(row.noteId);
    if (!title || !noteId) continue;
    const at = toMillis(row.lastOpenedAt) ?? toMillis(row.updatedAt);
    if (at !== null && nowMs - at > NOTE_MAX_AGE_DAYS * MS_PER_DAY) continue;
    const candidate = {
      noteId,
      title,
      subject: cleanLabel(lesson.subject, 30),
      percent: notePercent(row),
      at,
    };
    if (!unfinishedNote || (candidate.at ?? 0) > (unfinishedNote.at ?? 0)) unfinishedNote = candidate;
  }

  let weakTopic = null;
  for (const t of Array.isArray(topics) ? topics : []) {
    if (!t || typeof t !== "object") continue;
    const seen = int(t.seen);
    const wrong = Math.min(int(t.wrong), seen);
    if (seen < WEAK_MIN_SEEN || wrong / seen < WEAK_MIN_RATE) continue;
    const topic = cleanLabel(t.topic, 50);
    if (!topic) continue;
    const rate = wrong / seen;
    if (!weakTopic || rate > weakTopic.rate || (rate === weakTopic.rate && seen > weakTopic.seen)) {
      weakTopic = {topic, subject: cleanLabel(t.subject, 30), seen, wrong, rate};
    }
  }

  return {
    unfinishedNote,
    notesCompleted,
    weakTopic,
    examsCompleted: Math.max(0, int(s.examsCompleted)),
    bestPercentage: Math.max(0, Math.min(100, int(s.bestPercentage))),
    longestStreak: Math.max(0, int(s.longestStreak)),
  };
}

/** The one thing a learner's email talks about, or null. */
function pickLearnerHook(summary) {
  if (!summary) return null;
  if (summary.unfinishedNote) {
    const n = summary.unfinishedNote;
    return {type: "note", noteId: n.noteId, title: n.title, subject: n.subject, percent: n.percent};
  }
  if (summary.weakTopic) {
    const t = summary.weakTopic;
    return {type: "topic", topic: t.topic, subject: t.subject};
  }
  if (summary.longestStreak >= STREAK_MIN_DAYS) return {type: "streak", days: summary.longestStreak};
  return null;
}

/** For the admin: the facts behind a learner's email, one per line. */
function learnerBasedOn(summary) {
  if (!summary) return [];
  const lines = [];
  const n = summary.unfinishedNote;
  if (n) {
    lines.push(`Unfinished note: ${n.title}${n.subject ? ` (${n.subject})` : ""}, ${n.percent}% read` +
      `${n.at ? `, last opened ${shortDate(n.at)}` : ""}`);
  }
  const t = summary.weakTopic;
  if (t) lines.push(`Most missed topic: ${t.topic}${t.subject ? ` (${t.subject})` : ""}, ${t.wrong} of ${t.seen} wrong`);
  if (summary.notesCompleted) lines.push(`Notes finished: ${summary.notesCompleted}`);
  if (summary.examsCompleted) {
    lines.push(`Quizzes and exams: ${summary.examsCompleted}${summary.bestPercentage ? `, best ${summary.bestPercentage}%` : ""}`);
  }
  if (summary.longestStreak) lines.push(`Best run: ${summary.longestStreak} days in a row`);
  return lines;
}

// ── Teachers ───────────────────────────────────────────────────────────────

function describeWork(row) {
  if (!row) return "";
  const grade = gradeLabel(row.grade);
  const subject = row.subject;
  const head = [grade, subject].filter(Boolean).join(" ");
  if (head && row.topic) return `${head}: ${row.topic}`;
  return head || row.topic || "";
}

/**
 * @param {object} args
 * @param {object[]} args.generations aiGenerations rows owned by the teacher, newest first
 * @param {object[]} args.registers the teacher's active classRegisters
 */
function summarizeTeacher({generations = [], registers = []} = {}) {
  const made = [];
  for (const g of Array.isArray(generations) ? generations : []) {
    if (!g || typeof g !== "object") continue;
    const tool = typeof g.tool === "string" ? g.tool : "";
    if (!TOOL_LABELS[tool]) continue;
    if (g.status !== undefined && g.status !== null && !DONE_STATUSES.has(g.status)) continue;
    const inputs = g.inputs && typeof g.inputs === "object" ? g.inputs : {};
    made.push({
      tool,
      label: TOOL_LABELS[tool],
      subject: cleanLabel(inputs.subject, 30),
      grade: inputs.grade ?? inputs.form ?? "",
      topic: cleanLabel(inputs.topic || inputs.subtopic, 50),
      at: toMillis(g.createdAt),
    });
  }
  made.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const tools = new Set(made.map((m) => m.tool));
  const regs = (Array.isArray(registers) ? registers : []).filter(Boolean);
  return {
    count: made.length,
    countIsFloor: (Array.isArray(generations) ? generations.length : 0) >= GENERATION_LIMIT,
    last: made[0] || null,
    lastPlan: made.find((m) => PLAN_TOOLS.has(m.tool)) || null,
    lastTest: made.find((m) => TEST_TOOLS.has(m.tool)) || null,
    hasPlan: [...tools].some((t) => PLAN_TOOLS.has(t)),
    hasTest: [...tools].some((t) => TEST_TOOLS.has(t)),
    registerCount: regs.length,
  };
}

/** The one thing a teacher's email talks about, or null. */
function pickTeacherHook(summary) {
  if (!summary || !summary.count || !summary.last) return null;
  const work = (row) => ({label: row.label, work: describeWork(row)});
  if (summary.hasPlan && !summary.hasTest) return {type: "plan-to-test", ...work(summary.lastPlan)};
  if (summary.hasTest && !summary.hasPlan) return {type: "test-to-plan", ...work(summary.lastTest)};
  const count = summary.countIsFloor ? null : summary.count;
  if (!summary.registerCount) return {type: "register", count, ...work(summary.last)};
  return {type: "library", count, ...work(summary.last)};
}

/** For the admin: the facts behind a teacher's email, one per line. */
function teacherBasedOn(summary) {
  if (!summary) return [];
  if (!summary.count) {
    return [`Nothing made in the studios yet${summary.registerCount ? "; has a class register" : ""}`];
  }
  const lines = [];
  const last = summary.last;
  const what = describeWork(last);
  lines.push(`Last made: ${last.label}${what ? `, ${what}` : ""}${last.at ? ` (${shortDate(last.at)})` : ""}`);
  lines.push(`Documents made: ${summary.count}${summary.countIsFloor ? "+" : ""}` +
    ` · lesson plans: ${summary.hasPlan ? "yes" : "none"} · tests: ${summary.hasTest ? "yes" : "none"}`);
  lines.push(summary.registerCount ? `Class registers: ${summary.registerCount}` : "No class register yet");
  return lines;
}

module.exports = {
  WEAK_MIN_SEEN,
  WEAK_MIN_RATE,
  STREAK_MIN_DAYS,
  NOTE_MAX_AGE_DAYS,
  GENERATION_LIMIT,
  NOTE_LIMIT,
  TOPIC_LIMIT,
  REGISTER_LIMIT,
  TOOL_LABELS,
  cleanLabel,
  gradeLabel,
  cleanId,
  notePercent,
  summarizeLearner,
  pickLearnerHook,
  learnerBasedOn,
  describeWork,
  summarizeTeacher,
  pickTeacherHook,
  teacherBasedOn,
};
