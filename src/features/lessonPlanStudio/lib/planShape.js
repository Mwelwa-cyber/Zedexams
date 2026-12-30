/**
 * planShape — helpers for reading and writing the Lesson Plan Studio's plan
 * JSON in a single canonical shape, so the manual/AI editor, the on-screen
 * preview (renderPlanHtml) and the Word export (lessonPlanToDocx) all agree.
 *
 * Why this exists: the studio's generated plan can carry stage activities under
 * either field-name family depending on what the model emitted —
 *   - renderPlanHtml reads string fields:  stage.teacher / stage.pupils /
 *     stage.assessment  (+ stage.duration), and
 *   - lessonPlanToDocx (v3) reads array fields: stage.teacherActivities /
 *     stage.learnerActivities / stage.assessmentCriteria (+ durationMinutes).
 * These never agreed, so a plan that rendered on screen could export with empty
 * stage cells (and vice-versa). normalizePlanShape() makes every stage carry
 * BOTH families with the same content, and the editor reads/writes through the
 * same helpers — so an edited plan renders and exports identically.
 *
 * Pure ES module, no React / browser deps, so it is unit-testable under `node`.
 */

/** Coerce a value to a trimmed, non-empty string[] (tolerates strings). */
export function toLines(value) {
  if (Array.isArray(value)) {
    return value.map((x) => String(x == null ? '' : x).trim()).filter(Boolean)
  }
  const text = String(value == null ? '' : value)
  // Text already on separate lines keeps its semicolons: "Draw it; label it" is
  // one step. Only text on a single line uses them to separate steps.
  return text
    .split(/\n/.test(text.trim()) ? /\n/ : /;\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Join a string[] (or string) into a newline-separated string. */
export function linesToText(value) {
  return toLines(value).join('\n')
}

/** Best-effort minutes from a stage's duration ("10 minutes", "10 min", 10). */
export function parseDurationMinutes(stage) {
  if (!stage) return 0
  const n = Number(stage.durationMinutes)
  if (Number.isFinite(n) && n > 0) return Math.round(n)
  const m = String(stage.duration || '').match(/\d+/)
  return m ? Number(m[0]) : 0
}

/**
 * Read a raw stage (either field family) into the canonical editor shape.
 * @returns {{name:string, durationMinutes:number, teacherActivities:string[],
 *   learnerActivities:string[], assessmentCriteria:string[]}}
 */
export function readStage(stage) {
  const s = stage && typeof stage === 'object' ? stage : {}
  return {
    name: String(s.name || '').trim(),
    durationMinutes: parseDurationMinutes(s),
    teacherActivities: toLines(s.teacherActivities != null ? s.teacherActivities : s.teacher),
    learnerActivities: toLines(
      s.learnerActivities != null ? s.learnerActivities :
        (s.pupils != null ? s.pupils : s.learners),
    ),
    assessmentCriteria: toLines(s.assessmentCriteria != null ? s.assessmentCriteria : s.assessment),
  }
}

/**
 * Write a canonical stage back into a plain stage object carrying BOTH field
 * families. Any unrecognised fields on `original` (e.g. the old-curriculum
 * CONTENT / METHODS columns) are preserved.
 */
export function writeStage(canonical, original = {}) {
  const c = canonical || {}
  const teacherActivities = toLines(c.teacherActivities)
  const learnerActivities = toLines(c.learnerActivities)
  const assessmentCriteria = toLines(c.assessmentCriteria)
  const minutes = Number(c.durationMinutes) || 0
  return {
    ...original,
    name: String(c.name || '').trim(),
    durationMinutes: minutes,
    duration: minutes ? `${minutes} min` : '',
    teacherActivities,
    teacher: teacherActivities.join('\n'),
    learnerActivities,
    pupils: learnerActivities.join('\n'),
    assessmentCriteria,
    assessment: assessmentCriteria.join('\n'),
  }
}

/**
 * The stages' minutes made to add up to the lesson. The model is asked for that
 * and still wrote 10 + 50 + 10 for an 80-minute lesson. The longest stage takes
 * the difference; when that would halve it, every stage is scaled instead.
 * A plan with a stage that gives no time is left as it is.
 */
export function fitStageMinutes(plan, lessonMinutes) {
  const target = Math.round(Number(lessonMinutes) || 0)
  if (!plan || !Array.isArray(plan.stages) || !plan.stages.length || target <= 0) return plan
  const minutes = plan.stages.map(parseDurationMinutes)
  const total = minutes.reduce((a, b) => a + b, 0)
  if (minutes.some((m) => !m) || total === target || target < plan.stages.length * 2) return plan
  const longest = (list) => list.indexOf(Math.max(...list))
  let next = [...minutes]
  if (minutes[longest(minutes)] + target - total < minutes[longest(minutes)] / 2) {
    next = minutes.map((m) => Math.max(1, Math.round((m * target) / total)))
  }
  next[longest(next)] += target - next.reduce((a, b) => a + b, 0)
  return {
    ...plan,
    stages: plan.stages.map((s, i) => (next[i] === minutes[i] ? s
      : { ...s, durationMinutes: next[i], duration: `${next[i]} min` })),
  }
}

/** A list exactly as typed: blank rows and trailing spaces included. */
function rawLines(value) {
  return Array.isArray(value) ? value.map((x) => String(x == null ? '' : x)) : toLines(value)
}

/**
 * writeStage for a stage that is being TYPED. The name and the three lists keep
 * what the teacher has on screen (a trailing space, a row not filled in yet) —
 * tidying them on every keystroke made spaces and "Add item" impossible. The
 * string family is still tidy, so the preview never shows a blank row;
 * tidyPlanStages tidies the lists before the plan is saved or exported.
 */
export function writeStageDraft(canonical, original = {}) {
  const c = canonical || {}
  return {
    ...writeStage(c, original),
    name: String(c.name == null ? '' : c.name),
    teacherActivities: rawLines(c.teacherActivities),
    learnerActivities: rawLines(c.learnerActivities),
    assessmentCriteria: rawLines(c.assessmentCriteria),
  }
}

/** The plan with every stage tidied: what is saved to the library or exported. */
export function tidyPlanStages(plan) {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.stages)) return plan
  return { ...plan, stages: plan.stages.map((s) => writeStage(readStage(s), s)) }
}

function isEmptyValue(v) {
  return v == null
    || (typeof v === 'string' && v.trim() === '')
    || (Array.isArray(v) && v.length === 0)
}

// Canonical top-level key → variant keys the model sometimes emits instead.
// renderPlanHtml reads the canonical names, so a pluralised/renamed variant
// would render as a blank section. We only fill a canonical key when it is
// missing/empty, so a correct payload is untouched.
const TOP_LEVEL_ALIASES = {
  generalCompetences: ['generalCompetencies', 'generalCompetence', 'competences', 'competencies'],
  specificCompetence: ['specificCompetency', 'specificCompetences', 'specificCompetencies'],
  lessonGoal: ['goal', 'objective', 'lessonObjective'],
  priorKnowledge: ['prerequisiteKnowledge', 'preRequisiteKnowledge', 'prerequisites'],
  materials: ['teachingMaterials', 'learningMaterials', 'teachingAndLearningMaterials', 'tlAids'],
  expectedStandard: ['expectedStandards', 'standard'],
  specificOutcomes: ['specificOutcome', 'outcomes'],
}

function foldTopLevelAliases(plan) {
  const out = { ...plan }
  for (const [canon, aliases] of Object.entries(TOP_LEVEL_ALIASES)) {
    if (!isEmptyValue(out[canon])) continue
    const hit = aliases.find((a) => !isEmptyValue(out[a]))
    if (hit) out[canon] = out[hit]
  }
  return out
}

/**
 * Return a shallow clone of the plan whose stages each carry both field
 * families with identical content, AND whose top-level sections are folded
 * onto the canonical keys renderPlanHtml reads (so a model that pluralises or
 * renames a key — "generalCompetencies", "teachingMaterials" — still renders a
 * populated section instead of a blank one). Non-object input is returned
 * unchanged.
 */
export function normalizePlanShape(plan) {
  if (!plan || typeof plan !== 'object') return plan
  return tidyPlanStages(foldTopLevelAliases(plan))
}

/**
 * The canonical stages array for the editor. Lists and names come back exactly
 * as stored — these feed controlled inputs, so tidying here would undo what the
 * teacher just typed.
 */
export function stagesForEditing(plan) {
  if (!plan || !Array.isArray(plan.stages)) return []
  return plan.stages.map((stage) => {
    const s = stage && typeof stage === 'object' ? stage : {}
    const tidy = readStage(s)
    return {
      ...tidy,
      name: String(s.name == null ? '' : s.name),
      teacherActivities: Array.isArray(s.teacherActivities) ? rawLines(s.teacherActivities) : tidy.teacherActivities,
      learnerActivities: Array.isArray(s.learnerActivities) ? rawLines(s.learnerActivities) : tidy.learnerActivities,
      assessmentCriteria: Array.isArray(s.assessmentCriteria) ? rawLines(s.assessmentCriteria) : tidy.assessmentCriteria,
    }
  })
}
