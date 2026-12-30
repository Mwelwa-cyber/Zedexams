/**
 * How an SBA question must be written so it prints as one standard sheet.
 *
 * Both SBA prompts (Grades 4–7 and Forms 2–3) carry these lines word for word.
 * They ask for the parts of a question as data, never as text to be guessed at:
 * a table typed with dashes, a "(b)" lost in a sentence or an answer left on the
 * learner's sheet all came from asking for one block of prose.
 * `functions/shared/sba/sbaSheetCore.js` reads and checks what comes back.
 */

/** The `questions` entry of the output shape. `diagrams` adds the figure key. */
function questionShape({diagrams = false} = {}) {
  return [
    '  "questions": [',
    '    { "number": number,',
    '      "section": string,        // "" or a section heading that starts at this question, e.g. "Section A: Spelling"',
    '      "prompt": string,         // the question. When it has parts: ONLY the words that come before part (a)',
    '      "marks": number,          // when it has parts: the sum of the marks of the parts',
    '      "parts": [ { "prompt": string, "marks": number, "answer": string, "answerSpace": string,',
    '                   "markAllocation": [ { "description": string, "marks": number } ] } ],   // (a), (b), (c) in order; [] when there are none',
    '      "table": { "headers": [string], "rows": [[string]] },   // a table printed with the question; "" for every cell the learner fills in; else omit',
    ...(diagrams ? [
      '      "diagram": { "libraryKey": string, "params": {object} },  // a library figure printed with this question; else omit',
    ] : []),
    '      "answerSpace": string,    // room to answer on the sheet: "lines" | "working" | "drawing" | "none" ("none" when the table, the blanks or the figure is the room)',
    '      "answer": string,         // the model answer, for the teacher; "" when the parts carry their own answers',
    '      "markAllocation": [ { "description": string, "marks": number } ] }',
    "  ],",
  ];
}

/** The rules under the shape. `marks` is the total the task must reach. */
function sheetRules({marks}) {
  return [
    "How the sheet is printed (every learner gets this sheet, so these are strict):",
    "- `instructions`, `stimulus`, every `prompt`, every `table` and every figure are printed on the LEARNER'S sheet. Never put an answer, a worked result, a marking point or a filled-in example there, and never state in one question the answer to another.",
    "- `answer`, `markAllocation`, `markingScheme` and `administration` are printed only on the TEACHER'S copy.",
    "- Every question the instructions speak of must be in `questions`. Do not write \"answer all ten questions\" unless there are ten.",
    "- Write (a), (b), (c) as `parts`, never inside the prompt. Do not write the letters, the question number, the marks or \"[2 marks]\" in any text; the sheet prints them.",
    "- Do not type answer lines, dots or \"Answer: ____\" under a question. Use `answerSpace`. Use ____ only for a gap inside a sentence the learner completes.",
    "- Write tables only as `table`, never with | or dashes in the text. When learners complete a table, leave the cells they fill in as \"\"; give the finished table in words in `answer`.",
    "- Never mention a picture, diagram, graph, map or chart unless this task carries it. Never ask learners to use an empty chart.",
    "- A figure never prints the answer. For \"name the parts\" use a drawing with labels \"off\" and ask about its NUMBERS (\"Name the parts numbered 1 to 6\"), in the order the figure list gives. Never use a flowchart, or a figure that prints its names, for a question that asks for those names.",
    "- The marks in a question's markAllocation add up to that question's marks, and in a part's to that part's marks. \"1 mark each, 6 parts\" is written as marks: 6.",
    `- When the task has questions, their marks add up to exactly ${marks}. When markingScheme.criteria carries the marks instead, the criteria add up to exactly ${marks} and every question's marks is 0.`,
    "- Every mark is earned by something the learner is asked for. A table is worth the same number of marks for each cell the learner fills in (6 empty cells: 6 or 12 marks, never 8). Never give bonus marks, and never give marks for neatness, vocabulary or effort that the question does not ask for.",
    "- Add the marks up before you answer, and change them until they are right.",
  ];
}

/** The second request, when the first sheet has faults. */
function repairPrompt(userPrompt, draft, faults) {
  return [
    userPrompt,
    "",
    "You have already written this task, but the sheet has faults:",
    faults,
    "",
    "Your task:",
    JSON.stringify(draft),
    "",
    "Emit the WHOLE task again with every fault put right. Keep the questions that are sound as they are. Check the marks again after your changes.",
  ].join("\n");
}

module.exports = {questionShape, sheetRules, repairPrompt};
