/**
 * The words in the Assessment Paper Studio's "How this works" guide.
 *
 * The steps follow the studio's own bottom bar (Home, Build, Preview, Key), so
 * each one names a button the teacher can already see. The guide never fills
 * anything in: a paper is filed only once the teacher edits it, and a guide
 * that wrote to the paper on open would break that.
 */
export const ASSESSMENT_GUIDE_ID = 'assessment_paper'

export const ASSESSMENT_GUIDE_STEPS = [
  {
    title: 'Choose how to start',
    text: 'Start from a template, let AI write a first draft, or open a blank paper.',
  },
  {
    title: 'Build the paper',
    text: 'In Build, press + to add questions, sections and diagrams. Tap any question to change it. Bank has questions you can reuse.',
  },
  {
    title: 'Check it',
    text: 'Preview shows the pages as they will print. Key shows the answers for marking.',
  },
  {
    title: 'Save and download',
    text: 'Press Save to keep it in your library. Download it as Word or PDF from Preview.',
  },
]
