/**
 * Server-side SBA taxonomy — the subset the generator runner needs to resolve
 * a (subject, grade, taskType) request into prompt labels, the marking style
 * and default marks.
 *
 * Mirrors src/config/sba.js (client). They must stay in sync — same pattern as
 * curriculum.js (client) vs cbcKnowledge.js (server). Dependency-free so the
 * functions test suite can exercise it directly.
 */

const SUBJECT_LABELS = {
  english: "English Language",
  zambian_language: "Zambian Languages",
  mathematics: "Mathematics",
  integrated_science: "Integrated Science",
  creative_and_technology_studies: "Creative & Technology Studies",
  social_studies: "Social Studies",
};

const GRADE_LABELS = {G5: "Grade 5", G6: "Grade 6", G7: "Grade 7"};

const CTS_COMPONENT_LABELS = {
  expressive_arts: "Expressive Arts",
  home_economics: "Home Economics",
  technology_studies: "Technology Studies",
};

const TASK_LABELS = {
  prepared_speech: "Prepared Speech",
  unprepared_speech: "Unprepared Speech",
  listening_comprehension: "Listening Comprehension",
  reading_aloud: "Reading Aloud",
  reading_comprehension: "Reading Comprehension",
  skimming_scanning: "Skimming & Scanning",
  interpretation_of_information: "Interpretation of Information",
  sequencing: "Sequencing",
  language_structures: "Language Structures",
  composition: "Composition",
  summary: "Summary",
  dictation: "Dictation",
  punctuation: "Punctuation",
  topic_task: "Topic Task",
  assignment: "Assignment",
  experiment: "Experiment",
  project: "Project",
  theory_test: "Theory Test",
  written: "Written Task",
  practical: "Practical Task",
  class_test: "Class Test",
  group_discussion: "Group Discussion",
  role_play: "Role Play",
  written_assignment: "Written Assignment",
  debate: "Debate",
};

// taskType → { marking, defaultMarks, group/skill, needsComponent }.
// `group` doubles as the language skill for English / Zambian Languages.
const LANGUAGE_TASKS = {
  prepared_speech: {marking: "oral_observation", defaultMarks: 10, skill: "Listening & Speaking"},
  unprepared_speech: {marking: "oral_observation", defaultMarks: 10, skill: "Listening & Speaking"},
  listening_comprehension: {marking: "answer_key", defaultMarks: 10, skill: "Listening & Speaking"},
  reading_aloud: {marking: "oral_observation", defaultMarks: 10, skill: "Reading"},
  reading_comprehension: {marking: "answer_key", defaultMarks: 10, skill: "Reading"},
  skimming_scanning: {marking: "answer_key", defaultMarks: 10, skill: "Reading"},
  interpretation_of_information: {marking: "answer_key", defaultMarks: 10, skill: "Reading"},
  sequencing: {marking: "answer_key", defaultMarks: 10, skill: "Writing"},
  language_structures: {marking: "answer_key", defaultMarks: 10, skill: "Writing"},
  composition: {marking: "criteria_rubric", defaultMarks: 10, skill: "Writing"},
  summary: {marking: "answer_key", defaultMarks: 10, skill: "Writing"},
  dictation: {marking: "answer_key", defaultMarks: 10, skill: "Writing"},
  punctuation: {marking: "answer_key", defaultMarks: 10, skill: "Writing"},
};

const TASK_META = {
  english: LANGUAGE_TASKS,
  zambian_language: LANGUAGE_TASKS,
  mathematics: {
    topic_task: {marking: "method_marks", defaultMarks: 20},
  },
  integrated_science: {
    assignment: {marking: "answer_key", defaultMarks: 10},
    experiment: {marking: "experiment_rubric", defaultMarks: 10},
    project: {marking: "project_rubric", defaultMarks: 10},
    theory_test: {marking: "answer_key", defaultMarks: 20},
  },
  creative_and_technology_studies: {
    written: {marking: "competence_rubric", defaultMarks: 10, needsComponent: true},
    practical: {marking: "competence_rubric", defaultMarks: 15, needsComponent: true},
    project: {marking: "project_rubric", defaultMarks: 20, needsComponent: true},
  },
  social_studies: {
    class_test: {marking: "answer_key", defaultMarks: 20},
    project: {marking: "criteria_rubric", defaultMarks: 20},
    group_discussion: {marking: "criteria_rubric", defaultMarks: 20},
    role_play: {marking: "criteria_rubric", defaultMarks: 20},
    written_assignment: {marking: "criteria_rubric", defaultMarks: 20},
    debate: {marking: "criteria_rubric", defaultMarks: 20},
  },
};

// ── New curriculum (2023 CBC) — Grades 4–5, ECZ 2026 SBA guidelines ─────
// Mirrors src/config/sbaCbc.js. Task types are per-subject; `defaultMarks` is
// the first slot's marks in the schedule (the studio sends the exact `marks`
// for the slot the teacher picked).
const CBC_SUBJECT_LABELS = {
  english: "English Language",
  zambian_language: "Zambian Languages",
  mathematics: "Mathematics",
  science: "Science",
  social_studies: "Social Studies",
  technology_studies: "Technology Studies",
  home_economics: "Home Economics & Hospitality",
  expressive_arts: "Expressive Arts",
};

const CBC_GRADE_LABELS = {G4: "Grade 4", G5: "Grade 5"};

const CBC_TASK_META = {
  english: {
    reading_aloud: {label: "Reading Aloud", marking: "oral_observation", defaultMarks: 5, skill: "Reading"},
    listening_comprehension: {label: "Listening Comprehension", marking: "answer_key", defaultMarks: 5, skill: "Listening & Speaking"},
    structure: {label: "Structure", marking: "answer_key", defaultMarks: 5, skill: "Writing"},
    dictation: {label: "Dictation", marking: "answer_key", defaultMarks: 5, skill: "Writing"},
    presentation: {label: "Presentation", marking: "oral_observation", defaultMarks: 5, skill: "Listening & Speaking"},
    reading_comprehension: {label: "Reading Comprehension", marking: "answer_key", defaultMarks: 5, skill: "Reading"},
    sequencing: {label: "Sequencing", marking: "answer_key", defaultMarks: 5, skill: "Writing"},
    summary: {label: "Summary", marking: "answer_key", defaultMarks: 5, skill: "Writing"},
    composition: {label: "Composition", marking: "criteria_rubric", defaultMarks: 5, skill: "Writing"},
    interpretation_of_information: {label: "Interpretation of Information", marking: "answer_key", defaultMarks: 5, skill: "Reading"},
    group_interaction: {label: "Group Interaction", marking: "oral_observation", defaultMarks: 5, skill: "Listening & Speaking"},
    skimming_scanning: {label: "Skimming & Scanning", marking: "answer_key", defaultMarks: 5, skill: "Reading"},
    project_report: {label: "Project / Report", marking: "criteria_rubric", defaultMarks: 5, skill: "Writing"},
  },
  zambian_language: {
    group_work_debate: {label: "Group Work (Debate)", marking: "oral_observation", defaultMarks: 10, skill: "Listening & Speaking"},
    class_test: {label: "Class Test", marking: "answer_key", defaultMarks: 5, skill: "Writing"},
    role_play: {label: "Role Play", marking: "oral_observation", defaultMarks: 10, skill: "Listening & Speaking"},
    assignment_composition: {label: "Assignment (Composition)", marking: "criteria_rubric", defaultMarks: 5, skill: "Writing"},
    end_of_term_test: {label: "End of Term / Year Test", marking: "answer_key", defaultMarks: 10, skill: "Writing"},
    oral_presentation: {label: "Oral Presentation", marking: "oral_observation", defaultMarks: 10, skill: "Listening & Speaking"},
    project_introduction: {label: "Introduction of Project", marking: "criteria_rubric", defaultMarks: 5, skill: "Writing"},
    homework_composition: {label: "Homework (Composition)", marking: "criteria_rubric", defaultMarks: 5, skill: "Writing"},
    reading_aloud: {label: "Reading Fluency / Reading Aloud", marking: "oral_observation", defaultMarks: 5, skill: "Reading"},
    listening_comprehension: {label: "Listening Comprehension", marking: "answer_key", defaultMarks: 5, skill: "Listening & Speaking"},
    project_development: {label: "Project Development", marking: "criteria_rubric", defaultMarks: 10, skill: "Writing"},
    project_presentation: {label: "Finalisation & Presentation of Project", marking: "criteria_rubric", defaultMarks: 5, skill: "Writing"},
  },
  mathematics: {
    assignment: {label: "Assignment", marking: "method_marks", defaultMarks: 20},
    practical_activity: {label: "Practical Activity", marking: "method_marks", defaultMarks: 20},
    class_activity: {label: "Class Activity", marking: "method_marks", defaultMarks: 10},
    project: {label: "Project", marking: "project_rubric", defaultMarks: 20},
    end_of_year_test: {label: "End of Year Test", marking: "method_marks", defaultMarks: 20},
  },
  science: {
    experiment: {label: "Experiment", marking: "experiment_rubric", defaultMarks: 20},
    class_test: {label: "Class Test", marking: "answer_key", defaultMarks: 10},
    assignment: {label: "Assignment", marking: "answer_key", defaultMarks: 20},
    project: {label: "Project", marking: "project_rubric", defaultMarks: 20},
    end_of_year_test: {label: "End of Year Test", marking: "answer_key", defaultMarks: 20},
  },
  social_studies: {
    group_discussion: {label: "Group Discussion / Debate / Quiz", marking: "criteria_rubric", defaultMarks: 20},
    class_test: {label: "Class / End of Topic Test", marking: "answer_key", defaultMarks: 20},
    role_play: {label: "Role Play / Dramatise", marking: "criteria_rubric", defaultMarks: 20},
    homework_field_trip: {label: "Homework / Field Trip", marking: "criteria_rubric", defaultMarks: 20},
    end_of_month_test: {label: "End of Month Test", marking: "answer_key", defaultMarks: 20},
    presentation: {label: "Presentation (Pair Work)", marking: "criteria_rubric", defaultMarks: 20},
    debate_quiz: {label: "Debate / Quiz", marking: "criteria_rubric", defaultMarks: 20},
    field_trip_project: {label: "Field Trip / Project", marking: "criteria_rubric", defaultMarks: 20},
    homework: {label: "Homework", marking: "criteria_rubric", defaultMarks: 20},
  },
  technology_studies: {
    presentation: {label: "Presentation", marking: "competence_rubric", defaultMarks: 5},
    class_exercise: {label: "Class Exercise", marking: "answer_key", defaultMarks: 5},
    experiment: {label: "Experiment", marking: "competence_rubric", defaultMarks: 5},
    project: {label: "Project", marking: "project_rubric", defaultMarks: 15},
    termly_test: {label: "Termly Test", marking: "answer_key", defaultMarks: 10},
  },
  home_economics: {
    written_assessment: {label: "Written Assessment", marking: "answer_key", defaultMarks: 10},
    practical_assessment: {label: "Practical Assessment", marking: "competence_rubric", defaultMarks: 25},
    project: {label: "Project", marking: "project_rubric", defaultMarks: 20},
  },
  expressive_arts: {
    artwork_activity: {label: "Artwork Activity", marking: "competence_rubric", defaultMarks: 10},
    sports_activity: {label: "Sports Activity", marking: "competence_rubric", defaultMarks: 15},
    class_test: {label: "Class Test", marking: "answer_key", defaultMarks: 15},
    assignment_musical: {label: "Assignment (Musical Activities)", marking: "criteria_rubric", defaultMarks: 20},
    end_of_year_test: {label: "End of Year Test", marking: "answer_key", defaultMarks: 20},
    project_artwork: {label: "Project (Artwork Activities)", marking: "project_rubric", defaultMarks: 20},
    quiz: {label: "Quiz", marking: "answer_key", defaultMarks: 15},
    presentation: {label: "Presentation", marking: "competence_rubric", defaultMarks: 10},
    homework_musical: {label: "Homework (Musical Activities)", marking: "criteria_rubric", defaultMarks: 15},
    assignment_sports: {label: "Assignment (Sports)", marking: "criteria_rubric", defaultMarks: 20},
  },
};

// Marks each task type carries somewhere in the Grade 4–5 schedule (from
// src/config/sbaCbc.js blueprints); a client-sent `marks` must be one of these.
const CBC_ALLOWED_MARKS = {
  english: {
    reading_aloud: [5],
    listening_comprehension: [5],
    structure: [5],
    dictation: [5],
    presentation: [5],
    reading_comprehension: [5],
    sequencing: [5],
    summary: [5],
    composition: [5],
    interpretation_of_information: [5],
    group_interaction: [5],
    skimming_scanning: [5],
    project_report: [5],
  },
  zambian_language: {
    group_work_debate: [10],
    class_test: [5],
    role_play: [10],
    assignment_composition: [5],
    end_of_term_test: [10],
    oral_presentation: [10],
    project_introduction: [5],
    homework_composition: [5],
    reading_aloud: [5],
    listening_comprehension: [5],
    project_development: [10],
    project_presentation: [5],
  },
  mathematics: {
    assignment: [20, 10],
    practical_activity: [20],
    class_activity: [10],
    end_of_year_test: [20],
    project: [20],
  },
  science: {
    experiment: [20],
    class_test: [10],
    assignment: [20],
    end_of_year_test: [20],
    project: [20],
  },
  social_studies: {
    group_discussion: [20],
    class_test: [20],
    role_play: [20],
    homework_field_trip: [20],
    end_of_month_test: [20],
    presentation: [20],
    debate_quiz: [20],
    field_trip_project: [20],
    homework: [20],
  },
  technology_studies: {
    presentation: [5, 10],
    class_exercise: [5],
    experiment: [5, 10],
    project: [15],
    termly_test: [10],
  },
  home_economics: {
    written_assessment: [10],
    practical_assessment: [25],
    project: [20],
  },
  expressive_arts: {
    artwork_activity: [10],
    sports_activity: [15],
    class_test: [15],
    assignment_musical: [20],
    end_of_year_test: [20],
    project_artwork: [20],
    quiz: [15],
    presentation: [10],
    homework_musical: [15],
    assignment_sports: [20],
  },
};

// The same schedule, per grade: which task types a grade actually has and the
// marks each carries there. A task the grade's schedule has no slot for cannot
// be recorded in that grade's tracker, so the generator refuses it. Mirrors
// src/config/sbaCbc.js blueprints (scripts/test-sba-cbc.mjs checks they agree).
const CBC_GRADE_SCHEDULE = {
  G4: {
    english: {
      reading_aloud: [5],
      listening_comprehension: [5],
      structure: [5],
      dictation: [5],
      presentation: [5],
      reading_comprehension: [5],
      sequencing: [5],
      summary: [5],
      composition: [5],
    },
    zambian_language: {
      group_work_debate: [10],
      class_test: [5],
      role_play: [10],
      assignment_composition: [5],
      end_of_term_test: [10],
    },
    mathematics: {
      assignment: [20, 10],
      practical_activity: [20],
      class_activity: [10],
      end_of_year_test: [20],
    },
    science: {
      experiment: [20],
      class_test: [10],
      assignment: [20],
      end_of_year_test: [20],
    },
    social_studies: {
      group_discussion: [20],
      class_test: [20],
      role_play: [20],
      homework_field_trip: [20],
      end_of_month_test: [20],
    },
    technology_studies: {
      presentation: [5, 10],
      class_exercise: [5],
      experiment: [5, 10],
      project: [15],
      termly_test: [10],
    },
    home_economics: {
      written_assessment: [10],
      practical_assessment: [25],
      project: [20],
    },
    expressive_arts: {
      artwork_activity: [10],
      sports_activity: [15],
      class_test: [15],
      assignment_musical: [20],
      end_of_year_test: [20],
      project_artwork: [20],
    },
  },
  G5: {
    english: {
      summary: [5],
      reading_comprehension: [5],
      dictation: [5],
      interpretation_of_information: [5],
      structure: [5],
      group_interaction: [5],
      skimming_scanning: [5],
      presentation: [5],
      project_report: [5],
      composition: [5],
    },
    zambian_language: {
      class_test: [5],
      oral_presentation: [10],
      project_introduction: [5],
      homework_composition: [5],
      reading_aloud: [5],
      listening_comprehension: [5],
      project_development: [10],
      end_of_term_test: [10],
      project_presentation: [5],
    },
    mathematics: {
      class_activity: [10],
      project: [20],
      assignment: [10, 20],
      practical_activity: [20],
      end_of_year_test: [20],
    },
    science: {
      assignment: [20],
      experiment: [20],
      class_test: [10],
      project: [20],
      end_of_year_test: [20],
    },
    social_studies: {
      presentation: [20],
      debate_quiz: [20],
      field_trip_project: [20],
      homework: [20],
      end_of_month_test: [20],
    },
    technology_studies: {
      presentation: [5, 10],
      class_exercise: [5],
      experiment: [5, 10],
      project: [15],
      termly_test: [10],
    },
    home_economics: {
      written_assessment: [10],
      practical_assessment: [25],
      project: [20],
    },
    expressive_arts: {
      quiz: [15],
      presentation: [10],
      homework_musical: [15],
      assignment_sports: [20],
      project_artwork: [20],
      end_of_year_test: [20],
    },
  },
};

/** Marks a CBC task type carries in a grade's schedule, or null if it has no slot. */
function cbcScheduleMarks(grade, subject, taskType) {
  const marks = (((CBC_GRADE_SCHEDULE[grade] || {})[subject] || {})[taskType]);
  return Array.isArray(marks) && marks.length ? marks : null;
}

const CURRICULA = new Set(["obc", "cbc"]);

function normalizeCurriculum(value) {
  return value === "cbc" ? "cbc" : "obc";
}

const BLOOM_LEVELS = new Set([
  "Knowledge", "Comprehension", "Application", "Analysis", "Synthesis", "Evaluation",
]);

function has(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isSbaSubject(subject, curriculum = "obc") {
  return has(normalizeCurriculum(curriculum) === "cbc" ? CBC_SUBJECT_LABELS : SUBJECT_LABELS, subject);
}

function isSbaGrade(grade, curriculum = "obc") {
  return has(normalizeCurriculum(curriculum) === "cbc" ? CBC_GRADE_LABELS : GRADE_LABELS, grade);
}

function subjectLabelFor(subject, curriculum = "obc") {
  return (normalizeCurriculum(curriculum) === "cbc" ? CBC_SUBJECT_LABELS : SUBJECT_LABELS)[subject] || subject;
}

function gradeLabelFor(grade, curriculum = "obc") {
  return (normalizeCurriculum(curriculum) === "cbc" ? CBC_GRADE_LABELS : GRADE_LABELS)[grade] || grade;
}

// The KB subject key that holds a new-curriculum SBA subject's syllabus.
function cbcSubjectToKbSubject(subject) {
  return subject === "science" ? "integrated_science" : subject;
}

/**
 * Resolve the metadata for a (subject, taskType) pair, or null if unknown.
 * @returns {null | {taskType, label, marking, defaultMarks, skill, needsComponent}}
 */
function resolveSbaTaskMeta(subject, taskType, curriculum = "obc") {
  const cbc = normalizeCurriculum(curriculum) === "cbc";
  const bySubject = (cbc ? CBC_TASK_META : TASK_META)[subject];
  if (!bySubject || !has(bySubject, taskType)) return null;
  const meta = bySubject[taskType];
  return {
    taskType,
    label: (cbc ? meta.label : TASK_LABELS[taskType]) || taskType,
    marking: meta.marking,
    defaultMarks: meta.defaultMarks,
    skill: meta.skill || "",
    needsComponent: Boolean(meta.needsComponent),
  };
}

/**
 * Map an SBA CTS component to the KB subject that holds its 2013 OBC syllabus.
 * CTS has no syllabus of its own; the 2013 OBC names the technical strand
 * "Design & Technology" (not "Technology Studies"), while Expressive Arts and
 * Home Economics map 1:1. Used to ground CTS tasks (and feed the studio's
 * topic picker) on the right 2013 syllabus.
 */
function ctsComponentToKbSubject(component) {
  return component === "technology_studies" ? "design_and_technology" : component;
}

module.exports = {
  SUBJECT_LABELS,
  GRADE_LABELS,
  CBC_SUBJECT_LABELS,
  CBC_GRADE_LABELS,
  CBC_TASK_META,
  CBC_ALLOWED_MARKS,
  CBC_GRADE_SCHEDULE,
  cbcScheduleMarks,
  CURRICULA,
  normalizeCurriculum,
  subjectLabelFor,
  gradeLabelFor,
  cbcSubjectToKbSubject,
  CTS_COMPONENT_LABELS,
  TASK_LABELS,
  BLOOM_LEVELS,
  isSbaSubject,
  isSbaGrade,
  resolveSbaTaskMeta,
  ctsComponentToKbSubject,
};
