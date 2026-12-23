import { describe, it, expect } from 'vitest'
import {
  assessmentLibraryGrade,
  resolveGradeForm,
  resolveSubject,
  resolveTerm,
  classifyForLibrary,
  resolveFiledLibrary,
  TOOL_TO_LIBRARY_TYPE,
} from './libraryClassification.js'

// libraryClassification translates the studios' internal shorthand
// (grade 'G4', subject 'mathematics', term 2) into the canonical library
// coordinates that decide WHERE a generated artifact appears in the teacher
// library. Misclassification silently hides content in the wrong folder, so
// the grade/subject/term mapping is worth pinning. Fully pure — no mocks.

describe('resolveGradeForm', () => {
  it('maps internal CBC grade ids to academic grade forms', () => {
    expect(resolveGradeForm('G4')).toEqual({ syllabus: 'CBC', gradeForm: 'Grade 4' })
    expect(resolveGradeForm('G6')).toEqual({ syllabus: 'CBC', gradeForm: 'Grade 6' })
  })

  it('maps internal secondary grade ids to CBC forms', () => {
    // Secondary now lives inside CBC as Forms 1–4 (no separate Secondary root).
    expect(resolveGradeForm('G8')).toEqual({ syllabus: 'CBC', gradeForm: 'Form 1' })
    expect(resolveGradeForm('G12')).toEqual({ syllabus: 'CBC', gradeForm: 'Form 4' })
  })

  it('files Grade 7 under OBC (CBC primary ends at Grade 6)', () => {
    expect(resolveGradeForm('G7')).toEqual({ syllabus: 'OBC', gradeForm: 'Grade 7' })
  })

  it('files ECE buckets into their own folders, not into Grade 1', () => {
    // These used to resolve to 'Grade 1' because the library had no ECE
    // folders. It has them now, so early-childhood work files where a teacher
    // would look for it. A bare 'ECE' predates the Nursery/Reception split and
    // folds onto the younger year. See libraryEceClassification.test.js.
    expect(resolveGradeForm('ECE')).toEqual({ syllabus: 'CBC', gradeForm: 'Nursery' })
    expect(resolveGradeForm('ECE_R')).toEqual({ syllabus: 'CBC', gradeForm: 'Reception' })
  })

  it('accepts already-academic forms, normalising case/spacing', () => {
    expect(resolveGradeForm('Grade 4')).toEqual({ syllabus: 'CBC', gradeForm: 'Grade 4' })
    expect(resolveGradeForm('form 1')).toEqual({ syllabus: 'CBC', gradeForm: 'Form 1' })
  })

  it('lets an explicit syllabus hint override the default', () => {
    expect(resolveGradeForm('G4', 'OBC')).toEqual({ syllabus: 'OBC', gradeForm: 'Grade 4' })
  })

  it('keeps OBC secondary grades as literal grades, not CBC Forms', () => {
    // The CBC/OBC crux: 'G10' means Form 3 under CBC but Grade 10 under OBC.
    // An OBC-hinted plan must NOT be filed as a CBC Form.
    expect(resolveGradeForm('G10', 'OBC')).toEqual({ syllabus: 'OBC', gradeForm: 'Grade 10' })
    expect(resolveGradeForm('G12', 'OBC')).toEqual({ syllabus: 'OBC', gradeForm: 'Grade 12' })
    // CBC hint still maps the internal secondary codes to Forms.
    expect(resolveGradeForm('G10', 'CBC')).toEqual({ syllabus: 'CBC', gradeForm: 'Form 3' })
  })

  it('respects the syllabus hint for lower grades shared by both curricula', () => {
    // Grade 5/6 exist in both CBC and OBC — the hint is what disambiguates.
    expect(resolveGradeForm('Grade 5', 'OBC')).toEqual({ syllabus: 'OBC', gradeForm: 'Grade 5' })
    expect(resolveGradeForm('Grade 5', 'CBC')).toEqual({ syllabus: 'CBC', gradeForm: 'Grade 5' })
  })

  it('defaults an academic Grade 7+ label to OBC (CBC never labels grades that high)', () => {
    // CBC uses Forms 1–4 for secondary, so an academic "Grade 10" can only be OBC.
    expect(resolveGradeForm('Grade 10')).toEqual({ syllabus: 'OBC', gradeForm: 'Grade 10' })
    expect(resolveGradeForm('Grade 7')).toEqual({ syllabus: 'OBC', gradeForm: 'Grade 7' })
    expect(resolveGradeForm('Grade 6')).toEqual({ syllabus: 'CBC', gradeForm: 'Grade 6' })
  })

  it('returns nulls for missing or unrecognisable grades', () => {
    expect(resolveGradeForm(null)).toEqual({ syllabus: null, gradeForm: null })
    expect(resolveGradeForm(undefined, 'CBC')).toEqual({ syllabus: 'CBC', gradeForm: null })
    expect(resolveGradeForm('nonsense')).toEqual({ syllabus: null, gradeForm: null })
  })
})

describe('assessmentLibraryGrade', () => {
  const folder = (grade, framework) => {
    const filed = classifyForLibrary({
      ...assessmentLibraryGrade(grade, framework), subject: 'mathematics', term: 1, libraryType: 'assessments',
    })
    return `${filed.syllabus} ${filed.gradeForm}`
  }

  it('files a 2013 syllabus paper under OBC by its grade number', () => {
    expect(folder('G8', '2013')).toBe('OBC Grade 8')
    expect(folder('7', '2013')).toBe('OBC Grade 7')
  })

  it('leaves every other paper where it was', () => {
    expect(folder('4', '2023')).toBe('CBC Grade 4')
    expect(folder('G8', undefined)).toBe('CBC Form 1')
    expect(assessmentLibraryGrade('', '2013')).toEqual({ grade: null })
  })
})

describe('resolveSubject', () => {
  it('passes through a subject that is already an academic label', () => {
    expect(resolveSubject('Mathematics', 'CBC', 'Grade 4')).toBe('Mathematics')
  })

  it('maps internal subject ids to academic labels (upper primary)', () => {
    expect(resolveSubject('mathematics', 'CBC', 'Grade 4')).toBe('Mathematics')
    expect(resolveSubject('integrated_science', 'CBC', 'Grade 4')).toBe('Integrated Science')
    expect(resolveSubject('home_economics', 'CBC', 'Grade 4')).toBe('Home Economics')
  })

  it('collapses to the combined lower-primary subject for Grades 1–3', () => {
    expect(resolveSubject('mathematics', 'CBC', 'Grade 3')).toBe('Mathematics and Science')
    expect(resolveSubject('expressive_arts', 'CBC', 'Grade 2')).toBe('Creative and Technology Studies')
  })

  it('title-cases an unknown subject id as a last resort', () => {
    expect(resolveSubject('my_custom_subject', 'CBC', 'Grade 4')).toBe('My Custom Subject')
  })

  it('returns null for a missing subject', () => {
    expect(resolveSubject(null, 'CBC', 'Grade 4')).toBeNull()
  })

  // The Lesson Plan Studio sends the raw syllabus key. It used to be stored as
  // it came, and the library drew it as a folder of its own beside the real
  // one. scripts/test-library-subject-folders.mjs walks every grade; these are
  // the shapes.
  it('files a raw syllabus key into the subject folder', () => {
    expect(resolveSubject('Science Syllabus (Grades 4-6)', 'CBC', 'Grade 4')).toBe('Integrated Science')
    expect(resolveSubject('Mathematics Syllabus (Grades 1-7, 2013)', 'OBC', 'Grade 6')).toBe('Mathematics')
    expect(resolveSubject('ICT Syllabus (Forms 1-4)', 'CBC', 'Form 2')).toBe('Computer Studies')
  })

  it('files a strand key into the subject folder', () => {
    expect(resolveSubject('Lower Primary Syllabi (Grades 1-3)::Grade 1 - English Language', 'CBC', 'Grade 1'))
      .toBe('English Language')
    expect(resolveSubject('Early Childhood Education Syllabi (3-5 Years)::3-4 Years - Pre-Maths & Science', 'CBC', 'Nursery'))
      .toBe('Pre-Mathematics and Science')
    expect(resolveSubject('Commerce & Principles of Accounts Syllabus (Forms 1-4)::Principles of Accounts', 'CBC', 'Form 3'))
      .toBe('Principles of Accounts')
  })

  it('prefers the grade’s own folder over a fold into another subject', () => {
    expect(resolveSubject('biology', 'CBC', 'Form 3')).toBe('Biology')
    expect(resolveSubject('civic_education', 'OBC', 'Grade 11')).toBe('Civic Education')
  })

  it('names small words and numerals properly when no folder exists', () => {
    expect(resolveSubject('Art & Design Syllabus (Forms 1-4)', 'CBC', 'Grade 4')).toBe('Art and Design')
  })
})

describe('resolveFiledLibrary', () => {
  const stored = {
    libraryType: 'lesson_plans', syllabus: 'CBC', gradeForm: 'Grade 4', term: 'Term 1',
    subject: 'Science Syllabus (Grades 4-6)', assessmentType: null,
    path: 'Lesson Plans/CBC/Grade 4/Term 1/Science Syllabus (Grades 4-6)',
  }

  it('reads a document stored under a raw syllabus key into the real folder', () => {
    const filed = resolveFiledLibrary({ id: 'a', tool: 'lesson_plan', library: stored })
    expect(filed.subject).toBe('Integrated Science')
    expect(filed.path).toBe('Lesson Plans/CBC/Grade 4/Term 1/Integrated Science')
    expect(stored.subject).toBe('Science Syllabus (Grades 4-6)') // never mutated
  })

  it('returns the stored map itself when it is already filed correctly', () => {
    const library = { ...stored, subject: 'Integrated Science' }
    expect(resolveFiledLibrary({ id: 'a', tool: 'lesson_plan', library })).toBe(library)
  })

  it('fills a missing term from the document, and leaves a teacher’s move alone', () => {
    const library = { ...stored, subject: 'Integrated Science', term: null }
    expect(resolveFiledLibrary({ id: 'a', tool: 'lesson_plan', library, inputs: { term: '2' } }).term).toBe('Term 2')
    expect(resolveFiledLibrary({
      id: 'a', tool: 'lesson_plan', library: { ...library, movedByTeacher: true }, inputs: { term: '2' },
    }).term).toBeNull()
  })

  it('returns null for a row with no library map', () => {
    expect(resolveFiledLibrary({ id: 'a', tool: 'lesson_plan' })).toBeNull()
  })
})

describe('resolveTerm', () => {
  it('normalises bare numbers and Term strings', () => {
    expect(resolveTerm(2)).toBe('Term 2')
    expect(resolveTerm('3')).toBe('Term 3')
    expect(resolveTerm('Term 1')).toBe('Term 1')
    expect(resolveTerm('term 2')).toBe('Term 2')
  })

  it('passes through non-term labels untouched', () => {
    expect(resolveTerm('Annual')).toBe('Annual')
  })

  it('returns null for empty values', () => {
    expect(resolveTerm(null)).toBeNull()
    expect(resolveTerm(undefined)).toBeNull()
    expect(resolveTerm('')).toBeNull()
  })
})

describe('classifyForLibrary', () => {
  it('maps a raw studio payload to canonical library coords', () => {
    const coords = classifyForLibrary({
      libraryType: 'lesson_plans',
      grade: 'G4',
      subject: 'mathematics',
      term: 2,
    })
    expect(coords).toEqual(expect.objectContaining({
      libraryType: 'lesson_plans',
      syllabus: 'CBC',
      gradeForm: 'Grade 4',
      subject: 'Mathematics',
      term: 'Term 2',
      assessmentType: null,
    }))
    expect(coords.path).toBeTruthy()
  })

  it('returns null when libraryType is missing', () => {
    expect(classifyForLibrary({ grade: 'G4', subject: 'mathematics' })).toBeNull()
  })
})

describe('TOOL_TO_LIBRARY_TYPE', () => {
  it('buckets legacy tool ids into library types', () => {
    expect(TOOL_TO_LIBRARY_TYPE.lesson_plan).toBe('lesson_plans')
    expect(TOOL_TO_LIBRARY_TYPE.worksheet).toBe('assessments') // worksheets read as assessments
    expect(TOOL_TO_LIBRARY_TYPE.rubric).toBe('assessments')
    expect(TOOL_TO_LIBRARY_TYPE.flashcards).toBe('notes')
    expect(TOOL_TO_LIBRARY_TYPE.sba_task).toBe('sba_tasks')
  })
})
