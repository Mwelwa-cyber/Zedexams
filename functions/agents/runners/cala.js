/**
 * Cala — CBC Alignment Officer runner.
 *
 * Verifies an Aria-produced draft against the verified Zambian CBC KB.
 * Returns a structured alignment report:
 *   { aligned, citations, gaps, drift, kbVersion, kbWarning }
 *
 * Cala does not call Anthropic. It reads the same KB the teacher-tool
 * runners use, then checks whether the draft text mentions each KB
 * outcome statement (paraphrase-tolerant substring match). Cheap,
 * deterministic, and — unlike the previous regex-only matcher —
 * actually capable of producing non-empty citations.
 */

const {
  resolveCbcContext,
} = require("../../teacherTools/cbcKnowledge");
const {repairExtractedText} = require("../../teacherTools/extractedTextRepair");

// Dotted ZEC-style codes like M.6.2.1 or ENG.5.1.3. Used only for drift
// detection (a draft that mentions a code never present in the KB
// outcomes is probably hallucinating a curriculum reference).
const DOTTED_CODE_RE = /\b[A-Z]{1,4}\.\d+\.\d+(?:\.\d+)?\b/g;

function collectDraftText(draft) {
  if (!draft) return "";
  if (typeof draft === "string") return draft;
  const out = [];
  const stack = [draft];
  while (stack.length) {
    const node = stack.pop();
    if (node == null) continue;
    if (typeof node === "string") {
      out.push(node);
    } else if (Array.isArray(node)) {
      for (const v of node) stack.push(v);
    } else if (typeof node === "object") {
      for (const v of Object.values(node)) stack.push(v);
    }
  }
  return out.join("\n");
}

function extractDottedCodes(text) {
  const matches = (text || "").match(DOTTED_CODE_RE) || [];
  return [...new Set(matches)];
}

// Normalise free text for substring matching: lowercase, collapse
// whitespace, strip punctuation. Lets "Count forwards and backwards
// from 1 to 20" match a draft that says "Pupils count forwards and
// backwards from 1 to 20." or "Counts, forwards and backwards, 1-20."
function normalise(text) {
  return String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
}

// Light inflectional stemmer for the token-overlap fallback. Folds
// plurals and the common verb endings (foods→food, classifies/classified
// →classify, eating→eat, prevented→prevent, diseases→diseas) and unifies
// British/American -ise/-ize spelling, so a KB outcome still matches a
// draft that uses a different grammatical form of the same word — the
// single biggest source of false "outcome not covered" gaps.
//
// Deliberately crude. It is applied to BOTH the outcome text and the
// draft text the same way, so internal consistency matters far more than
// linguistic correctness: as long as "foods" and "food" both fold to the
// same stem, an over-aggressive rule (e.g. "size"→"sise") is harmless
// because it hits both sides identically.
function stem(token) {
  let t = String(token || "");
  if (t.length <= 3) return t;
  // Unify -ize/-ise spelling (organize↔organise, recognized↔recognised).
  t = t.replace(/iz/g, "is");
  if (t.endsWith("ies") && t.length > 4) {
    t = `${t.slice(0, -3)}y`; // studies→study, bodies→body
  } else if (t.endsWith("ing") && t.length > 5) {
    t = t.slice(0, -3); // counting→count, eating→eat
  } else if (t.endsWith("ed") && t.length > 4) {
    t = t.slice(0, -2); // prevented→prevent, classified→classifi
  } else if (t.endsWith("es") && t.length > 4) {
    t = t.slice(0, -2); // diseases→diseas, boxes→box
  } else if (t.endsWith("s") && !t.endsWith("ss") && t.length > 3) {
    t = t.slice(0, -1); // foods→food, numbers→number
  }
  // Fold a trailing -i→-y and a silent trailing -e so classify/classified/
  // classifies and disease/diseases converge to one stem.
  t = t.replace(/i$/, "y");
  if (t.length > 3 && t.endsWith("e")) t = t.slice(0, -1);
  return t;
}

// Pull the outcome list out of whatever shape kbMatch happens to be.
// Topic entries (seed + editable KB) use `specificOutcomes`; stored
// sub-topic curriculum modules use `outcomes`. Either way we want an
// array of non-empty strings.
function extractKbOutcomes(kbMatch) {
  if (!kbMatch || typeof kbMatch !== "object") return [];
  const raw = Array.isArray(kbMatch.outcomes) ? kbMatch.outcomes :
    Array.isArray(kbMatch.specificOutcomes) ? kbMatch.specificOutcomes :
      [];
  // Outcomes parsed from a syllabus PDF can carry glyph substitutions
  // ("diÛerent", "workÈ") and the same outcome twice; repair the text and
  // keep the first copy of each, so a report never lists one outcome twice
  // or prints the garbled form.
  const seen = new Set();
  const out = [];
  for (const o of raw) {
    const text = repairExtractedText(
        typeof o === "string" ? o : (o && o.text) || "",
    );
    if (typeof text !== "string" || !text.trim()) continue;
    const key = normalise(text);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text.trim());
  }
  return out;
}

// A topic saved with its syllabus number ("3.2.COOKERY", "4.1 Fractions")
// never matched the KB, which stores the name alone. Strip the leading
// number so the lookup sees "COOKERY" / "Fractions".
function cleanTopicLabel(topic) {
  if (typeof topic !== "string") return topic;
  const stripped = topic.replace(/^\s*\d+(?:\s*\.\s*\d+)*\s*\.?\s*[-–:]?\s*/, "");
  return stripped.trim() ? stripped.trim() : topic.trim();
}

// Stable, cite-able id for a KB outcome: `<kbEntryId>:o<n>` (1-indexed).
// kbEntryId falls back to a synthesised slug when the KB entry has no
// `id`, which can happen for ad-hoc fallback matches.
function buildOutcomeId(kbMatch, index) {
  const base = (kbMatch && (kbMatch.id || kbMatch.moduleId || kbMatch.topicId)) ||
    [kbMatch && kbMatch.grade, kbMatch && kbMatch.subject, kbMatch && kbMatch.topic]
        .filter(Boolean)
        .join("-")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") ||
    "kb";
  return `${base}:o${index + 1}`;
}

// "Soft" substring match: the normalised outcome text appears in the
// normalised draft text. We also accept a token-overlap fallback for
// outcomes that get heavily reworded — at least 60% of the outcome's
// content words (compared by stem) must appear somewhere in the draft.
//
// `draftTokens` MUST be a Set of already-stemmed draft tokens (see
// runCala); the outcome's content tokens are stemmed here so both sides
// are compared on the same footing.
const COVERAGE_THRESHOLD = 0.6;

function draftCoversOutcome(normDraft, draftTokens, outcomeText) {
  const normOutcome = normalise(outcomeText);
  if (!normOutcome) return false;
  if (normDraft.includes(normOutcome)) return true;

  const STOP = new Set([
    "the", "a", "an", "and", "or", "of", "to", "in", "on", "for",
    "with", "is", "are", "be", "as", "at", "by", "from", "into", "that",
    "this", "these", "those", "their", "its", "it", "they", "them",
    "we", "our", "your", "his", "her",
  ]);
  const outcomeTokens = normOutcome
      .split(" ")
      .filter((t) => t.length > 2 && !STOP.has(t))
      .map(stem);
  if (outcomeTokens.length < 3) return false;
  const overlap = outcomeTokens.filter((t) => draftTokens.has(t)).length;
  return overlap / outcomeTokens.length >= COVERAGE_THRESHOLD;
}

/**
 * @param {object} args
 * @param {object} args.job - The agentJobs document data with
 *   output.aria.draft populated.
 * @param {Function} [args.resolveContext] - KB lookup, injectable so the
 *   unit test can run without Firestore. Defaults to resolveCbcContext.
 * @returns {Promise<object>}
 *   { aligned, citations, gaps, drift, kbVersion, kbWarning }
 */
async function runCala({job, resolveContext = resolveCbcContext}) {
  const input = job.input || {};
  const ariaOutput = job.output && job.output.aria;
  const draft = ariaOutput && ariaOutput.draft;
  if (!draft) {
    // Distinguish "Aria never ran" (no aria output at all) from "Aria ran
    // but handed off an empty draft". The two need very different fixes, and
    // the old single "Aria must run first" message wrongly blamed ordering
    // even when Aria had run and simply produced no content.
    throw new Error(
        ariaOutput ?
          "Cala received an empty draft from Aria — nothing to align." :
          "Cala needs job.output.aria.draft — Aria must run first.",
    );
  }

  const {kbMatch, kbWarning, kbVersion} = await resolveContext({
    grade: input.grade,
    subject: input.subject,
    topic: cleanTopicLabel(input.topic),
    subtopic: cleanTopicLabel(input.subtopic),
    term: input.term,
  });

  const draftText = collectDraftText(draft);
  const normDraft = normalise(draftText);
  const draftTokens = new Set(
      normDraft.split(" ").filter(Boolean).map(stem),
  );

  const gaps = [];
  let citations = [];
  let drift = [];

  if (!kbMatch) {
    gaps.push({
      note: "Topic not found in verified CBC KB.",
      topic: input.topic || null,
    });
  } else {
    const outcomes = extractKbOutcomes(kbMatch);
    if (outcomes.length === 0) {
      gaps.push({
        note: "KB entry has no outcomes defined.",
        kbEntryId: kbMatch.id || null,
      });
    } else {
      for (let i = 0; i < outcomes.length; i++) {
        const text = outcomes[i];
        const outcome = buildOutcomeId(kbMatch, i);
        if (draftCoversOutcome(normDraft, draftTokens, text)) {
          citations.push({outcome, text});
        } else {
          gaps.push({outcome, text, note: "Outcome not covered in draft."});
        }
      }
    }

    // Drift: dotted codes mentioned in the draft that don't correspond
    // to anything in the KB entry. These usually mean the draft cited a
    // curriculum code that doesn't exist for this topic.
    const draftCodes = extractDottedCodes(draftText);
    if (draftCodes.length) {
      const kbCodes = new Set(
          extractDottedCodes(JSON.stringify(kbMatch || {})),
      );
      drift = draftCodes
          .filter((code) => !kbCodes.has(code))
          .map((code) => ({outcome: code, note: "Code not present in KB entry."}));
    }
  }

  return {
    aligned: gaps.length === 0,
    citations,
    gaps,
    drift,
    kbVersion,
    kbWarning: kbWarning || null,
  };
}

module.exports = {
  runCala,
  // Exported for the matcher unit test.
  _internals: {
    collectDraftText,
    extractKbOutcomes,
    draftCoversOutcome,
    buildOutcomeId,
    cleanTopicLabel,
    normalise,
    stem,
  },
};
