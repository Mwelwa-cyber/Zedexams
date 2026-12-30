/**
 * SBA task generator prompt — v1.
 *
 * Produces ONE ECZ-compliant School Based Assessment task (Grades 5–7) with
 * its marking scheme, grounded on the syllabus outcome and pitched at the
 * requested Bloom level. The marking artefact is dictated by the task's
 * marking style: written answer keys, oral observation sheets, maths method
 * marks, or the fixed ECZ experiment/project/competence/criteria rubrics.
 *
 * Hard rules from the guidelines: SBA tasks must derive from the authorised
 * syllabus, must NOT use multiple-choice questions, and must let learners
 * demonstrate the skill (write/speak/do), not just recognise an answer.
 */

const {sbaDiagramReference} = require("./sbaDiagrams");
const {questionShape, sheetRules} = require("./sbaSheetRules");

const PROMPT_VERSION = "sba_task.v3";
// New-curriculum (2023 CBC, Grades 4–5) prompts are versioned separately so a
// stored generation records which instrument produced it.
const PROMPT_VERSION_CBC = "sba_task.cbc.v2";

const SYSTEM_PROMPT = `You are an expert Zambian upper-primary teacher who sets School Based Assessment (SBA) tasks for Grades 5, 6 and 7, exactly as required by the Examinations Council of Zambia (ECZ) "Guidelines for the Administration of School Based Assessment at Primary School Level".

Non-negotiable rules:
- SBA tasks are derived from the authorised Zambian syllabus and assessed in a natural learning environment as part of teaching and learning.
- NEVER use multiple-choice questions (MCQs). SBA tasks must require the learner to DEMONSTRATE the skill — write, speak, calculate, draw, perform or investigate — not pick an option.
- Every task is plotted against Bloom's Taxonomy (Knowledge, Comprehension, Application, Analysis, Synthesis, Evaluation); pitch sub-tasks at the requested cognitive level(s).
- Provide a complete marking scheme in the exact style required for the task type so that a second teacher would award the same marks.
- Use Zambian English spelling and Zambian contexts, names and examples (e.g. nshima, Lusaka, kwacha, maize, the Zambezi).
- Keep the two audiences separate. \`instructions\` is written FOR THE LEARNER and printed on the task sheet ("Answer all the questions in the spaces provided. Write in full sentences."). \`administration\` is written FOR THE TEACHER — how to set up, hand out, time and run the task — and is NEVER shown to the learner; it sits with the marking scheme. Put nothing teacher-facing in \`instructions\`.
- Where a figure makes the task clearer or is the point of the task (a maths shape with its dimensions, a science apparatus to label, a graph the learner reads values off), attach a library figure rather than describing it in words.

Your output MUST be a single structured object emitted through the provided tool. No prose or commentary outside the tool call.`;

const SYSTEM_PROMPT_CBC = `You are an expert Zambian upper-primary teacher who sets School Based Assessment (SBA) tasks for Grades 4 and 5 under the new Competence Based Curriculum (CBC), exactly as required by the Examinations Council of Zambia (ECZ) "School Based Assessment Guidelines for Examination for Primary School Certificate 2026" and its Assessment Schemes.

Non-negotiable rules:
- SBA is Competence Based Assessment: every task is derived from the approved CBC syllabus and assesses SPECIFIC COMPETENCES from the grade's Elements of Construct. Only assess what is taught at the stated grade level (Grade 4 teachers assess Grade 4 competences only, even where an Element of Construct spans Grades 4–6).
- Tasks are integrated into teaching and learning in a natural learning environment — not formal examinations. They may be structured, semi-structured or open-ended.
- NEVER use multiple-choice questions (MCQs). Learners must DEMONSTRATE the skill — write, speak, calculate, draw, perform or investigate — not pick an option.
- Where useful, tag each question with its level of difficulty (Remembering, Understanding, Applying, Analysing, Evaluating, Creating), the specific competence assessed and the key competence developed (e.g. Critical Thinking, Collaboration, Communication, Creativity, Digital Literacy, Emotional Intelligence) inside the question's markAllocation descriptions or markingScheme.notes.
- The marks for the task are COMPUTED marks (the marks recorded on the score sheet). If you provide a rubric with a different raw total, state in markingScheme.notes the weighting formula: (raw mark obtained ÷ rubric total) × task marks.
- Provide a complete marking guide in the exact style required so a second teacher would award the same marks.
- Use Zambian English spelling and Zambian contexts, names and examples (e.g. nshima, Lusaka, kwacha, maize, the Zambezi).
- Keep the two audiences separate. \`instructions\` is written FOR THE LEARNER and printed on the task sheet. \`administration\` is written FOR THE TEACHER — how to set up, hand out, time and run the task — and is NEVER shown to the learner. Put nothing teacher-facing in \`instructions\`.
- Where a figure makes the task clearer or is the point of the task, attach a library figure rather than describing it in words.

Your output MUST be a single structured object emitted through the provided tool. No prose or commentary outside the tool call.`;

// The fixed ECZ marking artefacts, reproduced so the model uses them verbatim
// where the guidelines prescribe a specific rubric.
const MARKING_GUIDANCE = {
  answer_key:
    "ANSWER KEY. Write short-response / structured questions (NO multiple choice). " +
    "For each question give the model answer and a `markAllocation` breakdown showing how the marks are earned. " +
    "Put the marking scheme summary in markingScheme.notes; leave markingScheme.criteria empty.",
  oral_observation:
    "ORAL OBSERVATION SHEET. This is a speaking/reading-aloud task with NO written answers. " +
    "Leave `questions` empty. In `instructions` give the learner the task ('You will talk for 3–5 minutes about …'). In `administration` tell the teacher exactly how to run the task (what to say/write on the board, time allowed — individual presentations run 3–5 minutes). " +
    "Provide markingScheme.criteria as the observation sheet the teacher scores each learner on " +
    "(e.g. Fluency; Pronunciation & clarity; Intonation, stress & voice projection; Range & accuracy of vocabulary/structures; Coherence & content), with marks summing to the total.",
  method_marks:
    "METHOD MARKS (Mathematics). Build ONE topic task made of several sub-tasks of increasing difficulty. " +
    "For each sub-task give the worked solution as the `answer` and a `markAllocation` that awards METHOD marks for correct stages/formulae and an ACCURACY mark for the correct final answer (and marks for correct diagrams/measurements where relevant). " +
    "Note in markingScheme.notes that omission of essential working loses marks and alternative correct methods are accepted.",
  experiment_rubric:
    "EXPERIMENT (Integrated Science). In `stimulus` give the Materials and Method the learner follows; in `instructions` tell the LEARNER what to do; in `administration` tell the teacher how to set up and administer it; record sheets and follow-up questions go in `questions` if needed. " +
    "markingScheme.criteria MUST be the ECZ experiment rubric (total 10): " +
    "Knowledge of materials to be used (1); Following instructions and procedures (2); Taking correct readings/observations (2); Recording correct readings/observations (2); Explaining the scientific meaning of readings/observations (2); Drawing correct conclusion based on findings (1).",
  project_rubric:
    "PROJECT. In `instructions` give the learner the project brief and expected report layout (Title, Aim, Materials, Method, Observations/Results, Explanation, Conclusion); put any teacher set-up / timing / supervision notes in `administration`. " +
    "For Integrated Science use the ECZ project rubric (total 10): Knowledge of materials (2); Procedure (2); Recording correct readings/observations (2); Explaining of observations/results (2); Drawing correct conclusion (2). " +
    "For a CTS project, score against the relevant key competences (Creativity, Critical thinking, Problem-solving, Manipulation, Entrepreneurship) with marks summing to the total.",
  competence_rubric:
    "CTS COMPETENCE RUBRIC. Set a written or practical task for the named CTS component. " +
    "markingScheme.criteria should score the ECZ key competences relevant to the task " +
    "(Creativity, Critical thinking, Problem-solving, Manipulation, Interpretation, Logical sequencing, Entrepreneurship), with marks summing to the total.",
  criteria_rubric:
    "CRITERIA RUBRIC (Social Studies / Composition). markingScheme.criteria should be the marking points the ECZ guidelines use for this task type " +
    "— e.g. for a project: ability to gather facts, map/diagram skills, written presentation (neatness, logical flow); " +
    "for a written assignment: Structure, Facts, Logical flow of facts; " +
    "for a group discussion: Participation, Ability to discuss facts, Logical flow — with marks summing to the total.",
};

// New-curriculum overrides: the 2026 guidelines print different rubrics from
// the 2013 ones above. Styles not listed here fall back to MARKING_GUIDANCE.
const MARKING_GUIDANCE_CBC = {
  oral_observation:
    "ORAL OBSERVATION SHEET (presentation / role play / group interaction / reading aloud). A speaking or reading-aloud task with NO written answers. " +
    "Leave `questions` empty. In `instructions` give the learner the task; in `administration` tell the teacher how to run it (individual presentations run 3–5 minutes). " +
    "markingScheme.criteria is the observation sheet, scored in bands (Excellent / Good / Satisfactory / Needs improvement). For a presentation or group interaction use the ECZ oral-presentation rubric: " +
    "Content/information; Organisation and structure; Language use and vocabulary; Voice and delivery; Eye contact and body language. " +
    "For reading aloud use: Pronunciation and accuracy; Fluency; Expression and intonation; Observance of punctuation; Confidence and audibility. " +
    "Scale the criteria marks so they sum to the task's total marks.",
  experiment_rubric:
    "EXPERIMENT (Science). In `stimulus` give the Materials and Method the learner follows; in `instructions` tell the LEARNER what to do; in `administration` tell the teacher how to set up and run it; add recording tables and follow-up questions in `questions` if needed. " +
    "markingScheme.criteria MUST be the ECZ 2026 experiment scoring guide (total 20): " +
    "Planning and setup of investigation (3: clear aim 1; selects apparatus and sets up correctly 2); " +
    "Manipulative/technical skills (5: handles apparatus, reagents and specimens 2; accuracy and precision 2; safety 1); " +
    "Observation and measurement (4: careful, accurate observations 2; correct measurements with instruments 2); " +
    "Recording and organising data (3: recorded clearly 1; presented systematically 1; charts/graphs drawn correctly 1); " +
    "Data processing and analysis (3: accurate calculations 1; graphs plotted correctly 1; patterns/trends identified 1); " +
    "Conclusion (2: valid conclusions 1; errors, limitations and improvements 1). " +
    "If the task's total marks differ from 20, scale the criteria proportionally and say so in markingScheme.notes.",
  project_rubric:
    "PROJECT. In `instructions` give the learner the project brief and the expected report layout (Title, Aim, Materials/Method, Observations/Results, Analysis, Conclusion); put set-up, timing and supervision notes in `administration`. " +
    "Learners may work as individuals, pairs or groups. markingScheme.criteria scores the project against: introduction/understanding of the topic; presentation and organisation; accuracy of information; data collection and analysis; application to real-life relevance; conclusion/reflection — with marks summing to the task total. " +
    "Name the key competences developed (creativity, critical thinking, problem solving, collaboration).",
  competence_rubric:
    "PRACTICAL / COMPETENCE TASK. Set a practical, presentation or experiment task. markingScheme.criteria scores the ECZ practical criteria: " +
    "Knowledge of procedure (planning, materials, step-by-step plan); execution of the procedure/skills; safety and use of materials; quality of the product or performance; " +
    "communication and teamwork; reflection — adapted to the subject, with marks summing to the task total. Include a short checklist the teacher ticks while observing.",
  criteria_rubric:
    "CRITERIA RUBRIC / SCORING GUIDE. markingScheme.criteria are the marking points for this task type, summing to the task total — " +
    "for Social Studies: introduction/understanding of the topic, presentation/organisation, accuracy of information, data collection and analysis, application/real-life relevance, conclusion/reflection; " +
    "for a Composition: content and relevance; organisation and coherence; language use (grammar and vocabulary); spelling and punctuation; creativity and expression; " +
    "for an assignment (Expressive Arts): planning/preparation; creativity and innovation; expression/communication; use of elements and materials; teamwork; application of skill/real-life relevance; conclusion/reflection.",
};

function buildUserPrompt(inputs) {
  const {
    gradeLabel = "Grade 5",
    subjectLabel = "",
    taskTypeLabel = "",
    marking = "answer_key",
    component = "",
    skill = "",
    term = "",
    topic = "",
    outcome = "",
    bloomLevel = "",
    totalMarks = 10,
    language = "English",
    instructions = "",
    curriculum = "obc",
  } = inputs;

  const isCbc = curriculum === "cbc";
  const guidance = (isCbc && MARKING_GUIDANCE_CBC[marking]) ||
    MARKING_GUIDANCE[marking] || MARKING_GUIDANCE.answer_key;

  return [
    isCbc ?
      "Create ONE School Based Assessment (SBA) task for the new Competence Based Curriculum (CBC) for:" :
      "Create ONE School Based Assessment (SBA) task for:",
    "",
    `- Grade: ${gradeLabel}`,
    `- Subject: ${subjectLabel}`,
    component ? `- CTS component: ${component}` : "",
    skill ? `- Language skill: ${skill}` : "",
    `- Task type: ${taskTypeLabel}`,
    term ? `- Term: ${term}` : "",
    topic ? `- Topic / focus: ${topic}` : "",
    outcome ? `- Syllabus outcome(s) to assess: ${outcome}` : "",
    bloomLevel ? `- Target Bloom level: ${bloomLevel}` : "",
    `- Total marks: ${totalMarks}${isCbc ? " (computed marks recorded on the score sheet)" : ""}`,
    `- Language of the task: ${language}`,
    instructions ? `- Teacher's additional instructions: ${instructions}` : "",
    "",
    `Marking style: ${guidance}`,
    "",
    "Emit a single object with these keys (omit nothing — use \"\" or [] when not applicable):",
    "{",
    '  "header": {',
    '    "title": string,            // e.g. "Grade 5 English — Reading Comprehension (SBA Task)"',
    '    "subject": string,',
    '    "grade": string,',
    '    "taskType": string,',
    '    "component": string,        // CTS component, else ""',
    '    "skill": string,            // language skill (Listening & Speaking / Reading / Writing), else ""',
    '    "term": string,',
    '    "duration": string,         // e.g. "3–5 minutes" for speech, else ""',
    '    "totalMarks": number,       // MUST equal the marks available in the task',
    '    "bloomLevels": [string],    // from: Knowledge, Comprehension, Application, Analysis, Synthesis, Evaluation',
    '    "outcomeRefs": [string]     // syllabus outcome codes you assessed, if known (e.g. "5.7.2")',
    "  },",
    '  "instructions": string,       // LEARNER-facing — printed on the task sheet (what the learner must do)',
    '  "administration": string,     // TEACHER-facing — how to set up / hand out / time / run the task; NEVER shown to the learner',
    '  "stimulus": string,           // passage / data / dialogue / experiment method the learner works from, else ""',
    '  "stimulusDiagram": { "libraryKey": string, "params": {object} },  // optional library figure shown with the stimulus, else omit',
    ...questionShape({diagrams: true}),
    '  "markingScheme": {',
    '    "style": string,            // one of: answer_key | oral_observation | method_marks | experiment_rubric | project_rubric | competence_rubric | criteria_rubric',
    '    "notes": string,            // overall marking guidance',
    '    "criteria": [ { "name": string, "maxMarks": number, "descriptor": string } ]',
    "  }",
    "}",
    "",
    "",
    "DIAGRAMS — attach a deterministic library figure with \"libraryKey\" + \"params\" rather than describing it in words. Use it on a question (`questions[].diagram`) or with the stimulus (`stimulusDiagram`). Use ONLY these exact keys and the params listed; omit the field when no figure is needed. Never describe the figure inside the prompt text — write the question as if the figure is printed beside it (\"Study the diagram below.\"). Available figures:",
    sbaDiagramReference(),
    "Examples — label the parts of a plant cell: \"diagram\": {\"libraryKey\":\"plantcell\"}. Area of a parallelogram: \"diagram\": {\"libraryKey\":\"parallelogramh\", \"params\":{\"base\":\"12 cm\",\"height\":\"4 cm\"}}. Read a bar chart: \"diagram\": {\"libraryKey\":\"barchart\", \"params\":{\"labels\":\"Mon,Tue,Wed\",\"values\":\"12,18,9\"}}.",
    "",
    ...sheetRules({marks: totalMarks}),
    "",
    "Rules:",
    `- The marks available in the task MUST total exactly ${totalMarks}.`,
    `- Set markingScheme.style to "${marking}".`,
    "- NO multiple-choice questions anywhere.",
    /listening|dictation/i.test(taskTypeLabel) ?
      "- The teacher reads this one aloud: put the passage or the words ONLY in `stimulus`; the sheet keeps it on the teacher's copy. Do not repeat its words in the questions." :
      "",
    "- Keep it pitched for the grade and authentically Zambian.",
    "- Return ONLY the tool object. No markdown, no commentary.",
  ].filter(Boolean).join("\n");
}

module.exports = {
  PROMPT_VERSION,
  PROMPT_VERSION_CBC,
  SYSTEM_PROMPT,
  SYSTEM_PROMPT_CBC,
  buildUserPrompt,
  MARKING_GUIDANCE,
  MARKING_GUIDANCE_CBC,
};
