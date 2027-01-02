/**
 * paperParts — write a long paper in parts, side by side.
 *
 * A multiple choice question is worth 1 mark, so a 40 mark paper can hold 40
 * questions. Each one carries its answer, its marking points and a reason for
 * every wrong choice, and one reply has neither the room nor the time for that
 * many. The plan already says what every question is, so it can be cut into
 * smaller plans, each written by its own call, and put back in the plan's order.
 *
 * Questions on the same outcome stay in the same part, so two calls are not
 * asked for the same thing; questions on one reading passage are never parted.
 *
 * Pure: no Firebase and no model call.
 */

/** A plan with more questions than this is written in parts. */
const MAX_QUESTIONS_IN_ONE_CALL = 24;
/** About how many questions a part has. */
const QUESTIONS_PER_PART = 20;

function renumbered(blueprint, sections) {
  let number = 0;
  const out = sections.map((section) => {
    const items = section.items.map((item) => {
      number += 1;
      return {...item, id: `q${number}`, number};
    });
    return {
      ...section, items, itemCount: items.length,
      marks: items.reduce((sum, item) => sum + (Number(item.marks) || 0), 0),
    };
  });
  return {
    ...blueprint,
    sections: out,
    itemCount: number,
    totalMarks: out.reduce((sum, section) => sum + section.marks, 0),
  };
}

/** Questions that belong together, in the order the section first meets them. */
function groupsOf(items) {
  const groups = new Map();
  items.forEach((item, itemIndex) => {
    const passage = item.activityType === "comprehension";
    const key = passage ? "passage" :
      [item.topic, item.subtopic, item.learningOutcome].join("|").toLowerCase();
    if (!groups.has(key)) groups.set(key, {passage, indexes: []});
    groups.get(key).indexes.push(itemIndex);
  });
  return [...groups.values()];
}

/**
 * Cut a plan into parts. A plan that fits in one call comes back whole.
 *
 * @returns {Array<{blueprint: object, sections: Array<{sectionIndex: number,
 *   itemIndexes: number[]}>}>} each part's own plan, and where its questions
 *   stand in the whole one
 */
function splitIntoParts(blueprint) {
  const sections = (blueprint && blueprint.sections) || [];
  const total = sections.reduce((n, s) => n + (s.items || []).length, 0);
  if (total <= MAX_QUESTIONS_IN_ONE_CALL) {
    return [{blueprint, sections: sections.map((s, sectionIndex) => ({
      sectionIndex, itemIndexes: (s.items || []).map((_item, i) => i),
    }))}];
  }
  const partCount = Math.ceil(total / QUESTIONS_PER_PART);
  const target = Math.ceil(total / partCount);
  const parts = [[]];
  let size = 0;
  const put = (sectionIndex, indexes) => {
    if (size >= target && parts.length < partCount) {
      parts.push([]);
      size = 0;
    }
    const part = parts[parts.length - 1];
    let entry = part.find((e) => e.sectionIndex === sectionIndex);
    if (!entry) {
      entry = {sectionIndex, itemIndexes: []};
      part.push(entry);
    }
    entry.itemIndexes.push(...indexes);
    size += indexes.length;
  };
  sections.forEach((section, sectionIndex) => {
    for (const {passage, indexes} of groupsOf(section.items || [])) {
      if (passage) {
        put(sectionIndex, indexes);
        continue;
      }
      let rest = indexes;
      while (rest.length > 0) {
        const last = parts.length >= partCount;
        const room = last ? rest.length : (size >= target ? target : target - size);
        put(sectionIndex, rest.slice(0, room));
        rest = rest.slice(room);
      }
    }
  });
  return parts.map((part) => {
    const kept = part.map((e) => ({
      ...e, itemIndexes: [...e.itemIndexes].sort((a, b) => a - b),
    }));
    return {
      blueprint: renumbered(blueprint, kept.map((e) => ({
        ...sections[e.sectionIndex],
        items: e.itemIndexes.map((i) => sections[e.sectionIndex].items[i]),
      }))),
      sections: kept,
    };
  });
}

/** What one part's writer is told about the rest of the paper. */
function partDirective(parts, index) {
  if (parts.length < 2) return "";
  const covers = (part) => [...new Set(part.blueprint.sections.flatMap((s) => s.items)
      .map((item) => item.learningOutcome || item.subtopic || item.topic)
      .filter(Boolean))].slice(0, 30);
  const others = [...new Set(parts.flatMap((p, i) => (i === index ? [] : covers(p))))];
  return [
    `PART ${index + 1} OF ${parts.length} — this is one part of a longer paper. The ` +
      "other questions are being written separately and joined to yours. Write " +
      "ONLY the slots in the blueprint above, in their order, and return one " +
      "section for each section listed there. Do not say in the paper that it " +
      "is a part, and give the header the title of the whole paper.",
    others.length > 0 ?
      "The other part covers the points below. Where a point is also yours, use " +
      "different facts, numbers, names and pictures from the obvious ones, so no " +
      `question is asked twice:\n${others.map((o) => `- ${o}`).join("\n")}` : "",
    index > 0 ?
      "Begin with a less usual example than the first one that comes to mind." : "",
  ].filter(Boolean).join("\n");
}

/**
 * Put the written parts back together in the plan's order.
 *
 * Where a part did not return the sections or the number of questions it was
 * asked for, its questions follow the others in the section instead: nothing
 * that was written is lost.
 */
function joinParts(parts, written, blueprint) {
  if (parts.length < 2) return written[0];
  const first = written.find((w) => w && w.header) || written[0] || {};
  const slots = blueprint.sections.map(() => ({head: null, placed: [], extra: []}));
  const loose = [];
  parts.forEach((part, p) => {
    const sections = Array.isArray(written[p] && written[p].sections) ?
      written[p].sections : [];
    const asPlanned = sections.length === part.sections.length;
    sections.forEach((section, s) => {
      const questions = Array.isArray(section && section.questions) ? section.questions : [];
      const planned = asPlanned ? part.sections[s] : null;
      const slot = planned && slots[planned.sectionIndex];
      // Two passages cannot share a section, so the second keeps its own.
      if (!slot || (slot.head && slot.head.passage && section.passage)) {
        loose.push(section);
        return;
      }
      if (!slot.head) slot.head = section;
      else if (section.passage) slot.head = {...slot.head, passage: section.passage};
      questions.forEach((question, q) => {
        if (questions.length === planned.itemIndexes.length) {
          slot.placed.push({at: planned.itemIndexes[q], question});
        } else {
          slot.extra.push(question);
        }
      });
    });
  });
  const notes = written.map((w) => w && w.markingScheme && w.markingScheme.notes)
      .filter((n) => typeof n === "string" && n.trim());
  return {
    ...first,
    sections: [
      ...slots.filter((slot) => slot.head).map((slot) => ({
        ...slot.head,
        questions: [
          ...slot.placed.sort((a, b) => a.at - b.at).map((x) => x.question),
          ...slot.extra,
        ],
      })),
      ...loose,
    ],
    ...(notes.length > 0 ? {
      markingScheme: {...first.markingScheme, notes: [...new Set(notes)].join("\n")},
    } : {}),
  };
}

/**
 * "There are 18 questions in this paper" with the number the paper really has.
 *
 * The writer fills that line in from the questions it was asked for, which is
 * only its own part, and never the ones that came from the question bank. A
 * count of one section, or "answer 5 questions", is not the paper's.
 */
function withWholeCount(header, total) {
  const said = header && header.instructions;
  if (typeof said !== "string" || !(total > 0)) return header;
  const count = "(\\bthere (?:are|is)\\s+|\\b(?:paper|test|examination|exam|assessment)\\s+" +
    "(?:has|contains|consists of|is made up of)\\s+)\\d{1,3}(\\s+questions?\\b)" +
    "(?!\\s+in\\s+(?:section|part|each)\\b)";
  return {...header, instructions: said.replace(new RegExp(count, "gi"), `$1${total}$2`)};
}

module.exports = {
  MAX_QUESTIONS_IN_ONE_CALL,
  splitIntoParts,
  partDirective,
  joinParts,
  withWholeCount,
};
