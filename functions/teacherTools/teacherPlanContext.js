/**
 * Teacher Plan Context — grounds the Lesson Plan Studio on the teacher's
 * OWN saved Schemes of Work and Weekly Forecasts.
 *
 * The studio sends its own system + user prompts (it owns the output
 * format), so unlike generateLessonPlan it never went through the CBC KB
 * resolver. That meant a teacher who had carefully built a Scheme of Work
 * for the term got lesson plans that ignored their pacing entirely.
 *
 * This resolver looks up the teacher's most recent completed Scheme of
 * Work (and Weekly Forecast, if one exists) for the lesson's
 * grade + subject + term, picks the week the lesson falls in, and renders
 * a <teacher_plans> block. It is injected as a cached system block via
 * callClaude's `cbcContextBlock` param.
 *
 * Index-free: reuses the existing (ownerUid, createdAt) index — same
 * pattern as resolvePriorCoverage in cbcKnowledge.js — and filters the
 * rest in memory, so no new composite index is needed.
 *
 * Fail-open: any error returns "" so a lookup problem never blocks a
 * generation.
 */

const {getFirestore} = require("firebase-admin/firestore");

const MAX_DOCS = 300;
const MAX_BLOCK_CHARS = 6000;
const MAX_SEQUENCE_WEEKS = 15;

/**
 * A class as {kind, number}: "Grade 5" / "G5" / "5", "Form 1" / "F1". Form 1
 * is not Grade 1, so the kind counts; a bare number leaves it open. A class
 * with no number of that sort ("Reception", "ECE_R") is kind "other".
 */
function classLevel(v) {
  const s = String(v == null ? "" : v).trim().toLowerCase();
  if (!s) return null;
  const m = s.match(/^(?:(g|grades?|f|forms?)[\s_-]*)?(\d{1,2})(?!\d)/);
  if (!m) return {kind: "other", number: ""};
  return {kind: m[1] ? m[1][0] : "", number: String(Number(m[2]))};
}

function sameLevel(a, b) {
  if (!a || !b) return true;
  if (a.kind === "other" || b.kind === "other") return a.kind === b.kind;
  return a.number === b.number && (!a.kind || !b.kind || a.kind === b.kind);
}

function termDigit(v) {
  const m = String(v == null ? "" : v).match(/\d/);
  return m ? m[0] : "";
}

// Names the same subject goes by. Anything else must match exactly: Mathematics
// is not Mathematics II, and English is not Literature in English.
const SUBJECT_ALIASES = {
  english_language: "english",
  maths: "mathematics",
  math: "mathematics",
  science: "integrated_science",
  zambian_languages: "zambian_language",
  ict: "technology_studies",
  // The Grades 4-6 syllabus title, and the lower-primary and early-years sheets.
  home_economics_hospitality: "home_economics",
  mathematics_science: "numeracy",
  pre_mathematics_science: "numeracy",
  creative_tech: "creative_technology_studies",
  creative_technology: "creative_technology_studies",
};

/**
 * One key for a subject however it was written: the slug ("fashion_fabrics"),
 * the label ("Fashion & Fabrics") or the syllabus title ("… Syllabus
 * (Forms 1-4)").
 */
function normSubject(v) {
  const slug = String(v == null ? "" : v)
      .toLowerCase()
      .replace(/\([^)]*\)/g, " ")
      .replace(/\bsyllabus\b/g, " ")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/_and(?=_)/g, "")
      .replace(/^_+|_+$/g, "");
  return SUBJECT_ALIASES[slug] || slug;
}

/** Same subject? A paper number ("Religious Education 2044") need not be given. */
function sameSubject(a, b) {
  if (a === b) return true;
  const paper = /_\d{4}$/;
  return paper.test(a) !== paper.test(b) &&
    a.replace(paper, "") === b.replace(paper, "");
}

function norm(v) {
  return String(v == null ? "" : v).toLowerCase().replace(/\s+/g, " ").trim();
}

/** Week number for either scheme shape (v1 weekNumber, v2 week). */
function weekNum(w) {
  const n = Number(w && (w.weekNumber != null ? w.weekNumber : w.week));
  return Number.isFinite(n) ? n : null;
}

/** v2 official 9-column scheme week? (mirrors the client-side predicate) */
function isOfficialWeek(w) {
  return Boolean(w) && (w.subtopic !== undefined ||
    w.specificCompetences !== undefined || w.tlAids !== undefined);
}

/**
 * Does a saved generation doc cover the same grade + subject + term as the
 * lesson being generated? Prefers the canonical `library` coords (academic
 * form, e.g. "Grade 5" / "Mathematics" / "Term 1") and falls back to the
 * raw `inputs` shorthand (e.g. "G5" / "mathematics" / 1) for rows whose
 * library map was never backfilled.
 */
function docMatches(d, want) {
  const lib = (d && d.library) || {};
  const inp = (d && d.inputs) || {};

  if (want.grade) {
    if (!sameLevel(classLevel(lib.gradeForm || inp.grade), want.grade)) return false;
  }
  if (want.term) {
    const docTerm = termDigit(lib.term || inp.term);
    if (docTerm && docTerm !== want.term) return false;
  }
  if (want.subject) {
    const candidates = [lib.subject, inp.subject]
        .filter(Boolean)
        .map(normSubject)
        .filter(Boolean);
    if (candidates.length) {
      if (!candidates.some((c) => sameSubject(c, want.subject))) return false;
    }
  }
  return true;
}

/**
 * A one-week forecast (header + days[], see renderForecastDays) for a week
 * other than the lesson's. It would mislead the model, so it is passed over.
 */
function isOtherWeeksForecast(d, want) {
  const out = d.output || {};
  if (!want.week || !Array.isArray(out.days) || !out.days.length) return false;
  const n = Number(out.header && out.header.weekNumber);
  return n > 0 && n !== want.week;
}

/**
 * Pick the scheme/forecast week the lesson falls in. Priority:
 *   1. exact weekNumber match (the teacher's pacing for that week)
 *   2. best topic / sub-topic overlap
 *   3. null — caller still renders the term sequence so Claude knows
 *      where the lesson sits.
 */
function pickWeek(weeks, want) {
  if (!Array.isArray(weeks) || weeks.length === 0) return null;

  if (want.week) {
    const byNum = weeks.find((w) => weekNum(w) === want.week);
    if (byNum) return byNum;
  }

  const tp = norm(want.topic);
  const st = norm(want.subtopic);
  if (tp || st) {
    let best = null;
    let bestScore = 0;
    for (const w of weeks) {
      if (!w || typeof w !== "object") continue;
      const wTopic = norm(w.topic);
      const subs = Array.isArray(w.subtopics) ? w.subtopics :
        (w.subtopic ? [w.subtopic] : []);
      const hay = norm([w.topic, ...subs].join(" "));
      let score = 0;
      if (tp && wTopic && (hay.includes(tp) || tp.includes(wTopic))) score += 2;
      if (st && hay.includes(st)) score += 1;
      if (score > bestScore) {
        bestScore = score;
        best = w;
      }
    }
    if (best) return best;
  }
  return null;
}

function bullets(arr, max) {
  const list = (Array.isArray(arr) ? arr : [])
      .filter((s) => typeof s === "string" && s.trim())
      .slice(0, max || 12)
      .map((s) => `- ${s.trim()}`);
  return list.join("\n");
}

function renderWeek(label, w) {
  const lines = [`${label} — Week ${weekNum(w) || "?"}`];
  if (w.topic) lines.push(`Topic: ${w.topic}`);
  if (isOfficialWeek(w)) {
    // v2 official 9-column shape.
    if (typeof w.subtopic === "string" && w.subtopic.trim()) {
      lines.push(`Sub-topic: ${w.subtopic.trim()}`);
    }
    const sc = bullets(w.specificCompetences, 10);
    if (sc) lines.push("Specific competences:", sc);
    const acts = bullets(w.learningActivities, 10);
    if (acts) lines.push("Learning activities:", acts);
    if (typeof w.expectedStandard === "string" && w.expectedStandard.trim()) {
      lines.push(`Expected standard: ${w.expectedStandard.trim()}`);
    }
    const meth = bullets(w.methods, 8);
    if (meth) lines.push("Methods:", meth);
    const aids = bullets(w.tlAids, 10);
    if (aids) lines.push("T/L aids:", aids);
  } else {
    // v1 shape.
    const sub = bullets(w.subtopics, 12);
    if (sub) lines.push("Sub-topics:", sub);
    const so = bullets(w.specificOutcomes, 10);
    if (so) lines.push("Specific outcomes:", so);
    const kc = bullets(w.keyCompetencies, 8);
    if (kc) lines.push("Key competencies:", kc);
    const vals = bullets(w.values, 8);
    if (vals) lines.push("Values:", vals);
    const acts = bullets(w.teachingLearningActivities, 10);
    if (acts) lines.push("Teaching/learning activities:", acts);
    const mats = bullets(w.materials, 10);
    if (mats) lines.push("Materials:", mats);
    if (typeof w.assessment === "string" && w.assessment.trim()) {
      lines.push(`Assessment: ${w.assessment.trim()}`);
    }
  }
  if (typeof w.references === "string" && w.references.trim()) {
    lines.push(`References: ${w.references.trim()}`);
  }
  return lines.join("\n");
}

function renderSequence(weeks) {
  const rows = (Array.isArray(weeks) ? weeks : [])
      .filter((w) => w && (w.topic || weekNum(w)))
      .slice(0, MAX_SEQUENCE_WEEKS)
      .map((w) => {
        const t = String(w.topic || "").trim().slice(0, 80);
        return `  Week ${weekNum(w) || "?"}: ${t || "(no topic)"}`;
      });
  return rows.join("\n");
}

/**
 * Render a client-saved Weekly Forecast (forecast-table-1.0: header +
 * days[], no weeks[]) — the week's plan day by day.
 */
function renderForecastDays(out) {
  const h = (out && out.header) || {};
  const days = Array.isArray(out && out.days) ? out.days : [];
  const lines = [`Forecast week ${h.weekNumber || "?"} — day by day:`];
  for (const d of days.slice(0, 5)) {
    if (!d || typeof d !== "object") continue;
    const head = [`Day ${d.day || "?"}:`, d.topic, d.subtopic]
        .filter((s) => typeof s === "string" ? s.trim() : s)
        .join(" — ");
    lines.push(head);
    if (typeof d.specificCompetence === "string" && d.specificCompetence.trim()) {
      lines.push(`  Competence: ${d.specificCompetence.trim()}`);
    }
    const acts = (Array.isArray(d.learningActivities) ?
      d.learningActivities : []).filter((s) => typeof s === "string" && s.trim());
    if (acts.length) lines.push(`  Activities: ${acts.join("; ")}`);
    if (typeof d.expectedStandard === "string" && d.expectedStandard.trim()) {
      lines.push(`  Expected standard: ${d.expectedStandard.trim()}`);
    }
  }
  return lines.join("\n");
}

/** The forecast's own content for this lesson, or "" when it has none. */
function renderForecast(forecast, want) {
  if (!forecast) return "";
  const out = forecast.output || {};
  const week = pickWeek(out.weeks, want);
  if (week) return renderWeek("Forecast week", week);
  if (Array.isArray(out.days) && out.days.length) return renderForecastDays(out);
  return typeof forecast.outputText === "string" ?
    forecast.outputText.trim().slice(0, 1500) : "";
}

function renderBlock({scheme, schemeWeek, forecastBody}) {
  const lines = [
    "<teacher_plans>",
    "This teacher has their OWN saved planning documents for this class,",
    "subject and term. They are the teacher's source of truth. Align this",
    "lesson plan to them: follow the same topic sequence, pacing, materials",
    "and assessment focus. Do NOT contradict the teacher's plan or run",
    "ahead of where their scheme places this week.",
  ];

  if (scheme) {
    const h = scheme.header || {};
    const o = scheme.overview || {};
    const classLabel = h.class || (h.grade ? `Grade ${h.grade}` : "");
    lines.push(
        "",
        `SCHEME OF WORK — ${classLabel} ${h.subject || ""} ` +
        `Term ${h.term || ""} (${h.numberOfWeeks ||
          (scheme.weeks || []).length} weeks)`.replace(/\s+/g, " ").trim(),
    );
    if (o.termTheme) lines.push(`Term theme: ${o.termTheme}`);
    const oc = bullets(o.overallCompetencies, 6);
    if (oc) lines.push("Term competencies:", oc);
    const ov = bullets(o.overallValues, 6);
    if (ov) lines.push("Term values:", ov);

    if (schemeWeek) {
      lines.push("", "THIS LESSON FALLS IN THIS WEEK OF THE SCHEME:");
      lines.push(renderWeek("Scheme week", schemeWeek));
    }
    const seq = renderSequence(scheme.weeks);
    if (seq) {
      lines.push(
          "",
          "Term sequence (for context — keep this lesson within its week, " +
          "do not pre-empt later weeks):",
          seq,
      );
    }
  }

  if (forecastBody) {
    lines.push(
        "",
        "WEEKLY FORECAST (teacher's plan for the week ahead):",
        forecastBody,
    );
  }

  lines.push("</teacher_plans>");
  return lines.join("\n").slice(0, MAX_BLOCK_CHARS);
}

/**
 * Resolve a <teacher_plans> context block from the teacher's own saved
 * Scheme of Work / Weekly Forecast. Returns "" when nothing relevant is
 * found (no behaviour change) or on any error (fail-open).
 *
 * @param {object} args
 *   ownerUid (required) — the teacher generating the lesson
 *   grade, subject, term, week, topic, subtopic — the lesson coords
 */
async function resolveTeacherPlanContext({
  ownerUid, grade, subject, term, week, topic, subtopic,
} = {}) {
  if (!ownerUid) return "";

  const want = {
    grade: classLevel(grade),
    subject: normSubject(subject),
    term: termDigit(term),
    week: Number(week) > 0 ? Number(week) : null,
    topic: topic || "",
    subtopic: subtopic || "",
  };

  try {
    const db = getFirestore();
    const snap = await db.collection("aiGenerations")
        .where("ownerUid", "==", ownerUid)
        .orderBy("createdAt", "desc")
        .limit(MAX_DOCS)
        .get();

    let scheme = null;
    let forecast = null;
    for (const doc of snap.docs) {
      if (scheme && forecast) break;
      const d = doc.data() || {};
      if (d.status !== "complete") continue;
      const tool = d.tool;
      if (tool !== "scheme_of_work" && tool !== "weekly_forecast") continue;
      if (!d.output && !d.outputText) continue;
      if (!docMatches(d, want)) continue;
      // snap is newest-first → keep the first (most recent) of each kind.
      if (tool === "scheme_of_work" && !scheme) scheme = d;
      // A teacher has one forecast per week, so the newest is often next
      // week's: keep looking for the lesson's own.
      if (tool === "weekly_forecast" && !forecast &&
          !isOtherWeeksForecast(d, want)) forecast = d;
    }

    const schemeOut = (scheme && scheme.output) || null;
    const forecastBody = renderForecast(forecast, want);
    if (!schemeOut && !forecastBody) return "";

    return renderBlock({
      scheme: schemeOut,
      schemeWeek: schemeOut ? pickWeek(schemeOut.weeks, want) : null,
      forecastBody,
    });
  } catch (err) {
    console.error("resolveTeacherPlanContext failed", err);
    return "";
  }
}

module.exports = {resolveTeacherPlanContext};
