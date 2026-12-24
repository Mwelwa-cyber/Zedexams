// The finished paper inside "Create paper with AI": the paper as it will look,
// with its answers, and the two buttons that use it always in reach.
//
// Drawn from the same layout blocks as the studio's Preview, never from the
// generator's raw fields ("Bloom Level: remember"), which are ours and not the
// teacher's.

import { useMemo, useState } from 'react'
import { PaperDocument } from '../../../engines/paper-render/PaperBlocks'
import { aiPaperToStudioDoc } from '../../../utils/aiPaperToSections'
import { buildPaperLayout } from '../../../utils/assessmentPaperLayout'
import { FreePreviewUpsell } from '../../teacherPaywall'

// The studio draws these itself from the paper's own details once it is used, so
// here they would only show a stand-in school name.
const STUDIO_HEAD = new Set(['header', 'learnerFields', 'footerCode', 'schoolFooter'])

const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

export default function AiPaperResult({ result, onUse, onBack }) {
  const [showAnswers, setShowAnswers] = useState(true)
  const { assessment, blocks, quality, sourcing } = result
  const paper = useMemo(() => {
    try {
      const { doc, questions } = aiPaperToStudioDoc(assessment)
      return buildPaperLayout(doc, questions, { mode: showAnswers ? 'scheme' : 'paper' })
        .filter((block) => !STUDIO_HEAD.has(block.kind) && !block.isMarkingKey)
    } catch {
      // The paper can still be used; it opens in the builder either way.
      return []
    }
  }, [assessment, showAnswers])
  const toCheck = blocks.warnings.length

  return (
    <div className="sv-cpm-result">
      {result.preview && (
        <FreePreviewUpsell
          context="short-test"
          title={`Your ${blocks.questionCount}-question short test is ready.`}
          text="Upgrade to add more questions, sections, marking keys, diagrams and Word downloads — you can save this short test either way."
        />
      )}
      <div className="sv-cpm-result-facts">
        <strong>{assessment?.header?.title || 'Paper ready'}</strong>
        <div className="muted">
          {many(blocks.questionCount, 'question')} · {many(blocks.totalMarks, 'mark')} ·{' '}
          {many(blocks.parts.length, 'section')}, with answers and a marking guide.
        </div>
        {sourcing?.fromBank > 0 && (
          <div className="good">
            {many(sourcing.fromBank, 'approved question')} came from the Master Bank
            {sourcing.generated > 0 ? `. AI wrote the other ${sourcing.generated}` : ''}.
          </div>
        )}
        {quality?.reordered && (
          <div className="good">The topics are mixed through the paper, as in a real test.</div>
        )}
        {quality?.verdict === 'pass' && (
          <div className="good">✓ Checked: topics mixed, thinking skills varied, coverage balanced.</div>
        )}
        {quality && quality.verdict !== 'pass' && quality.warnings?.length > 0 && (
          <ul className="check">
            {quality.warnings.slice(0, 4).map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        )}
        {result.warning && <div className="check">⚠️ {result.warning}</div>}
        {toCheck > 0 && (
          <div className="check">
            {many(toCheck, 'thing')} for you to check (a diagram to add or an answer to confirm).
            {toCheck === 1 ? ' It is' : ' They are'} marked in the builder.
          </div>
        )}
      </div>
      {paper.length > 0 && (
        <>
          <label className="sv-cpm-result-answers">
            <input type="checkbox" checked={showAnswers}
              onChange={(e) => setShowAnswers(e.target.checked)} />
            Show the answers
          </label>
          <PaperDocument blocks={paper} className="sv-cpm-result-paper" />
        </>
      )}
      <button type="button" className="sv-btn" onClick={onBack}>
        ← Change settings
      </button>
      <div className="sv-cpm-foot">
        <button type="button" className="sv-btn sv-btn-primary" onClick={() => onUse('replace')}>
          Use as the paper (replace)
        </button>
        <button type="button" className="sv-btn sv-btn-outline" onClick={() => onUse('append')}>
          Add to existing questions
        </button>
      </div>
    </div>
  )
}
