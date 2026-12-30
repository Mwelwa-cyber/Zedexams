/**
 * BlocksPreview — the authoring preview of a study note.
 *
 * Renders a block list through `ReaderBlock`, the SAME component the
 * learner reader renders, so the studio cannot show an author something
 * different from what a learner gets. The editor used to preview through
 * the legacy `StudyNoteReader`, which has no case for the reader-engine
 * block types (`tapexplore`, `labeldiagram`, `startend`, `flow`,
 * `keypoints`, `glossary`, `practice`, `sectioncheck`) and rendered
 * nothing for them — so the Digestive System note's eight organ pictures
 * and its label-the-diagram figure were invisible in the studio while
 * being perfectly present in the note.
 *
 * Two deliberate differences from the learner reader:
 *
 *   • NO mode filtering. Learn hides the key points and Revise hides the
 *     quiz and the label game (readerCore.blockPlacement) — correct for a
 *     learner, wrong for an author, who needs to see everything they
 *     wrote. This previews the CONTENT; the two doorways decide placement
 *     at read time.
 *
 *   • No word sheet. `[[keyword]]` marks still render as chips (that is
 *     how they look on the page) but tapping one does nothing here rather
 *     than opening a second copy of ReaderEngine's WordSheet.
 *
 * `renderQuiz` (optional) replaces the quiz block's "Take the quiz" button.
 * The teacher Books & Guides page passes one that draws nothing, because a held
 * note has no quiz on ZedExams. Without
 * it the block renders exactly as learners see it.
 *
 * `paper` (optional) lays the note on the learner reader's own exercise-book
 * page: 'lines' or 'squares' (readingPrefsCore). It reuses the reader's
 * `.lhx-note-body` rules, so the sheet a teacher sees is the sheet a learner
 * reads on. Without it the preview is the plain page, as before.
 *
 * `tone="day"` keeps the note on the light palette even when the account's
 * READING theme is Midnight. The teacher workspace has its own theme, and a
 * light workspace with a black note in the middle of it is two themes on one
 * screen. A Night workspace (`html[data-theme='night']`) still goes dark.
 *
 * Section numbers are assigned over level-2 headings in authored order —
 * the same rule planNoteView uses, so a heading previews as the number it
 * will carry.
 */
import '../../../shared/styles/learnerTheme.css'
import './reader.css'
import ReaderBlock from './ReaderBlock'
import PuffBoxes from './PuffBoxes'
import { READING_PAGES, readingClassName } from './readingPrefsCore'
import { groupPuffBoxes, replacedBlockIds } from './readerCore'

export default function BlocksPreview({ blocks = [], renderQuiz = null, paper = '', tone = 'auto' }) {
  const all = Array.isArray(blocks) ? blocks : []
  // A block another block `replaces` (an interactive maths card standing in
  // for its plain version) is hidden from learners on the new reader, so
  // the preview hides it too. Older app builds still show the plain one.
  const replaced = replacedBlockIds(all)
  const list = replaced.size ? all.filter((b) => !(b && b.id && replaced.has(b.id))) : all
  let section = 0
  // Only a page the reader knows. readingClassName alone would turn an
  // unknown id into the reader's default (lines); here unknown means plain.
  const paperClass = READING_PAGES.some((o) => o.id === paper) ? readingClassName({ page: paper }) : ''
  const bodyProps = paperClass
    ? { className: `lhx-note-body ${paperClass}`, 'data-testid': 'note-paper' }
    : { className: 'lhx-page', style: { padding: 0 } }

  return (
    <div className={`lhx lhx-preview${tone === 'day' ? ' lhx-day' : ''}`}>
      <div {...bodyProps}>
        {groupPuffBoxes(list).map((group, i) => {
          const [block] = group
          if (!block) return null
          if (group.length > 1) return <PuffBoxes key={block.id || `boxes-${i}`} blocks={group} />
          const isSection = block.type === 'heading' && (block.level ?? 2) === 2
          if (isSection) section += 1
          if (block.type === 'quiz' && typeof renderQuiz === 'function') {
            return <div key={block.id || i}>{renderQuiz(block)}</div>
          }
          return (
            <ReaderBlock
              key={block.id || i}
              block={block}
              sectionNumber={isSection ? section : null}
              revealed
            />
          )
        })}
      </div>
    </div>
  )
}
