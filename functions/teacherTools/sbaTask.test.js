/**
 * Node tests for the SBA task generator's pure pieces: the output schema
 * validator (sbaTaskSchema) and the server taxonomy resolver (sbaTaxonomy).
 *
 * Run: node functions/teacherTools/sbaTask.test.js
 */

const assert = require("node:assert");
const {validateSbaTask, settleMarks} = require("./sbaTaskSchema");
const {
  resolveSbaTaskMeta, isSbaSubject, isSbaGrade, ctsComponentToKbSubject,
  CBC_TASK_META, CBC_SUBJECT_LABELS, normalizeCurriculum, subjectLabelFor,
  gradeLabelFor, cbcSubjectToKbSubject, CBC_ALLOWED_MARKS, cbcScheduleMarks,
} = require("./sbaTaxonomy");
const {buildUserPrompt, SYSTEM_PROMPT_CBC} = require("./sbaTaskPrompt");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`  ok  ${name}`);
}

console.log("sbaTaxonomy — resolveSbaTaskMeta");
{
  const m = resolveSbaTaskMeta("english", "reading_comprehension");
  ok("english reading_comprehension → answer_key", m && m.marking === "answer_key");
  ok("english reading_comprehension → 10 marks", m.defaultMarks === 10);
  ok("english reading_comprehension → Reading skill", m.skill === "Reading");

  const speech = resolveSbaTaskMeta("english", "prepared_speech");
  ok("prepared_speech → oral_observation", speech.marking === "oral_observation");

  const maths = resolveSbaTaskMeta("mathematics", "topic_task");
  ok("maths topic_task → method_marks, 20", maths.marking === "method_marks" && maths.defaultMarks === 20);

  const expt = resolveSbaTaskMeta("integrated_science", "experiment");
  ok("science experiment → experiment_rubric", expt.marking === "experiment_rubric");

  const ctsProj = resolveSbaTaskMeta("creative_and_technology_studies", "project");
  ok("cts project → needsComponent + 20", ctsProj.needsComponent === true && ctsProj.defaultMarks === 20);

  const social = resolveSbaTaskMeta("social_studies", "group_discussion");
  ok("social group_discussion → criteria_rubric", social.marking === "criteria_rubric");

  ok("zambian shares english catalogue", resolveSbaTaskMeta("zambian_language", "dictation").marking === "answer_key");
  ok("unknown task → null", resolveSbaTaskMeta("english", "multiple_choice") === null);
  ok("unknown subject → null", resolveSbaTaskMeta("biology", "topic_task") === null);
}

console.log("sbaTaxonomy — grade/subject guards");
{
  ok("G5 is an SBA grade", isSbaGrade("G5"));
  ok("G4 is not an SBA grade", !isSbaGrade("G4"));
  ok("english is an SBA subject", isSbaSubject("english"));
  ok("history is not an SBA subject", !isSbaSubject("history"));
}

console.log("sbaTaxonomy — CTS component → 2013 KB subject");
{
  // The 2013 OBC names the technical strand "Design & Technology".
  ok("technology_studies → design_and_technology",
    ctsComponentToKbSubject("technology_studies") === "design_and_technology");
  ok("home_economics maps 1:1", ctsComponentToKbSubject("home_economics") === "home_economics");
  ok("expressive_arts maps 1:1", ctsComponentToKbSubject("expressive_arts") === "expressive_arts");
}

console.log("sbaTaskSchema — answer-key task validates + totals from questions");
{
  const {ok: valid, value} = validateSbaTask({
    header: {title: "G5 English — Reading Comprehension", taskType: "Reading Comprehension", totalMarks: 99},
    instructions: "Learners read the passage and answer.",
    stimulus: "The environment refers to all the natural things around us...",
    questions: [
      {number: 1, prompt: "What is the environment?", marks: 5, answer: "All natural things around us.", markAllocation: [{description: "any 2 examples", marks: 5}]},
      {number: 2, prompt: "Name two ways people abuse it.", marks: 5, answer: "Cutting trees; dumping rubbish."},
    ],
    markingScheme: {style: "answer_key", notes: "Accept any valid example.", criteria: []},
  });
  ok("valid", valid);
  ok("totalMarks recomputed from questions (10, not 99)", value.header.totalMarks === 10);
  ok("style preserved", value.markingScheme.style === "answer_key");
  ok("questions kept", value.questions.length === 2);
}

console.log("sbaTaskSchema — oral task (no questions) validates on criteria alone");
{
  const {ok: valid, value} = validateSbaTask({
    header: {title: "G5 English — Prepared Speech", taskType: "Prepared Speech"},
    instructions: "Write the debate motion on the board...",
    questions: [],
    markingScheme: {
      style: "oral_observation",
      notes: "Score each learner as they present.",
      criteria: [
        {name: "Fluency", maxMarks: 3, descriptor: "Speaks smoothly."},
        {name: "Pronunciation", maxMarks: 3, descriptor: "Clear sounds."},
        {name: "Content & coherence", maxMarks: 4, descriptor: "Ideas in order."},
      ],
    },
  });
  ok("valid with criteria only", valid);
  ok("total from criteria = 10", value.header.totalMarks === 10);
}

console.log("sbaTaskSchema — rubric weighted to the computed task marks (new curriculum)");
{
  const rubric = [
    {name: "Content", maxMarks: 10, descriptor: "d"},
    {name: "Delivery", maxMarks: 10, descriptor: "d"},
  ];
  const task = (header) => validateSbaTask({
    header: {title: "Oral", taskType: "presentation", ...header},
    questions: [],
    markingScheme: {style: "oral_observation", criteria: rubric},
  }).value;
  const weighted = task({totalMarks: 5, rubricTotal: 20});
  ok("computed marks stay the headline total", weighted.header.totalMarks === 5);
  ok("the raw rubric total is preserved", weighted.header.rubricTotal === 20);
  const plain = task({totalMarks: 5});
  ok("without a recorded rubric total the old rule still applies", plain.header.totalMarks === 20 && plain.header.rubricTotal === undefined);
  const same = task({totalMarks: 20, rubricTotal: 20});
  ok("no rubricTotal noise when they already agree", same.header.totalMarks === 20 && same.header.rubricTotal === undefined);
}

console.log("sbaTaskSchema — rejects an empty task");
{
  const {ok: valid, errors} = validateSbaTask({
    header: {title: "Empty", taskType: "x"},
    questions: [],
    markingScheme: {style: "answer_key", criteria: []},
  });
  ok("invalid", !valid);
  ok("explains why", errors.some((e) => /questions or marking criteria/.test(e)));
}

console.log("sbaTaskSchema — unknown marking style falls back to answer_key");
{
  const {value} = validateSbaTask({
    header: {title: "T", taskType: "t"},
    questions: [{number: 1, prompt: "Q", marks: 2, answer: "A"}],
    markingScheme: {style: "nonsense", criteria: []},
  });
  ok("style normalised", value.markingScheme.style === "answer_key");
}

console.log("sbaTaskSchema — school name, learner vs teacher instructions, diagrams");
{
  const {ok: valid, value} = validateSbaTask({
    header: {
      title: "G5 Science — The Heart",
      taskType: "Experiment",
      schoolName: "Kamwala Primary School",
    },
    instructions: "Answer all the questions in the spaces provided.",
    administration: "Hand out one sheet per learner. Allow 40 minutes.",
    stimulus: "Study the diagram of the heart.",
    stimulusDiagram: {libraryKey: "animalcell", params: {cap: "Cell"}},
    questions: [
      {
        number: 1,
        prompt: "Label the parts of the cell shown.",
        marks: 10,
        answer: "Nucleus; membrane.",
        diagram: {libraryKey: "plantcell", params: {cap: "Plant cell"}},
      },
    ],
    markingScheme: {style: "experiment_rubric", criteria: []},
  });
  ok("valid", valid);
  ok("schoolName kept on header", value.header.schoolName === "Kamwala Primary School");
  ok("learner instructions kept", /spaces provided/.test(value.instructions));
  ok("teacher administration kept separately", /40 minutes/.test(value.administration));
  ok("question diagram kept (allowlisted key)", value.questions[0].diagram.libraryKey === "plantcell");
  ok("stimulus diagram kept", value.stimulusDiagram.libraryKey === "animalcell");
}

console.log("sbaTaskSchema — off-allowlist diagram keys are dropped");
{
  const {value} = validateSbaTask({
    header: {title: "T", taskType: "t"},
    instructions: "Do the task.",
    stimulusDiagram: {libraryKey: "death_star"},
    questions: [{number: 1, prompt: "Q", marks: 2, answer: "A", diagram: {libraryKey: "not_a_real_key"}}],
    markingScheme: {style: "answer_key", criteria: []},
  });
  ok("bad question diagram dropped", value.questions[0].diagram === undefined);
  ok("bad stimulus diagram dropped", value.stimulusDiagram === undefined);
}

console.log("sbaTaxonomy — new curriculum (2023 CBC, Grades 4–5)");
{
  ok("curriculum defaults to the old one", normalizeCurriculum(undefined) === "obc" && normalizeCurriculum("x") === "obc");
  ok("cbc recognised", normalizeCurriculum("cbc") === "cbc");
  ok("cbc grades are G4 and G5 only", isSbaGrade("G4", "cbc") && isSbaGrade("G5", "cbc") && !isSbaGrade("G6", "cbc") && !isSbaGrade("G7", "cbc"));
  ok("old grades unchanged (G7 ok, G4 not)", isSbaGrade("G7") && !isSbaGrade("G4"));
  ok("cbc subjects split CTS", isSbaSubject("technology_studies", "cbc") && isSbaSubject("home_economics", "cbc") && isSbaSubject("expressive_arts", "cbc") && !isSbaSubject("creative_and_technology_studies", "cbc"));
  ok("old subjects unchanged", isSbaSubject("creative_and_technology_studies") && !isSbaSubject("science"));
  ok("cbc science experiment → experiment_rubric, 20", (() => {
    const m = resolveSbaTaskMeta("science", "experiment", "cbc");
    return m && m.marking === "experiment_rubric" && m.defaultMarks === 20;
  })());
  ok("cbc english presentation → oral_observation", resolveSbaTaskMeta("english", "presentation", "cbc").marking === "oral_observation");
  ok("cbc tasks never need a CTS component", Object.keys(CBC_SUBJECT_LABELS).every((subj) => Object.keys(CBC_TASK_META[subj]).every((t) => resolveSbaTaskMeta(subj, t, "cbc").needsComponent === false)));
  ok("old task types are not valid in cbc", resolveSbaTaskMeta("english", "prepared_speech", "cbc") === null);
  ok("labels per curriculum", subjectLabelFor("science", "cbc") === "Science" && gradeLabelFor("G4", "cbc") === "Grade 4" && subjectLabelFor("integrated_science") === "Integrated Science");
  ok("cbc science grounds on the integrated_science KB subject", cbcSubjectToKbSubject("science") === "integrated_science" && cbcSubjectToKbSubject("english") === "english");
  ok("allowed marks mirror the schedule", CBC_ALLOWED_MARKS.mathematics.assignment.join() === "20,10" && CBC_ALLOWED_MARKS.science.class_test.join() === "10" && !CBC_ALLOWED_MARKS.technology_studies.presentation.includes(100));
  ok("every cbc task type has allowed marks", Object.keys(CBC_TASK_META).every((subj) => Object.keys(CBC_TASK_META[subj]).every((t) => CBC_ALLOWED_MARKS[subj][t] && CBC_ALLOWED_MARKS[subj][t].length > 0)));
  ok("grade schedule: Grade 4 Maths has no project, Grade 5 does", cbcScheduleMarks("G4", "mathematics", "project") === null && cbcScheduleMarks("G5", "mathematics", "project").join() === "20");
  ok("grade schedule: marks come from that grade only", cbcScheduleMarks("G4", "science", "class_test") !== null && cbcScheduleMarks("G9", "english", "composition") === null);
  ok("grade schedule is a subset of the all-grade marks", ["G4", "G5"].every((g) => Object.keys(CBC_TASK_META).every((subj) => Object.keys(CBC_TASK_META[subj]).every((t) => { const m = cbcScheduleMarks(g, subj, t); return m === null || m.every((x) => CBC_ALLOWED_MARKS[subj][t].includes(x)); }))));
  const p = buildUserPrompt({curriculum: "cbc", marking: "experiment_rubric", totalMarks: 20, gradeLabel: "Grade 4", subjectLabel: "Science", taskTypeLabel: "Experiment"});
  ok("cbc prompt names the new curriculum and the 20-mark experiment guide", /Competence Based Curriculum/.test(p) && /total 20/.test(p));
  ok("cbc system prompt is Grades 4 and 5", /Grades 4 and 5/.test(SYSTEM_PROMPT_CBC) && /NEVER use multiple-choice/.test(SYSTEM_PROMPT_CBC));
  ok("old prompt keeps the 10-mark experiment rubric", /total 10/.test(buildUserPrompt({marking: "experiment_rubric", totalMarks: 10})));
}

console.log("sbaTaskSchema — parts, tables and room to answer");
{
  const {value} = validateSbaTask({
    header: {title: "T", taskType: "t"},
    questions: [{
      number: 1, section: "Section A: Food", prompt: "Chanda eats lunch.", marks: 9,
      parts: [
        {prompt: "(a) Where does digestion begin?", marks: 1, answer: "The mouth", answerSpace: "lines"},
        {prompt: "Complete the table.", marks: 2, answer: "liver", answerSpace: "none", table: {headers: ["Job", "Organ"], rows: [["Makes bile", ""]]}},
      ],
    }],
    markingScheme: {style: "answer_key"},
  });
  const [q] = value.questions;
  ok("parts kept, letters stripped", q.parts.length === 2 && q.parts[0].prompt === "Where does digestion begin?");
  ok("marks follow the parts (3, not 9)", q.marks === 3 && value.header.totalMarks === 3);
  ok("no array inside an array, which the database refuses",
      q.parts[1].table.rows.every((r) => !Array.isArray(r) && Array.isArray(r.cells)));
  ok("plain text still carries the parts and the table",
      /\(a\) Where does digestion begin\? \[1\]/.test(q.prompt) && /\| Makes bile \| ______ \|/.test(q.prompt));
  ok("plain answers name their parts", q.answer === "(a) The mouth\n(b) liver");
  ok("section kept", q.section === "Section A: Food");
}

console.log("sbaTaskSchema — a question given with only one part");
{
  const [q] = validateSbaTask({
    header: {title: "T", taskType: "t"},
    questions: [{
      number: 5, prompt: "Mwape had K20. He spent K14.50.", marks: 1,
      parts: [{prompt: "(a) What change did he get?", marks: 1, answer: "K5.50", answerSpace: "working"}],
    }],
    markingScheme: {style: "answer_key"},
  }).value.questions;
  ok("what it asks stays on the sheet", q.prompt === "Mwape had K20. He spent K14.50. What change did he get?" && !q.parts);
  ok("with its answer, marks and room to work", q.answer === "K5.50" && q.marks === 1 && q.answerSpace === "working");
}

console.log("sbaTaskSchema — settleMarks");
{
  const make = (qMarks) => validateSbaTask({
    header: {title: "Experiment", taskType: "experiment"},
    questions: [{number: 1, prompt: "Record what you see.", marks: qMarks, answer: "a"}],
    markingScheme: {style: "experiment_rubric", criteria: [{name: "Method", maxMarks: 10}]},
  }).value;
  const byRubric = settleMarks(make(4), 10);
  ok("a rubric that adds up carries the marks", byRubric.header.totalMarks === 10 && byRubric.questions[0].marks === 0);
  const byQuestions = settleMarks(make(10), 10);
  ok("questions that add up keep theirs", byQuestions.questions[0].marks === 10);
}

console.log("SBA prompts — the sheet rules reach both");
{
  const p = buildUserPrompt({totalMarks: 12, taskTypeLabel: "Listening Comprehension"});
  ok("asks for parts, tables and room to answer", /"parts"/.test(p) && /"table"/.test(p) && /"answerSpace"/.test(p));
  ok("bars answers from the learner's sheet", /Never put an answer/.test(p));
  ok("never offers the empty T-chart", !/tchart/.test(p));
  ok("a passage read aloud stays with the teacher", /reads this one aloud/.test(p));
}

console.log(`\n✓ sbaTask — all ${passed} assertions passed.`);
