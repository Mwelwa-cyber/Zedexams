// What the Free teacher plan gives in a month, read from the plan catalogue.
// Never sell it as "N a day": the daily number is only a cap on the month's few.
import { FREE_PREVIEW_LIMITS, PLAN_LIMITS } from '../../../engines/payment-engine/teacherPlans'

export const FREE_TEACHER_MONTH =
  `${PLAN_LIMITS.free.lesson_plan} lesson plans and ${PLAN_LIMITS.free.scheme_of_work} short schemes of work (${FREE_PREVIEW_LIMITS.schemePreviewWeeks} weeks each)`
