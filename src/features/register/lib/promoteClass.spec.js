import { beforeEach, describe, expect, it, vi } from 'vitest'

const listRoster = vi.fn()
const bulkAddRoster = vi.fn()
const createRegister = vi.fn()
const listTeacherRegisters = vi.fn()

vi.mock('../../../utils/classRoster', () => ({
  listRoster: (...a) => listRoster(...a),
  bulkAddRoster: (...a) => bulkAddRoster(...a),
}))
vi.mock('../../../utils/classRegister', () => ({
  createRegister: (...a) => createRegister(...a),
  listTeacherRegisters: (...a) => listTeacherRegisters(...a),
}))

const { promoteClass } = await import('./promoteClass')

const register = { id: 'r4', className: 'Grade 4A', grade: '4', stream: 'A', year: 2026, school: 'S', curriculum: 'cbc' }
const roster = [
  { id: 'a', learnerId: 'lrn_1', fullName: 'Alex Lobela', status: 'active', order: 1 },
  { id: 'b', learnerId: 'lrn_2', fullName: 'Bright Kapaso', status: 'transferred', order: 2 },
]

describe('promoteClass', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listRoster.mockResolvedValue(roster)
    listTeacherRegisters.mockResolvedValue([{ id: 'r4', grade: '4', year: 2026, stream: 'A' }])
    createRegister.mockResolvedValue('r5')
    bulkAddRoster.mockResolvedValue({ added: 1, skipped: 0, duplicates: 0 })
  })

  it('creates the next-grade class and copies the active learners', async () => {
    const out = await promoteClass(register, 'teacher-1')
    expect(createRegister).toHaveBeenCalledWith({
      teacherUid: 'teacher-1',
      fields: expect.objectContaining({ grade: '5', year: 2027, className: 'Grade 5A' }),
    })
    const [classId, uid, entries] = bulkAddRoster.mock.calls[0]
    expect([classId, uid]).toEqual(['r5', 'teacher-1'])
    expect(entries.map((e) => e.learnerId)).toEqual(['lrn_1'])
    expect(out).toMatchObject({ id: 'r5', added: 1, leftBehind: 1 })
    // New roster is empty: name-matching would drop two real learners who share a name.
    expect(bulkAddRoster.mock.calls[0][3]).toEqual({ dedupe: false })
  })

  it('uses the name the teacher chose, and checks that one for a clash', async () => {
    await promoteClass(register, 'teacher-1', { className: ' Grade 5 Eagles ' })
    expect(createRegister.mock.calls[0][0].fields.className).toBe('Grade 5 Eagles')
    listTeacherRegisters.mockResolvedValue([{ id: 'r5-e', grade: '5', year: 2027, stream: 'A', className: 'Grade 5 Eagles' }])
    await expect(promoteClass(register, 'teacher-1', { className: 'Grade 5 Eagles' })).rejects.toMatchObject({ existingClassId: 'r5-e' })
  })

  it('does not treat a parallel class of the same grade and year as a clash', async () => {
    listTeacherRegisters.mockResolvedValue([{ id: 'r5-blue', grade: '5', year: 2027, stream: 'A', className: 'Grade 5 Blue' }])
    await expect(promoteClass(register, 'teacher-1')).resolves.toMatchObject({ id: 'r5' })
  })

  it('only looks at active classes when checking for a clash', async () => {
    await promoteClass(register, 'teacher-1')
    expect(listTeacherRegisters).toHaveBeenCalledWith('teacher-1', expect.objectContaining({ status: 'active' }))
  })

  it('refuses when the next-grade class already exists, and writes nothing', async () => {
    listTeacherRegisters.mockResolvedValue([{ id: 'r5-old', grade: '5', year: 2027, stream: 'a', className: 'Grade 5A' }])
    await expect(promoteClass(register, 'teacher-1')).rejects.toMatchObject({ existingClassId: 'r5-old' })
    expect(createRegister).not.toHaveBeenCalled()
    expect(bulkAddRoster).not.toHaveBeenCalled()
  })

  it('refuses on the last grade', async () => {
    await expect(promoteClass({ ...register, grade: 'form-6' }, 'teacher-1')).rejects.toThrow(/last grade/i)
    expect(createRegister).not.toHaveBeenCalled()
  })

  it('reports the new class id when copying learners fails part-way', async () => {
    bulkAddRoster.mockRejectedValue(new Error('network'))
    await expect(promoteClass(register, 'teacher-1')).rejects.toMatchObject({ newClassId: 'r5' })
  })
})
