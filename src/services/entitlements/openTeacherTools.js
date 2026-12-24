// Which metered tools a teacher can really open today. Counts, reminders and
// "your trial includes" lists read this, so a removed tool is never counted
// or promised.

import { isToolAvailable } from '../../config/studioAvailability.js'

// `exam_paper` still has a counter, but the studio merged into Assessment
// Papers and nothing spends it.
export function isOpenTeacherTool(tool) {
  return tool !== 'exam_paper' && isToolAvailable(tool)
}

/** Feature keys (the usage meter's names) of the tools that are open. */
export function openFeatureKeys(toolToFeature) {
  return Object.entries(toolToFeature || {})
    .filter(([tool]) => isOpenTeacherTool(tool))
    .map(([, feature]) => feature)
}
