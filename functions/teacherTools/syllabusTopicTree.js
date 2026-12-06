/**
 * Syllabus topic hierarchy — server mirror of src/utils/syllabusTopicTree.js.
 *
 * functions/ is a separate CommonJS package and cannot import the browser ESM
 * module, so this is a straight port. The two MUST stay in lock-step: the
 * picker offers the teacher a topic list, and resolveCbcContext grounds the
 * generator on the same hierarchy — if they diverge, a teacher picks a topic
 * the AI's curriculum module doesn't have. Guarded by
 * scripts/test-syllabus-topic-tree.mjs, which runs both implementations over
 * the same fixtures and asserts identical output.
 *
 * See the ESM copy for the full rationale; the short version is that the CDC
 * workbooks lose their merged TOPIC cell at PDF page breaks, so sub-topic codes
 * ("7.4.3 Fruits and seeds") and scraps of outcome prose land in the topic
 * column and surface as sibling topics. The dotted numbering already encodes
 * the real hierarchy, so that is what we key off — never text heuristics over
 * curriculum content, and never by discarding a heading: a demoted topic
 * becomes a sub-topic of its parent.
 */

const TOPIC_CODE_RE = /^\s*(\d+(?:\.\d+)*)\s*[.)]?\s+(\S.*)$/;
const BARE_CODE_RE = /^\s*(\d+(?:\.\d+)*)\s*[.)]?\s*$/;
const SPACED_CODE_RE = /^\d+(?:\s*\.\s*\d+)+/;

/** Close the gaps inside a leading dotted code, leaving the title untouched. */
function repairCodeSpacing(raw) {
  return raw.replace(SPACED_CODE_RE, (code) => code.replace(/\s+/g, ""));
}

/** [7,4,0] → [7,4]; [7,4,3] → [7,4,3]; [0] → [0] (never empties the key). */
function stripTrailingZeros(segments) {
  const out = segments.slice();
  while (out.length > 1 && out[out.length - 1] === 0) out.pop();
  return out;
}

/**
 * Parse a topic label into its numbering + title.
 * @param {string} label
 * @returns {{code:string, segments:number[], key:string, parentKey:string,
 *            title:string}|null} null when the label carries no leading code.
 */
function parseTopicCode(label) {
  const raw = repairCodeSpacing(String(label == null ? "" : label).trim());
  if (!raw) return null;
  const m = TOPIC_CODE_RE.exec(raw) || BARE_CODE_RE.exec(raw);
  if (!m) return null;
  const code = m[1];
  const title = (m[2] || "").trim();
  const segments = code.split(".").map((n) => Number(n));
  if (segments.some((n) => !Number.isInteger(n))) return null;
  const keySegments = stripTrailingZeros(segments);
  return {
    code,
    segments,
    title,
    key: keySegments.join("."),
    parentKey: keySegments.slice(0, -1).join("."),
  };
}

/**
 * True when an un-numbered TOPIC cell is a scrap of the previous row rather
 * than a heading. Deliberately narrow — a real heading never opens in lower
 * case, and never carries a fully-qualified outcome reference inside it.
 */
function looksLikeTopicFragment(label) {
  const raw = String(label == null ? "" : label).trim();
  if (!raw) return true;
  if (parseTopicCode(raw)) return false;
  if (/^[a-z]/.test(raw)) return true;
  // The code must be preceded by prose, not merely present:
  // "3-4.1.1. SELECTED PRESCRIBED TEXT" is a real Form 3-4 heading whose code
  // simply does not parse, and dropping it would lose the topic.
  const codeAt = raw.search(/\d+\.\d+\.\d+/);
  if (codeAt > 0 && /[A-Za-z]/.test(raw.slice(0, codeAt))) return true;
  return false;
}

// ── Hygiene: rows that are not curriculum topics at all ────────────────────
// Some source sheets leak things into the TOPIC / SUB-TOPIC columns that are not
// headings: a second "competences" table (bullet text under names like "Major
// Theme"), column titles ("TOPICS", "FORM 1"), empty cells, and a run of coded
// items joined into one cell. They are removed BEFORE the tree is restored so
// the picker never offers them. Content is never rewritten: a row is dropped
// whole, or a concatenated cell is split at its own codes.
const JUNK_TOPIC_NAME_RE = /^(?:topics?|major\s+themes?|sub-?topics?|form\s*\d+|grade\s*\d+|competenc(?:e|ie)s?)$|\(\s*competenc(?:e|ie)s\s*\)/i
const BULLET_RE = /^\s*[•●▪◦‣∙]\s*/
const COLUMN_TITLE_SUB_RE = /^(?:form|grade)\s*\d+$|^topics?$/i
// A dotted code that starts a new item inside one cell: "… 12.1.2 Irrigation".
const INLINE_CODE_SPLIT_RE = /\s+(?=\d+(?:\.\d+)+\s+\S)/

function isBulletText(s) {
  return BULLET_RE.test(s) || /\n\s*[•●▪◦‣∙]/.test(s);
}

/**
 * Remove non-topic rows from ONE grade+subject"s topic → sub-topics map.
 * @returns {{topics: Map<string, string[]>, dropped: Array<{topic:string, reason:string}>}}
 */
function cleanTopicEntries(inner) {
  const source = inner instanceof Map ? inner : new Map(Object.entries(inner || {}))
  const dropped = []
  const staged = []
  const sheetHasCodes = Array.from(source.keys()).some((t) => parseTopicCode(t))
  for (const [rawTopic, rawSubs] of source) {
    const topic = String(rawTopic ?? "")
    const allSubs = Array.from(rawSubs || []).map((s) => String(s ?? "").trim()).filter(Boolean)
    const bullets = allSubs.filter(isBulletText)
    const subs = allSubs.filter((s) => !isBulletText(s) && !COLUMN_TITLE_SUB_RE.test(s) && s !== topic)
    if (!topic.trim()) { dropped.push({ topic, reason: "empty name" }); continue }
    if (JUNK_TOPIC_NAME_RE.test(topic)) { dropped.push({ topic, reason: "column title" }); continue }
    // Competence bullets and nothing else, on an UNCODED row of a sheet that
    // also carries coded topics → a row of the second table. On a sheet with no
    // codes the bullets ARE the content and are kept.
    if (bullets.length > 0 && subs.length === 0 && sheetHasCodes && !parseTopicCode(topic)) { dropped.push({ topic, reason: "competence bullets" }); continue }
    // Several coded items run together in one cell → one topic per item.
    const parts = repairCodeSpacing(topic).split(INLINE_CODE_SPLIT_RE)
    if (parts.length >= 2 && parts.every((p) => parseTopicCode(p) && parseTopicCode(p).title)) {
      for (const p of parts) staged.push({ topic: p.trim(), subs: [] })
      dropped.push({ topic, reason: "split concatenated cell" })
      continue
    }
    staged.push({ topic, subs })
  }
  // In a catalogue that carries codes, an UNCODED row with no sub-topics is a
  // stray cell ("Productivity Tools" from the competences table). A wholly
  // uncoded sheet (ECE strands) has no codes to compare against and is kept.
  const anyCoded = staged.some((e) => parseTopicCode(e.topic))
  const topics = new Map()
  for (const e of staged) {
    if (anyCoded && !parseTopicCode(e.topic) && e.subs.length === 0) {
      dropped.push({ topic: e.topic, reason: "uncoded and empty in a coded sheet" })
      continue
    }
    const prev = topics.get(e.topic)
    topics.set(e.topic, prev ? Array.from(new Set([...prev, ...e.subs])) : e.subs)
  }
  return { topics, dropped }
}

const NUMBERED_SHARE_FOR_FRAGMENT_FOLDING = 0.6;

/**
 * Restore the topic → sub-topic tree for ONE grade+subject.
 *
 * @param {Map<string, Set<string>|string[]>} inner topic → its sub-topics
 * @returns {{topics: Map<string, Set<string>>, demoted: Array, folded: Array}}
 */
function normalizeTopicTree(inner) {
  const entries = [];
  for (const [topic, subs] of cleanTopicEntries(inner).topics) {
    entries.push({
      topic: String(topic),
      subs: Array.from(subs || []),
      parsed: parseTopicCode(topic),
    });
  }

  const numbered = entries.filter((e) => e.parsed).length;
  const foldFragments = entries.length > 0 &&
    numbered / entries.length >= NUMBERED_SHARE_FOR_FRAGMENT_FOLDING;

  // Every key a numbered entry occupies → the entries occupying it. Two owners
  // means two topics in this one scope share a code, so a child of that code has
  // two candidate parents and the hierarchy is undecidable. Callers must pass
  // ONE curriculum + grade + subject (see src/curriculum/resolvers/curriculumTopicIdentity.js).
  const keyOwners = new Map();
  for (const e of entries) {
    if (!e.parsed) continue;
    const owners = keyOwners.get(e.parsed.key);
    if (owners) owners.push(e.topic);
    else keyOwners.set(e.parsed.key, [e.topic]);
  }
  const claimedOnce = (key) => {
    const owners = keyOwners.get(key);
    return !!owners && owners.length === 1;
  };

  const topics = new Map();
  const demoted = [];
  const folded = [];
  const ambiguous = [];
  let lastKeptKey = null;

  const addSub = (topicName, value) => {
    const set = topics.get(topicName);
    if (!set) return;
    const clean = String(value == null ? "" : value).trim();
    if (clean) set.add(clean);
  };

  // null when no ancestor is a topic — and also when the ancestor code is
  // claimed by more than one topic, because then there is no single right answer.
  const nearestTopicName = (parsed) => {
    let parent = parsed.parentKey;
    while (parent) {
      const owners = (keyOwners.get(parent) || [])
          .filter((t) => topics.has(t));
      if (owners.length === 1) return owners[0];
      if (owners.length > 1) return null;
      parent = parent.split(".").slice(0, -1).join(".");
    }
    return null;
  };

  // Pass 1 — keep the genuine topics, in their original order.
  for (const e of entries) {
    if (e.parsed && e.parsed.parentKey &&
        claimedOnce(e.parsed.parentKey)) continue;
    if (e.parsed && e.parsed.parentKey &&
        keyOwners.has(e.parsed.parentKey)) {
      ambiguous.push({
        topic: e.topic,
        code: e.parsed.code,
        parentKey: e.parsed.parentKey,
        owners: keyOwners.get(e.parsed.parentKey).slice(),
      });
    }
    if (!e.parsed && foldFragments && looksLikeTopicFragment(e.topic)) continue;
    topics.set(e.topic, new Set(
        e.subs.map((s) => String(s == null ? "" : s).trim()).filter(Boolean),
    ));
  }

  // Pass 2 — re-attach everything that was not kept.
  for (const e of entries) {
    if (topics.has(e.topic)) {
      lastKeptKey = e.topic;
      continue;
    }
    if (e.parsed) {
      const parentName = nearestTopicName(e.parsed) || lastKeptKey;
      if (!parentName) {
        topics.set(e.topic, new Set(e.subs));
        lastKeptKey = e.topic;
        continue;
      }
      addSub(parentName, e.topic);
      for (const s of e.subs) addSub(parentName, s);
      demoted.push({topic: e.topic, parent: parentName});
    } else {
      if (!lastKeptKey) continue;
      for (const s of e.subs) addSub(lastKeptKey, s);
      folded.push({fragment: e.topic, parent: lastKeptKey});
    }
  }

  return {topics, demoted, folded, ambiguous};
}

/**
 * Apply normalizeTopicTree across a whole "GRADE|subject" → Map<topic, Set>
 * lookup. Returns a NEW outer Map.
 */
function normalizeTopicLookup(lookup) {
  const out = new Map();
  const source = lookup instanceof Map ? lookup : new Map();
  for (const [key, inner] of source) {
    out.set(key, normalizeTopicTree(inner).topics);
  }
  return out;
}

module.exports = {
  cleanTopicEntries,
  parseTopicCode,
  looksLikeTopicFragment,
  normalizeTopicTree,
  normalizeTopicLookup,
};
