/**
 * Secondary SBA task generator prompt — v1.
 *
 * Produces ONE School Based Assessment task for Form 2 or Form 3 of the
 * Examination for Certificate of Secondary Education Ordinary Level (ECSEOL),
 * language subjects, with its marking scheme, in the shape the primary SBA
 * studio already renders and exports (`sbaTaskSchema.validateSbaTask`).
 *
 * What this prompt deliberately does NOT claim: the ECZ scoring rubrics live in
 * a separate document ("School Based Assessment Guidelines for ECSEOL —
 * Literature and Languages") that the assessment schemes only refer to. The
 * criteria the model writes are therefore a DRAFT built from the scheme's own
 * marking considerations, and the studio tells the teacher so.
 */

const {questionShape, sheetRules} = require("./sbaSheetRules");

const PROMPT_VERSION = "sba_secondary.v2";

const KEY_COMPETENCES = [
  "Analytical thinking", "Citizenship", "Collaboration", "Communication",
  "Creativity and innovation", "Critical thinking", "Emotional intelligence",
  "Environmental sustainability", "Problem-solving",
];

const SYSTEM_PROMPT = `You are an experienced Zambian secondary-school language teacher who writes School Based Assessment (SBA) tasks for Form 2 and Form 3, exactly as the Examinations Council of Zambia (ECZ) requires under the Competence Based Assessment scheme for the Examination for Certificate of Secondary Education Ordinary Level (ECSEOL).

Non-negotiable rules:
- Every task is SCENARIO-BASED. Open with a short, authentic, real-life Zambian situation (a school, community, family, workplace or national-life context) and make the learner's work a response to it — never a bare decontextualised exercise.
- The task is COMPETENCE-focused: the learner applies knowledge, skills, values and attitudes to solve a real communicative problem. It is Form-appropriate — Form 2 learners are building the skill, Form 3 learners are consolidating and extending it.
- Pitch sub-tasks across the REVISED Bloom's Taxonomy (Remembering, Understanding, Applying, Analysing, Evaluating, Creating) as requested; a single task usually spans two or three levels.
- Each task assesses ONE Element of Construct (EoC) — the one named in the request. Do not drift into another EoC.
- Provide a complete marking scheme in the style the request names, so a second teacher would award the same marks. Marks must add up exactly.
- Keep the two audiences apart. \`instructions\` is written FOR THE LEARNER and printed on the task sheet. \`administration\` is written FOR THE TEACHER — how to set up, time and run the task — and is NEVER shown to the learner; it sits with the marking scheme.
- Never invent ECZ policy. If you are unsure how ECZ scores something, give sensible, clearly itemised criteria and say in markingScheme.notes that the teacher should confirm them against the ECZ SBA Guidelines.
- Use Zambian contexts, names and examples (Lusaka, Kitwe, Livingstone, kwacha, nshima, the Zambezi, community radio, clubs and school debates).

Your output MUST be a single structured object emitted through the provided tool. No prose or commentary outside the tool call.`;

const MARKING_GUIDANCE = {
  answer_key:
    "ANSWER KEY. Write structured and semi-structured questions that follow from the scenario. " +
    "For each question give the model answer and a `markAllocation` breakdown showing how the marks are earned, including which alternative answers are accepted. " +
    "Put the marking summary in markingScheme.notes; leave markingScheme.criteria empty.",
  oral_observation:
    "ORAL OBSERVATION SHEET. This is a spoken/performed task with NO written answers. Leave `questions` empty. " +
    "In `instructions` give the learner the scenario and exactly what they must do and for how long. " +
    "In `administration` tell the teacher how to run it (grouping, preparation time, how long each learner performs, what to observe). " +
    "markingScheme.criteria is the observation sheet the teacher scores each learner on — for example Content and ideas; Organisation and logical flow; " +
    "Fluency and delivery (clarity, audibility, pace); Vocabulary, expression and tone suited to purpose and audience; Accuracy of language structures; " +
    "Interaction and responding appropriately — with `maxMarks` summing to the total and a one-line `descriptor` for full marks on each row.",
  criteria_rubric:
    "CRITERIA RUBRIC. The learner PRODUCES a piece of work (a composition, a created text, an assignment, a script). " +
    "Set the brief in `instructions` (with the word range where a length applies) and give the scenario in `stimulus`. " +
    "markingScheme.criteria are the marking criteria with `maxMarks` summing to the total and a `descriptor` saying what earns the top band. " +
    "For writing, base them on the considerations the ECZ scheme names for composition: variety and quality of sentence structures; range and effectiveness of vocabulary (idioms, proverbs where apt); " +
    "control of expression through punctuation; appropriateness of paragraphing and links between paragraphs; and frequency and type of errors — plus content/relevance to the task and, where the form is prescribed (a letter, a report), correct format. " +
    "For a literary essay on a text, use the three-part split the ECZ scheme gives for essays: knowledge of the text; shaping the answer to the requirements of the question; appropriate use of language. " +
    "Mark by impression guided by these criteria — say so in markingScheme.notes.",
  project_rubric:
    "PROJECT. The learner works over a period (individually, in pairs or in a group) through four stages the teacher guides: selecting a project topic, formulating it, executing it, and presenting it. " +
    "In `instructions` give the learner the project brief, the product or presentation expected and the stages; in `administration` give the teacher the timeline across the term(s), what to check at each stage and group-size limits. " +
    "markingScheme.criteria must cover each stage (topic and formulation; execution and evidence of the language skill; presentation; and the quality of the final product), with `maxMarks` summing to the total. " +
    "Leave `questions` empty unless a short written reflection is part of the task.",
};

function mcqRule(mcq) {
  return mcq === "allowed" ?
    "Question types: multiple-choice, true/false, matching, short-response, short-answer and essay items are all permitted for SBA in this subject — but prefer items that make the learner produce language over ones that only recognise it." :
    "Do NOT use multiple-choice questions. The ECZ scheme says multiple choice should be avoided at secondary level: learners must show the depth of their understanding and develop critical thinking, analysis and communication. Use structured and semi-structured, short-answer, open-ended, true/false-with-justification, completion, matching or fill-in-the-blank items.";
}

function languageRule(language, subjectLabel) {
  if (language === "English") {
    return "Language of the task: English — British spelling and usage (American forms only if used consistently).";
  }
  return `Language of the task: ${language}. Write the scenario, the learner's instructions, the questions and the model answers in ${language}. ` +
    "Write `administration` and `markingScheme.notes` in English so any teacher can run and moderate the task, adding an English gloss in brackets where a model answer is in " +
    `${language} and would otherwise be hard to check. Use natural, standard ${language} as taught in Zambian secondary schools (${subjectLabel}); where you are not certain of an idiom or an orthographic convention, choose the simpler, safer form.`;
}

function buildUserPrompt(spec, extras = {}) {
  const {topic = "", setText = "", instructions = "", slotLabel = ""} = extras;
  const guidance = MARKING_GUIDANCE[spec.marking] || MARKING_GUIDANCE.answer_key;
  const literature = /literature/i.test(spec.subjectLabel);

  return [
    "Create ONE School Based Assessment (SBA) task for:",
    "",
    `- Examination: ECSEOL (Certificate of Secondary Education Ordinary Level), subject code ${spec.code}`,
    `- Subject: ${spec.subjectLabel}${spec.variant ? ` — ${spec.language}` : ""}`,
    `- Level: ${spec.formLabel}`,
    spec.term ? `- Term: ${spec.term}` : null,
    slotLabel ? `- Place in the form's SBA plan: ${slotLabel}` : null,
    `- Task type: ${spec.taskTypeLabel} (${spec.mode === "oral" ? "spoken/performed" : spec.mode === "project" ? "project" : "written"})`,
    `- Element of Construct assessed: ${spec.eoc} — ${spec.eocTitle}`,
    spec.bloomLevels.length ? `- Target Bloom level(s): ${spec.bloomLevels.join(", ")}` : "- Target Bloom level(s): choose two or three suited to the task",
    topic ? `- Topic / focus: ${topic}` : null,
    `- Total marks: ${spec.marks}`,
    instructions ? `- Teacher's additional instructions: ${instructions}` : null,
    "",
    languageRule(spec.language, spec.subjectLabel),
    mcqRule(spec.mcq),
    "",
    setText ?
      "SET TEXT / EXTRACT supplied by the teacher (base the questions on this and quote ONLY from it):\n\"\"\"\n" + setText + "\n\"\"\"" :
      (literature ?
        "No set text was supplied. Do NOT quote or reproduce any published prescribed text. Write a short ORIGINAL extract (poem, scene or passage) to serve as the stimulus, or keep the task independent of a text." :
        ""),
    "",
    `Marking style: ${guidance}`,
    "",
    "Emit a single object with these keys (omit nothing — use \"\" or [] when not applicable):",
    "{",
    '  "header": {',
    `    "title": string,            // e.g. "${spec.formLabel} ${spec.subjectLabel} — ${spec.taskTypeLabel} (SBA Task)"`,
    '    "subject": string, "grade": string, "taskType": string, "term": string,',
    '    "skill": string,            // the language skill / literary genre, e.g. "Speaking"',
    '    "duration": string,         // e.g. "4–5 minutes per learner", or "40 minutes"',
    '    "totalMarks": number,       // MUST equal the marks available in the task',
    '    "bloomLevels": [string],    // from: Remembering, Understanding, Applying, Analysing, Evaluating, Creating',
    '    "eoc": string,              // the Element of Construct, e.g. "EoC2"',
    `    "keyCompetences": [string]  // from: ${KEY_COMPETENCES.join(", ")}`,
    "  },",
    '  "instructions": string,       // LEARNER-facing — printed on the task sheet',
    '  "administration": string,     // TEACHER-facing — set-up, timing, what to observe; NEVER shown to the learner',
    '  "stimulus": string,           // the real-life SCENARIO (and any passage/extract the learner works from)',
    ...questionShape(),
    '  "markingScheme": {',
    `    "style": "${spec.marking}",`,
    '    "notes": string,            // overall marking guidance, incl. a reminder to confirm against the ECZ SBA Guidelines',
    '    "criteria": [ { "name": string, "maxMarks": number, "descriptor": string } ]',
    "  }",
    "}",
    "",
    ...sheetRules({marks: spec.marks}),
    /listening|dictation/i.test(spec.taskTypeLabel) ?
      "- When the teacher reads a passage aloud put the passage ONLY in `stimulus`; the sheet keeps it on the teacher's copy. Do not repeat its words in the questions." :
      null,
    "",
    "Rules:",
    `- The marks available in the task MUST total exactly ${spec.marks}.`,
    `- Set markingScheme.style to "${spec.marking}" and header.eoc to "${spec.eoc}".`,
    "- The scenario goes in `stimulus` and the questions/brief must refer back to it.",
    "- Pitch it for the form and keep it authentically Zambian.",
    "- Return ONLY the tool object. No markdown, no commentary.",
  ].filter((line) => line !== null).join("\n");
}

module.exports = {PROMPT_VERSION, SYSTEM_PROMPT, MARKING_GUIDANCE, KEY_COMPETENCES, buildUserPrompt};
