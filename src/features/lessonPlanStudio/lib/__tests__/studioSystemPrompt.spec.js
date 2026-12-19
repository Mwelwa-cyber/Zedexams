import { describe, it, expect } from 'vitest'
import {
  STUDIO_SYSTEM_PROMPT_CBC,
  STUDIO_SYSTEM_PROMPT_PREVIOUS,
  STUDIO_SYSTEM_PROMPT,
  REFERENCE_PAGE_BLANK,
} from '../studioSystemPrompt'

// These prompts back the Writing Style toggle (Simple / Standard / Professional)
// in the Lesson Plan Studio. Previously the CBC prompt hard-pinned a single
// "PROFESSIONAL WRITING STANDARDS" register, so all three styles produced the
// same formal output and the toggle was inert. These tests lock in that the
// prompts now DEFER register to the style requested in the user prompt.

describe('studioSystemPrompt — writing-style honouring', () => {
  it('CBC prompt tells the model to match the requested WRITING STYLE', () => {
    expect(STUDIO_SYSTEM_PROMPT_CBC).toMatch(/WRITING STYLE/i)
    expect(STUDIO_SYSTEM_PROMPT_CBC).toMatch(/Simple/)
    expect(STUDIO_SYSTEM_PROMPT_CBC).toMatch(/Professional/)
  })

  it('CBC prompt no longer hard-pins a single professional register', () => {
    // The old wording forced every plan to one register regardless of the
    // toggle. It must not reappear.
    expect(STUDIO_SYSTEM_PROMPT_CBC).not.toMatch(/PROFESSIONAL WRITING STANDARDS/)
  })

  it('CBC prompt states the correctness rules apply to ALL styles', () => {
    expect(STUDIO_SYSTEM_PROMPT_CBC).toMatch(/apply to ALL/i)
  })

  it('Previous-curriculum prompt also honours the requested WRITING STYLE', () => {
    expect(STUDIO_SYSTEM_PROMPT_PREVIOUS).toMatch(/WRITING STYLE/i)
    expect(STUDIO_SYSTEM_PROMPT_PREVIOUS).toMatch(/Simple/)
    expect(STUDIO_SYSTEM_PROMPT_PREVIOUS).toMatch(/Professional/)
  })

  it('keeps the universal quality rules (full stops, no placeholders)', () => {
    for (const p of [STUDIO_SYSTEM_PROMPT_CBC, STUDIO_SYSTEM_PROMPT_PREVIOUS]) {
      expect(p).toMatch(/full stop/i)
      expect(p).toMatch(/TBD|N\/A|placeholder/i)
    }
  })

  it('default export alias points at the CBC prompt', () => {
    expect(STUDIO_SYSTEM_PROMPT).toBe(STUDIO_SYSTEM_PROMPT_CBC)
  })
})

// Rural-teacher feedback: generated activities assumed projectors, printing and
// lab kits village schools don't have. Both prompts must now default to a
// low-resource Zambian classroom unless the user prompt says otherwise.
describe('studioSystemPrompt — low-resource default', () => {
  it('both prompts assume no projector/photocopier/electricity by default', () => {
    for (const p of [STUDIO_SYSTEM_PROMPT_CBC, STUDIO_SYSTEM_PROMPT_PREVIOUS]) {
      expect(p).toMatch(/Respect the school's resources/i)
      expect(p).toMatch(/NO projector, computers, photocopier or reliable electricity/)
      expect(p).toMatch(/free local alternative/i)
    }
  })
})

// Regression for the "blank skeleton" bug: the rewrite dropped the JSON-key
// contract, so the model invented its own keys and the renderer (which reads
// generalCompetences / stages[].{teacher,pupils,assessment}) showed nothing.
describe('studioSystemPrompt — JSON output contract', () => {
  it('CBC prompt names the canonical top-level + stage keys', () => {
    for (const key of [
      'generalCompetences', 'specificCompetence', 'lessonGoal', 'rationale',
      'priorKnowledge', 'references', 'learningEnvironment', 'materials',
      'expectedStandard', '"stages"', '"teacher"', '"pupils"', '"assessment"',
    ]) {
      expect(STUDIO_SYSTEM_PROMPT_CBC).toContain(key)
    }
  })

  it('CBC prompt explicitly forbids the renamed stage keys that broke the renderer', () => {
    expect(STUDIO_SYSTEM_PROMPT_CBC).toMatch(/do NOT rename/i)
    expect(STUDIO_SYSTEM_PROMPT_CBC).toContain('teacherActivities')
  })

  it('Previous-curriculum prompt names canonical stage keys', () => {
    for (const key of ['"teacher"', '"pupils"', '"assessment"', '"stages"', 'specificOutcomes']) {
      expect(STUDIO_SYSTEM_PROMPT_PREVIOUS).toContain(key)
    }
  })
})

// The 2013 plan has exactly three stages, so a requested class exercise needs an
// explicit, conditional exception — and must not leak into plans that did not ask.
describe('studioSystemPrompt — class exercise (OBC)', () => {
  it('keeps three stages as the default', () => {
    expect(STUDIO_SYSTEM_PROMPT_PREVIOUS).toContain('EXACTLY these stages: INTRODUCTION → DEVELOPMENT → CONCLUSION')
  })

  it('allows one CLASS EXERCISE stage only when the user prompt requests it', () => {
    expect(STUDIO_SYSTEM_PROMPT_PREVIOUS).toMatch(/when the user prompt requests a CLASS EXERCISE/)
    expect(STUDIO_SYSTEM_PROMPT_PREVIOUS).toMatch(/Never add it when it was not requested/)
    expect(STUDIO_SYSTEM_PROMPT_PREVIOUS).toContain('{ "name": "CLASS EXERCISE"')
  })

  it('does not teach the CBC prompt a stage it already covers with EXERCISE / ASSESSMENT', () => {
    expect(STUDIO_SYSTEM_PROMPT_CBC).not.toContain('"CLASS EXERCISE"')
  })
})


// The general competences listed on a CBC plan must show in its lesson goal or
// rationale, as in the official CDC samples. The goal stays ONE sentence: the
// numbered goal-per-competence format some teachers use is not the CDC one.
describe('studioSystemPrompt — general competences link to the goal and rationale', () => {
  it('CBC prompt quotes the shared competence directive', async () => {
    const { COMPETENCE_LINK_DIRECTIVE } = await import('../../../../utils/lessonPlanCompetences.js')
    expect(STUDIO_SYSTEM_PROMPT_CBC).toContain(COMPETENCE_LINK_DIRECTIVE)
    expect(STUDIO_SYSTEM_PROMPT_CBC).toMatch(/LESSON GOAL — one SMART sentence/)
    expect(STUDIO_SYSTEM_PROMPT_CBC).toMatch(/naming the competences they develop/)
  })

  it('Previous-curriculum prompt has no general competences, so no link rule', () => {
    expect(STUDIO_SYSTEM_PROMPT_PREVIOUS).not.toMatch(/LINK THE COMPETENCES/)
  })
})

// The model is never given the syllabus or module page numbers, so a page it
// prints is a guess that reads as fact on a plan a teacher hands in. Both
// prompts must tell it to leave the page blank for the teacher to fill.
describe('studioSystemPrompt — references carry no invented page numbers', () => {
  it('leaves a blank a teacher can fill by hand', () => {
    expect(REFERENCE_PAGE_BLANK).toBe('Page ____')
  })

  it.each([
    ['CBC', STUDIO_SYSTEM_PROMPT_CBC],
    ['previous curriculum', STUDIO_SYSTEM_PROMPT_PREVIOUS],
  ])('%s prompt asks for the blank and forbids a guessed page', (_name, prompt) => {
    expect(prompt).toContain(REFERENCE_PAGE_BLANK)
    expect(prompt).toMatch(/never write or guess one/)
    expect(prompt).not.toMatch(/syllabus page \+ teaching module page/i)
    expect(prompt).not.toMatch(/Syllabus page \+ Teaching Module page/)
  })
})
