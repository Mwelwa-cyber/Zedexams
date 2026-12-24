import { classCountsFor } from './classCounts.js'

/** Boys and girls for a plan's header, from the teacher's Class List. Never throws. */
export function loadClassCounts({ uid, grade }) {
  return classCountsFor({
    uid,
    grade,
    // Loaded when a plan is made: the studio itself has no use for them.
    listRegisters: async (id) => (await import('../../../utils/classRegister.js')).listTeacherRegisters(id),
    listRoster: async (id) => (await import('../../../utils/classRoster.js')).listRoster(id),
  })
}
