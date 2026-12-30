/**
 * paperBlueprint — decide the WHOLE paper before the model writes a word of it.
 *
 * This is the inversion the upgrade is about. Until now the intelligence ran
 * AFTER generation: the model was asked for a paper and a checker then reported
 * that no cognitive levels were tagged, that 0 of 5 competency strands were
 * covered, that the difficulty was 1 easy / 0 medium / 0 hard. Those are audits
 * of a paper that is already written — findings you can only act on by throwing
 * it away.
 *
 * A blueprint decides all of that first, deterministically and with no model
 * call: how many sections, how many items, which topic and sub-topic each item
 * assesses, which learning outcome it targets, its Bloom level, its difficulty
 * tier, its marks, and whether it needs a figure. The model's job becomes
 * FILLING slots rather than inventing a paper, and the checkers become
 * verification against a stated intent rather than discovery of its absence.
 *
 * Everything here is derived from data the studio already has — the band
 * (src/config/assessmentBands.js), the paper format profile
 * (assessmentFormats.js) and the verified curriculum module — so a blueprint is
 * reproducible and explainable. Nothing is invented: if there is no syllabus
 * content for the grade+subject, the caller refuses to generate rather than
 * letting this file make something up.
 *
 * Pure and dependency-light (bands + activity registry only) so it unit-tests
 * under plain `node`, and so the same function produces the blueprint the
 * TEACHER CONFIRMS and the blueprint the generator is CONSTRAINED BY — they
 * cannot drift, because there is only one.
 */

// The pure half of the bands — no firebase-admin, so a blueprint can be built
// and tested without any Firebase at all.
const {
  allowedQuestionTypes, renderTypeFor, activityLabel, supportFor,
} = require("./assessmentBandsCore");

const BLUEPRINT_VERSION = "blueprint.v1";

/** Bloom levels in ascending demand — used to order items easier-first. */
const BLOOM_ORDER = [
  "remember", "understand", "apply", "analyse", "evaluate", "create",
];

/** Difficulty tiers in ascending demand. */
const TIER_ORDER = ["recall", "understanding", "analysis", "challenge"];

/**
 * Activities that inherently need a figure: the task IS the picture. Used to
 * decide `figureRequired` per item, alongside the band's own rule (Early
 * Childhood requires one on every item because the learner cannot read).
 */
const FIGURE_ACTIVITIES = new Set([
  "picture_identification", "picture_matching", "circling", "counting",
  "tracing", "colouring", "sorting", "diagram_labelling",
  "graph_interpretation", "data_interpretation", "table_completion",
]);

/**
 * Rough answering time in minutes for one mark, by the structure carrying the
 * item. Used for the duration estimate — the point is to catch a paper that is
 * plainly unanswerable in the time given, not to be exact.
 */
const MINUTES_PER_MARK = {
  // One mark is one whole question here: reading it and choosing.
  multiple_choice: 1.0,
  true_false: 0.6,
  fill_blanks: 0.6,
  matching: 0.5,
  short_answer: 1.0,
  calculation: 1.4,
  structured: 1.2,
  essay: 1.6,
};
const DEFAULT_MINUTES_PER_MARK = 1.0;

/**
 * Kinds of question that are always worth ONE mark: the learner picks one
 * answer. More marks for a section means more of them, never dearer ones.
 */
const ONE_MARK_ACTIVITIES = new Set(["multiple_choice", "true_false"]);
const isOneMark = (activity) => ONE_MARK_ACTIVITIES.has(activity);

/** Split "6-10" / "8" into a {min,max} item-count range; null when unusable. */
function parseCountHint(hint) {
  const m = String(hint || "").match(/(\d+)\s*(?:[-–]\s*(\d+))?/);
  if (!m) return null;
  const min = Number(m[1]);
  const max = m[2] ? Number(m[2]) : min;
  if (!Number.isFinite(min) || min <= 0) return null;
  return {min, max: Math.max(min, max)};
}

/** Average marks per item from "1-2 marks each"; null when unusable. */
function parseMarksHint(hint) {
  // A marks hint reads exactly like a count hint: "2-4" or "3".
  const range = parseCountHint(hint);
  return range ? (range.min + range.max) / 2 : null;
}

/**
 * Split `total` into `count` whole parts as evenly as possible, largest first,
 * so the parts always sum EXACTLY to the total. This is what makes the
 * blueprint's marks reconcile with the header by construction rather than by
 * asking the model to be careful.
 */
function splitEvenly(total, count) {
  if (count <= 0) return [];
  const base = Math.floor(total / count);
  let remainder = total - base * count;
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const extra = remainder > 0 ? 1 : 0;
    remainder -= extra;
    out.push(base + extra);
  }
  return out;
}

/**
 * Allocate `count` slots across weighted buckets so the counts sum to exactly
 * `count` and each bucket gets its share as closely as whole numbers allow
 * (largest-remainder). Buckets with a zero weight get nothing.
 */
function allocateByWeight(count, weights) {
  const keys = Object.keys(weights).filter((k) => Number(weights[k]) > 0);
  if (keys.length === 0 || count <= 0) return {};
  const exact = keys.map((k) => ({k, want: count * Number(weights[k])}));
  const out = {};
  let used = 0;
  for (const {k, want} of exact) {
    const n = Math.floor(want);
    out[k] = n;
    used += n;
  }
  // Hand the leftovers to the largest fractional parts.
  const leftovers = exact
      .map(({k, want}) => ({k, frac: want - Math.floor(want)}))
      .sort((a, b) => b.frac - a.frac);
  let remaining = count - used;
  let i = 0;
  while (remaining > 0 && leftovers.length > 0) {
    out[leftovers[i % leftovers.length].k] += 1;
    remaining -= 1;
    i += 1;
  }
  return out;
}

/**
 * The kind of question in each of a section's `count` places, taking turns. A
 * section with marks to spare keeps a place for a written question, because a
 * pick-one question cannot carry them.
 */
function activitiesInTurn(activities, count, marks) {
  const list = Array.from({length: count}, (_v, i) => activities[i % activities.length]);
  const written = activities.find((a) => !isOneMark(a));
  if (written && marks > count && list.every(isOneMark)) list[count - 1] = written;
  return list;
}

/** Marks for each place: 1 for a pick-one question, the rest shared by the others. */
function marksInTurn(list, marks) {
  const written = list.filter((a) => !isOneMark(a)).length;
  const shared = splitEvenly(marks - (list.length - written), written);
  return list.map((a) => (isOneMark(a) ? 1 : shared.shift()));
}

/** How many questions a section needs for its marks. */
function countForSection(section) {
  const {activities, marks, marksHint, marksMax, countHint} = section;
  const picks = activities.filter(isOneMark).length;
  if (picks === activities.length) return marks;
  const writtenMarks = marksHint || 2;
  const average = (picks + (activities.length - picks) * writtenMarks) / activities.length;
  let count = Math.max(1, Math.round(marks / average));
  if (countHint) count = Math.min(Math.max(count, countHint.min), countHint.max);
  // Never more items than marks — a question worth zero marks is not a question.
  count = Math.max(1, Math.min(count, marks));
  // The usual count was set for a section where every question shares the marks.
  // Beside 1-mark questions, add questions before a written one outgrows its range.
  while (picks > 0 && marksMax && count < marks &&
    Math.max(...marksInTurn(activitiesInTurn(activities, count, marks), marks)) > marksMax) {
    count += 1;
  }
  return count;
}

/**
 * Bring a paper down to the level's question limit without making a pick-one
 * question dearer. Their marks move to the written sections, which get more
 * questions as they grow; with no written section the paper has fewer marks.
 */
function fitToLimit(sections, limit) {
  const total = () => sections.reduce((n, s) => n + s.itemCount, 0);
  const pickOnly = sections.filter((s) => s.activities.every(isOneMark));
  const written = sections.filter((s) => !pickOnly.includes(s));
  // A lone composition stays one composition; the others take the marks.
  const several = written.filter((s) => s.itemCount > 1);
  const takers = several.length > 0 ? several : written;
  if (pickOnly.length > 0 && takers.length > 0) {
    const picks = pickOnly.reduce((n, s) => n + s.marks, 0);
    const count = takers.reduce((n, s) => n + s.itemCount, 0);
    const marks = takers.reduce((n, s) => n + s.marks, 0);
    const most = takers.reduce((n, s) => n + s.itemCount *
      (s.marksMax || Math.max(3, Math.ceil(s.marks / s.itemCount))), 0) / count;
    const excess = total() - limit;
    const spare = picks - pickOnly.length;
    let move = Math.min(excess, spare);
    let extra = 0;
    while (move < spare) {
      extra = Math.max(0, Math.ceil((marks + move) / most) - count);
      if (move >= excess + extra) break;
      move += 1;
    }
    extra = Math.max(0, Math.min(extra, move - excess));
    if (move > 0) {
      const share = (list, key, amount, keep) => {
        const sum = list.reduce((n, s) => n + s[key], 0);
        const parts = allocateByWeight(amount - keep * list.length,
            Object.fromEntries(list.map((s, i) => [String(i), s[key] / sum])));
        return list.map((_s, i) => (parts[String(i)] || 0) + keep);
      };
      const left = share(pickOnly, "marks", picks - move, 1);
      const gained = share(takers, "marks", move, 0);
      const added = share(takers, "itemCount", extra, 0);
      pickOnly.forEach((s, i) => {
        s.marks = left[i];
        s.itemCount = left[i];
      });
      takers.forEach((s, i) => {
        s.marks += gained[i];
        s.itemCount += added[i];
      });
    }
  }
  if (total() > limit) {
    // Scale every section down proportionally rather than truncating the last.
    const scale = limit / total();
    for (const section of sections) {
      section.itemCount = Math.max(1, Math.floor(section.itemCount * scale));
    }
    // Rounding down leaves places over: hand them back where they were taken.
    for (const section of sections) {
      if (total() >= limit) break;
      if (section.itemCount < section.marks) section.itemCount += 1;
    }
  }
}

/** Expand {recall: 2, understanding: 1} into ['recall','recall','understanding']. */
function expandAllocation(allocation, order) {
  const out = [];
  for (const key of order) {
    for (let i = 0; i < (allocation[key] || 0); i += 1) out.push(key);
  }
  for (const key of Object.keys(allocation)) {
    if (order.includes(key)) continue;
    for (let i = 0; i < allocation[key]; i += 1) out.push(key);
  }
  return out;
}

/** Normalise a weight map to sum 1, dropping non-positive entries. */
function normalizeWeights(weights, allowedKeys) {
  const clean = {};
  let sum = 0;
  for (const [k, v] of Object.entries(weights || {})) {
    if (allowedKeys && !allowedKeys.includes(k)) continue;
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) continue;
    clean[k] = n;
    sum += n;
  }
  if (sum <= 0) return null;
  for (const k of Object.keys(clean)) clean[k] /= sum;
  return clean;
}

/**
 * A topic or sub-topic name reduced to what identifies it, so "5.1 Fractions"
 * and "fractions" are the same topic: the syllabus numbering, case and spacing
 * all drift between the picker and the stored module.
 */
function nameKey(value) {
  return String(value || "").trim().toLowerCase()
      .replace(/^\d+(?:\.\d+)+\.?\s+|^\d+[.)]\s+/, "")
      .replace(/\s+/g, " ");
}

/** Look a topic up in a map keyed by topic name, exactly first. */
function forTopic(map, topic) {
  const direct = (map || {})[topic];
  if (Array.isArray(direct)) return direct;
  const want = nameKey(topic);
  if (!want) return [];
  const key = Object.keys(map || {}).find((k) => nameKey(k) === want);
  return key && Array.isArray(map[key]) ? map[key] : [];
}

/**
 * Build the blueprint.
 *
 * @param {object} input
 * @param {string} input.grade          KB grade code ('G4', 'ECE_N')
 * @param {string} input.gradeLabel     display label ('Grade 4')
 * @param {string} input.subject        canonical subject key
 * @param {string} input.framework      '2023' | '2013'
 * @param {string} input.assessmentType canonical assessment type
 * @param {number} input.totalMarks
 * @param {number} input.durationMinutes
 * @param {string[]} input.topics       the teacher's chosen topics (>= 1)
 * @param {string[]} input.subtopics    optional, scoped across the topics
 * @param {string[]} input.activityTypes the teacher's requested activities
 * @param {string[]} input.askedActivities what the teacher ticked, when
 *   `activityTypes` has already been widened to the level's own list
 * @param {object} input.band           resolved assessmentBands document
 * @param {object[]} input.paperStructure format profile sections (marksShare …)
 * @param {object} input.outcomesByTopic topic → learning outcomes from the
 *   verified curriculum module. Missing/empty is fine — an item simply carries
 *   no outcome rather than an invented one.
 * @param {object} input.subtopicsByTopic topic → its own sub-topics, from the
 *   same module. Only needed when the paper covers more than one topic.
 * @param {string[]} input.competencies  curriculum strands to cover
 * @param {object} input.difficultyMix   optional teacher override
 * @param {number} input.maxQuestions    a lower question limit than the level's
 * @returns {object} the blueprint
 */
function buildPaperBlueprint(input = {}) {
  const {
    grade = "", gradeLabel = "", subject = "", framework = "2023",
    assessmentType = "topic_test", totalMarks = 20, durationMinutes = 40,
    topics = [], subtopics = [], activityTypes = [],
    band = null, paperStructure = [], outcomesByTopic = {},
    subtopicsByTopic = {}, competencies = [], difficultyMix = null,
    askedActivities = null, maxQuestions = null,
  } = input;

  const warnings = [];
  const topicList = topics.map((t) => String(t || "").trim()).filter(Boolean);
  const subtopicList = subtopics.map((s) => String(s || "").trim()).filter(Boolean);

  // The activities this paper may use: the band's ceiling, narrowed by what the
  // teacher asked for. Never widened — see allowedQuestionTypes.
  const permitted = allowedQuestionTypes(band, activityTypes);
  const activities = permitted.length > 0 ?
    permitted : (band && band.questionTypes) || ["short_answer"];
  if (activityTypes.length > 0 && permitted.length === 0) {
    warnings.push(
        "None of the chosen question types are allowed at this level, so the " +
      "level's own types are used instead.",
    );
  }

  // ── Sections ────────────────────────────────────────────────────────────
  // A band that does not use sections (Early Childhood, Grades 1-4) gets one
  // unnamed run of items — printing "SECTION A" on a Nursery worksheet would be
  // theatre. Otherwise the format profile's sections are used, filtered to the
  // sections that can be built from the permitted activities.
  const bandUsesSections = Boolean(band && band.structure && band.structure.sections);
  const sectionPlans = [];
  if (!bandUsesSections || paperStructure.length === 0) {
    sectionPlans.push({
      name: "", heading: "", instructions: "",
      activities: activities.slice(),
      marksShare: 100,
      countHint: null,
      marksHint: null,
      marksMax: null,
    });
  } else {
    for (const section of paperStructure) {
      // A ticked kind that is built as one of the section's own ("Label a
      // diagram" is a structured question) gets its turn beside it.
      const sectionActivities = [...new Set((section.questionTypes || []).flatMap((t) => {
        const builtAs = activities.filter((a) => a !== t && renderTypeFor(a) === t);
        const asked = builtAs.filter((a) => (askedActivities || activityTypes).includes(a));
        if (activities.includes(t)) return [t, ...asked];
        return asked.length > 0 ? asked : (builtAs.length > 0 ? [t] : []);
      }))];
      // A section whose types are all forbidden at this level is dropped, and
      // its marks re-spread — printing an empty section would be worse.
      if (sectionActivities.length === 0) continue;
      sectionPlans.push({
        name: section.name || "",
        heading: section.heading || "",
        instructions: section.instructions || "",
        activities: sectionActivities,
        marksShare: Number(section.marksShare) || 0,
        countHint: parseCountHint(section.questionCountHint),
        marksHint: parseMarksHint(section.marksPerQuestionHint),
        marksMax: (parseCountHint(section.marksPerQuestionHint) || {}).max || null,
      });
    }
    if (sectionPlans.length === 0) {
      sectionPlans.push({
        name: "", heading: "", instructions: "",
        activities: activities.slice(),
        marksShare: 100, countHint: null, marksHint: null, marksMax: null,
      });
      warnings.push(
          "The usual paper format for this level uses question types this paper " +
        "does not allow, so it is laid out as a single run of questions.",
      );
    }
  }

  // ── Marks per section ───────────────────────────────────────────────────
  // Shares are re-normalised (a dropped section's marks must go somewhere) and
  // split into whole marks that sum EXACTLY to the total.
  const shareSum = sectionPlans.reduce((n, s) => n + s.marksShare, 0);
  const weights = {};
  sectionPlans.forEach((s, i) => {
    weights[String(i)] = shareSum > 0 ? s.marksShare / shareSum : 1 / sectionPlans.length;
  });
  const marksPerSection = allocateByWeight(totalMarks, weights);
  sectionPlans.forEach((s, i) => {
    s.marks = marksPerSection[String(i)] || 0;
  });
  // A section that rounded to zero marks cannot hold a question.
  const usable = sectionPlans.filter((s) => s.marks > 0);
  if (usable.length < sectionPlans.length) {
    const dropped = sectionPlans.length - usable.length;
    warnings.push(
        `${dropped} section${dropped === 1 ? "" : "s"} would have carried no ` +
      "marks at this total and were left out.",
    );
  }
  const sections = usable;

  // ── Item counts ─────────────────────────────────────────────────────────
  const maxItems = Math.min(
      Number(band && band.structure && band.structure.maxItems) || 60,
      Number(maxQuestions) || Infinity,
  );
  for (const section of sections) section.itemCount = countForSection(section);
  const overLimit = sections.reduce((n, s) => n + s.itemCount, 0) > maxItems;
  if (overLimit) fitToLimit(sections, maxItems);
  for (const section of sections) {
    section.plannedActivities = activitiesInTurn(
        section.activities, section.itemCount, section.marks);
    // Only pick-one questions, and fewer of them than marks: the section is
    // worth what they add up to.
    if (section.plannedActivities.every(isOneMark)) section.marks = section.itemCount;
  }
  const plannedTotal = sections.reduce((n, s) => n + s.itemCount, 0);
  const plannedMarks = sections.reduce((n, s) => n + s.marks, 0);
  // Said in words the teacher can act on, and never by quietly giving a
  // multiple choice question 2 marks to make up the total.
  const marksNote = plannedMarks < totalMarks ?
    `You asked for ${totalMarks} marks, but this paper has ${plannedMarks}. ` +
    "A multiple choice or true or false question is worth 1 mark, and a paper " +
    `at this level has at most ${maxItems} questions.` +
    (bandUsesSections ? "" : " For more marks, tick a written kind of question too.") : "";
  if (overLimit && !marksNote) {
    warnings.push(
        `This level caps a paper at ${maxItems} questions, so the count was ` +
      "reduced to fit.",
    );
  }

  // ── Per-item allocation ─────────────────────────────────────────────────
  // Bloom levels and difficulty tiers are allocated across the WHOLE paper, not
  // per section, so the mix holds for the paper the learner actually sits.
  const bloomWeights = normalizeWeights(
      (band && band.bloomDistribution) || {}, BLOOM_ORDER,
  ) || {remember: 0.5, understand: 0.5};
  const tierWeights = normalizeWeights(
      difficultyMix || (band && band.difficultyMix) || {}, TIER_ORDER,
  ) || {recall: 0.3, understanding: 0.4, analysis: 0.2, challenge: 0.1};

  const bloomSequence = expandAllocation(
      allocateByWeight(plannedTotal, bloomWeights), BLOOM_ORDER,
  );
  const tierSequence = expandAllocation(
      allocateByWeight(plannedTotal, tierWeights), TIER_ORDER,
  );

  // Topics rotate across the paper so consecutive items come from DIFFERENT
  // topics. This is the deterministic version of the interleaving the prompt
  // used to have to ask for — and then be checked on afterwards.
  let itemIndex = 0;
  let number = 0;
  const subtopicCursor = {};
  // The studio sends one flat list of sub-topics for all the chosen topics. A
  // slot may only carry one that belongs to ITS topic: "topic: Fractions ·
  // sub-topic: The digestive system" is an impossible question. With several
  // topics a sub-topic whose owner is unknown is therefore left off the slots.
  const subtopicsFor = {};
  for (const topic of topicList) {
    if (topicList.length === 1) {
      subtopicsFor[topic] = subtopicList;
      continue;
    }
    const owned = new Set(forTopic(subtopicsByTopic, topic).map(nameKey));
    subtopicsFor[topic] = subtopicList.filter((s) => owned.has(nameKey(s)));
  }

  for (const section of sections) {
    const itemMarks = marksInTurn(section.plannedActivities, section.marks);
    section.items = [];
    for (let i = 0; i < section.itemCount; i += 1) {
      const topic = topicList.length > 0 ?
        topicList[itemIndex % topicList.length] : "";
      let subtopic = "";
      const topicSubtopics = topicList.length > 0 ? subtopicsFor[topic] : subtopicList;
      if (topicSubtopics.length > 0) {
        const cursor = subtopicCursor[topic] || 0;
        subtopic = topicSubtopics[cursor % topicSubtopics.length];
        subtopicCursor[topic] = cursor + 1;
      }
      const outcomes = forTopic(outcomesByTopic, topic);
      const activity = section.plannedActivities[i];
      const renderType = renderTypeFor(activity);
      number += 1;
      section.items.push({
        id: `q${number}`,
        number,
        topic,
        subtopic,
        // Only a real outcome from the verified module, never an invented one.
        learningOutcome: outcomes.length > 0 ?
          outcomes[itemIndex % outcomes.length] : "",
        activityType: activity,
        activityLabel: activityLabel(activity),
        activitySupport: supportFor(activity),
        renderType,
        bloomLevel: bloomSequence[itemIndex] || "understand",
        difficulty: tierSequence[itemIndex] || "understanding",
        marks: itemMarks[i],
        figureRequired: Boolean(
            (band && band.structure && band.structure.requiresFigureOrScript) ||
          FIGURE_ACTIVITIES.has(activity),
        ),
      });
      itemIndex += 1;
    }
  }

  // Order each section's items easier-first while KEEPING the topic rotation:
  // sort by Bloom demand only, which is a stable reshuffle of the tags, not of
  // the topics (every item already has its topic assigned).
  for (const section of sections) {
    const tags = section.items
        .map((item) => ({bloomLevel: item.bloomLevel, difficulty: item.difficulty}))
        .sort((a, b) => (
          BLOOM_ORDER.indexOf(a.bloomLevel) - BLOOM_ORDER.indexOf(b.bloomLevel) ||
        TIER_ORDER.indexOf(a.difficulty) - TIER_ORDER.indexOf(b.difficulty)
        ));
    section.items.forEach((item, i) => {
      item.bloomLevel = tags[i].bloomLevel;
      item.difficulty = tags[i].difficulty;
    });
  }

  const allItems = sections.flatMap((s) => s.items);

  // ── Duration ────────────────────────────────────────────────────────────
  const estimatedMinutes = Math.round(allItems.reduce((sum, item) => {
    const perMark = MINUTES_PER_MARK[item.renderType] || DEFAULT_MINUTES_PER_MARK;
    return sum + item.marks * perMark;
  }, 0));
  if (durationMinutes > 0 && estimatedMinutes > durationMinutes * 1.15) {
    warnings.push(
        `This paper looks like about ${estimatedMinutes} minutes of work but ` +
      `${durationMinutes} minutes are allowed — consider fewer marks or more time.`,
    );
  }

  // ── Coverage targets ────────────────────────────────────────────────────
  // What the paper INTENDS to cover, so the checkers can report drift from it
  // instead of reporting absence.
  const topicTargets = {};
  for (const item of allItems) {
    if (!item.topic) continue;
    topicTargets[item.topic] = (topicTargets[item.topic] || 0) + 1;
  }
  const uncovered = topicList.filter((t) => !topicTargets[t]);
  if (uncovered.length > 0) {
    warnings.push(
        `There are more topics than questions, so these are not covered: ` +
      `${uncovered.join(", ")}.`,
    );
  }

  // What the teacher ticked that no question of the plan uses, and why, so the
  // plan says so instead of quietly leaving it out. "format": this kind of paper
  // has no section for it. "space": it has one, but too few questions.
  // A picture task is only used where it was planned as one: a plain structured
  // question is not "Label a diagram".
  const usesActivity = (used, a) => used.includes(a) ||
    (!FIGURE_ACTIVITIES.has(a) && used.includes(renderTypeFor(a)));
  const slotActivities = allItems.map((item) => item.activityType);
  const sectionActivityList = sections.flatMap((s) => s.activities);
  const unusedActivities = allowedQuestionTypes(band, activityTypes)
      .filter((a) => (askedActivities || activityTypes).includes(a) &&
        !usesActivity(slotActivities, a))
      .map((a) => ({
        id: a,
        label: activityLabel(a),
        reason: usesActivity(sectionActivityList, a) ? "space" : "format",
      }));

  const marksTotal = allItems.reduce((sum, item) => sum + item.marks, 0);

  return {
    version: BLUEPRINT_VERSION,
    grade,
    gradeLabel,
    subject,
    framework,
    assessmentType,
    bandId: band ? band.id : "",
    bandLabel: band ? band.label : "",
    totalMarks: marksTotal,
    requestedMarks: totalMarks,
    marksNote,
    durationMinutes,
    estimatedMinutes,
    itemCount: allItems.length,
    topics: topicList,
    subtopics: subtopicList,
    activityTypes: activities,
    unusedActivities,
    difficultyMix: tierWeights,
    bloomMix: bloomWeights,
    coverage: {
      topics: topicTargets,
      uncoveredTopics: uncovered,
      competencyTargets: competencies.map((c) => String(c || "").trim()).filter(Boolean),
      bloom: allItems.reduce((acc, item) => {
        acc[item.bloomLevel] = (acc[item.bloomLevel] || 0) + 1;
        return acc;
      }, {}),
      difficulty: allItems.reduce((acc, item) => {
        acc[item.difficulty] = (acc[item.difficulty] || 0) + 1;
        return acc;
      }, {}),
      figuresRequired: allItems.filter((i) => i.figureRequired).length,
    },
    sections: sections.map((s) => ({
      name: s.name,
      heading: s.heading,
      instructions: s.instructions,
      marks: s.marks,
      itemCount: s.itemCount,
      activityTypes: s.activities,
      items: s.items,
    })),
    warnings,
  };
}

/**
 * Is this blueprint internally sound? Called before the model runs, and again
 * on any blueprint that arrives from a client — a teacher-adjusted blueprint is
 * still an input, and an input is never trusted.
 *
 * @returns {string[]} problems; empty means sound
 */
function validateBlueprint(blueprint) {
  const problems = [];
  if (!blueprint || typeof blueprint !== "object") return ["blueprint is not an object"];
  if (blueprint.version !== BLUEPRINT_VERSION) {
    problems.push(`unsupported blueprint version "${blueprint.version}"`);
  }
  const sections = Array.isArray(blueprint.sections) ? blueprint.sections : [];
  if (sections.length === 0) problems.push("blueprint has no sections");
  const items = sections.flatMap((s) => (Array.isArray(s.items) ? s.items : []));
  if (items.length === 0) problems.push("blueprint has no items");

  // The invariant that makes "marks in the header always equal the sum of
  // question marks" true by construction rather than by hoping.
  const sum = items.reduce((n, item) => n + (Number(item.marks) || 0), 0);
  if (sum !== Number(blueprint.totalMarks)) {
    problems.push(`item marks sum to ${sum} but totalMarks is ${blueprint.totalMarks}`);
  }
  for (const item of items) {
    if (!Number.isInteger(item.marks) || item.marks <= 0) {
      problems.push(`item ${item.id} has invalid marks (${item.marks})`);
    }
    if (!item.activityType) problems.push(`item ${item.id} has no activityType`);
    if (!item.renderType) problems.push(`item ${item.id} has no renderType`);
  }
  // Numbering must be continuous — the paper a learner sits is numbered 1..n.
  const numbers = items.map((i) => Number(i.number));
  for (let i = 0; i < numbers.length; i += 1) {
    if (numbers[i] !== i + 1) {
      problems.push("item numbering is not continuous from 1");
      break;
    }
  }
  return problems;
}

/**
 * A blueprint the model must fill, as prompt text.
 *
 * Rendered from the blueprint object at call time — the slots ARE the
 * instruction, so there is no separate prose description of the paper that
 * could disagree with them.
 */
function renderBlueprintDirective(blueprint) {
  if (!blueprint || !Array.isArray(blueprint.sections)) return "";
  const lines = [];
  lines.push(
      "PAPER BLUEPRINT — this is the paper. Fill EVERY slot below exactly as " +
    "specified: same count, same marks, same topic, same thinking level. Do " +
    "not add a question, drop one, merge two, or change any slot's marks. The " +
    "wording of each question is yours; its shape is not.",
  );
  lines.push(
      `Total: ${blueprint.itemCount} questions, ${blueprint.totalMarks} marks, ` +
    `${blueprint.durationMinutes} minutes.`,
  );
  for (const section of blueprint.sections) {
    const title = section.heading || section.name || "Questions";
    lines.push("");
    lines.push(`${title} — ${section.itemCount} questions, ${section.marks} marks.`);
    if (section.instructions) lines.push(`Instruction: ${section.instructions}`);
    for (const item of section.items) {
      const bits = [
        `Q${item.number}`,
        `[${item.marks} mark${item.marks === 1 ? "" : "s"}]`,
        `task: ${item.activityLabel || item.activityType}`,
        `type: ${item.renderType}`,
        `thinking: ${item.bloomLevel}`,
        `difficulty: ${item.difficulty}`,
      ];
      if (item.topic) bits.push(`topic: ${item.topic}`);
      if (item.subtopic) bits.push(`sub-topic: ${item.subtopic}`);
      if (item.learningOutcome) bits.push(`outcome: ${item.learningOutcome}`);
      if (item.figureRequired) bits.push("needs a figure");
      lines.push(`  ${bits.join(" · ")}`);
    }
  }
  lines.push("");
  lines.push(
      "Tag every question you emit with the blueprint's own values for " +
    "\"topic\", \"activityType\", \"bloomLevel\", \"difficulty\" and " +
    "\"learningOutcome\", and give it EXACTLY the marks its slot states. The " +
    "marks must add up to the total above.",
  );
  return lines.join("\n");
}

const PICK_ONE_TYPES = new Set(["multiple_choice", "true_false"]);

/**
 * Give each question taken from the Master Bank a slot in the plan, and return
 * the plan that is left for the model to write.
 *
 * The plan covers the whole paper, so without this the model was told to fill
 * EVERY slot and the bank questions were then added on top: a 40-mark paper
 * came back as 60. A bank question takes a slot only where it fits exactly
 * (type, topic, marks); one that fits nowhere is not used. A pick-one question is
 * simply worth what its slot says; a written answer keeps its own marks, because
 * its marking guide is written for them. Every section keeps at least one slot for the model, so the paper it returns has every section.
 *
 * @param {object} blueprint
 * @param {object[]} questions assessment-shaped bank questions
 * @param {string[]} topics    parallel to `questions`; "" when unknown
 * @returns {{placed: Array<{question: object, sectionIndex: number,
 *   itemIndex: number}>, marks: number, remaining: object}}
 */
function assignSourcedToSlots(blueprint, questions, topics = []) {
  const sections = (blueprint && blueprint.sections) || [];
  const topicCount = ((blueprint && blueprint.topics) || []).length;
  const taken = sections.map(() => new Set());
  const placed = [];
  (questions || []).forEach((question, i) => {
    const topic = nameKey(topics[i]);
    const sameTopic = (item) => {
      if (topicCount < 2 || !topic) return true;
      const slotTopic = nameKey(item.topic);
      return !slotTopic || slotTopic.includes(topic) || topic.includes(slotTopic);
    };
    for (let s = 0; s < sections.length; s += 1) {
      const items = sections[s].items || [];
      if (taken[s].size >= items.length - 1) continue;
      const itemIndex = items.findIndex((item, n) => !taken[s].has(n) &&
        item.renderType === question.type &&
        (PICK_ONE_TYPES.has(question.type) ||
          Number(item.marks) === Number(question.marks)) &&
        !item.figureRequired && sameTopic(item));
      if (itemIndex === -1) continue;
      taken[s].add(itemIndex);
      placed.push({
        question: {...question, marks: items[itemIndex].marks},
        sectionIndex: s,
        itemIndex,
      });
      return;
    }
  });

  let number = 0;
  const left = sections.map((section, s) => {
    const items = (section.items || [])
        .filter((_item, n) => !taken[s].has(n))
        .map((item) => {
          number += 1;
          return {...item, id: `q${number}`, number};
        });
    return {
      ...section,
      items,
      itemCount: items.length,
      marks: items.reduce((sum, item) => sum + (Number(item.marks) || 0), 0),
    };
  });
  return {
    placed,
    marks: placed.reduce((sum, p) => sum + (Number(p.question.marks) || 0), 0),
    remaining: {
      ...blueprint,
      sections: left,
      itemCount: number,
      totalMarks: left.reduce((sum, section) => sum + section.marks, 0),
    },
  };
}

/**
 * Put the placed bank questions back at their own positions in the sections the
 * model returned, so question N on the paper is slot N of the plan — which is
 * how rewriting one question finds its slot later. Returns null when the model
 * did not return the planned sections; the caller then merges by type.
 */
function insertPlacedQuestions(sections, placed, blueprint) {
  if (!Array.isArray(sections) || !blueprint ||
    sections.length !== blueprint.sections.length) return null;
  return sections.map((section, s) => {
    const questions = Array.isArray(section && section.questions) ?
      [...section.questions] : [];
    placed.filter((p) => p.sectionIndex === s)
        .sort((a, b) => a.itemIndex - b.itemIndex)
        .forEach((p) => questions.splice(p.itemIndex, 0, p.question));
    return {...section, questions};
  });
}

/** Give every pick-one question in the sections 1 mark; the others keep theirs. */
function oneMarkForPickOne(sections) {
  if (!Array.isArray(sections)) return sections;
  return sections.map((section) => (!section || !Array.isArray(section.questions) ?
    section : {...section, questions: section.questions.map((question) => (
      question && isOneMark(question.type) ? {...question, marks: 1} : question))}));
}

module.exports = {
  BLUEPRINT_VERSION,
  ONE_MARK_ACTIVITIES,
  oneMarkForPickOne,
  assignSourcedToSlots,
  insertPlacedQuestions,
  buildPaperBlueprint,
  validateBlueprint,
  renderBlueprintDirective,
  // Exported for tests + reuse by the targeted-regeneration path.
  splitEvenly,
  allocateByWeight,
  parseCountHint,
  parseMarksHint,
  FIGURE_ACTIVITIES,
};
