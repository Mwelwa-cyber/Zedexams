/**
 * One question: the passage, the figure, the stem and the options.
 *
 * Shared by BOTH modes, and that is the point — an exam and a practice run
 * must present a question identically, or a learner rehearsing on one is
 * rehearsing for the other. What differs is entirely in the props: exam mode
 * passes `revealed={false}` forever and `correctIndex={null}` (it does not
 * have it — the server stripped it), practice passes both the moment the
 * learner taps.
 *
 * Rich content, figures and read-aloud come from the shared components the
 * rest of the platform uses, so a stacked fraction, a library diagram and a
 * teacher's chosen image position all render here the way they render in the
 * quiz runner and the daily quiz.
 */

import RichContent from '../../../../editor/RichContent'
import DiagramSvg from '../../../../curriculum/diagrams/DiagramSvg'
import ZoomableImage from '../../../../shared/components/ZoomableImage'
import ExtraQuestionImages from '../../../../shared/components/ExtraQuestionImages'
import TextToSpeechButton from '../../../../shared/components/TextToSpeechButton'
import { hasQuestionFigure, resolveQuestionFigure, usesFigurePositionWrapper } from '../../../../utils/questionFigure'
import { optionLetter, optionText, questionText } from '../lib/answerKey'
import { IconCheck, IconX } from './QuizIcons'
import TickPageQuestion from './TickPageQuestion'
import { hasTickPage } from '../../../../utils/tickPageCore'
import { toPlainText } from '../../../../editor/richPlainText'

/**
 * The value to hand <RichContent> for an option, so it renders with real
 * stacked fractions / KaTeX like the stem instead of plain text.
 */
function richOptionValue(opt) {
  if (opt == null) return ''
  if (typeof opt === 'string') return opt
  if (typeof opt === 'object') return opt.textJSON ?? opt.text ?? ''
  return String(opt)
}

/**
 * The shared map / diagram / passage a question belongs to (`question.stimulus`,
 * attached server-side from the quiz's passages[]). Shown on every question of
 * the group so a learner never has to scroll back. Also used by the results
 * review, so a map question is reviewed beside its map.
 */
export function QuestionStimulus({ question }) {
  const stimulus = question?.stimulus
  if (!stimulus || !(stimulus.imageUrl || stimulus.diagram || stimulus.instructions || stimulus.passageText || stimulus.title)) {
    return null
  }
  return (
    <div className="pq-stimulus">
      {stimulus.title ? <h3 className="pq-stimulus-title">{stimulus.title}</h3> : null}
      {stimulus.instructions ? (
        <div className="pq-passage"><RichContent value={stimulus.instructions} /></div>
      ) : null}
      {stimulus.imageUrl ? (
        <div className="pq-figure">
          <ZoomableImage
            src={stimulus.imageUrl}
            alt={stimulus.imageAlt || (stimulus.kind === 'map' ? 'Map' : 'Illustration')}
            fallbackText={stimulus.title || ''}
          />
        </div>
      ) : stimulus.diagram ? (
        <div className="pq-figure">
          <DiagramSvg libraryKey={stimulus.diagram.libraryKey} params={stimulus.diagram.params || {}} alt="Diagram" />
        </div>
      ) : null}
      {stimulus.passageText && !(question.passage || question.passageJSON) ? (
        <div className="pq-passage"><RichContent value={stimulus.passageText} /></div>
      ) : null}
    </div>
  )
}

/**
 * The printed instruction a run of questions shares ("Choose the word that is
 * correctly spelt."). The importer stores it on every question of the run as
 * `sharedInstruction` (HTML) and `sharedInstructionJSON` (Tiptap); the full
 * quiz runner always showed it, the paper quiz did not, so a learner met
 * "Choose the answer that gives the right meaning of the underlined word"
 * without being told what to do. Also used by the results review.
 */
export function QuestionInstruction({ question }) {
  const value = question?.sharedInstructionJSON ?? question?.sharedInstruction
  if (!value || !toPlainText(value).trim()) return null
  return (
    <div className="pq-instruction" data-testid="pq-instruction">
      <RichContent
        value={value}
        fallback={<p>{toPlainText(value)}</p>}
      />
    </div>
  )
}

/**
 * The picture for option `index`, wherever it is stored. An object option
 * carries its own `imageUrl` / `diagram`; a scanned paper keeps the options as
 * text and puts the pictures beside them in `question.optionMedia[index]`,
 * which the paper quiz used to ignore (the learner saw "(picture: knife)" and
 * no knife). Returns null when the option has no picture.
 */
export function optionPicture(question, index) {
  const opt = Array.isArray(question?.options) ? question.options[index] : null
  const optObj = (opt && typeof opt === 'object') ? opt : null
  const media = Array.isArray(question?.optionMedia) ? question.optionMedia[index] : null
  const diagram = optObj?.diagram?.libraryKey ? optObj.diagram
    : media?.diagram?.libraryKey ? media.diagram : null
  if (diagram) return { diagram, alt: media?.alt || '' }
  const imageUrl = optObj?.imageUrl || media?.imageUrl || ''
  if (imageUrl) return { imageUrl, alt: optObj?.imageAlt || media?.alt || '' }
  return null
}

export function OptionPicture({ question, index }) {
  const pic = optionPicture(question, index)
  if (!pic) return null
  const alt = pic.alt || `Option ${optionLetter(index)}`
  return (
    <span className="pq-opt-figure">
      {pic.diagram
        ? <DiagramSvg libraryKey={pic.diagram.libraryKey} params={pic.diagram.params || {}} alt={alt} />
        : <img src={pic.imageUrl} alt={alt} />}
    </span>
  )
}

/**
 * The question's figure and its stem, in the order the teacher chose.
 *
 * `question.imagePosition` ('below' / 'left' / 'right') is set in the quiz
 * editor and honoured by the quiz runner and the editor preview, but this card
 * used to draw the figure first whatever it said, so a picture placed below
 * the question still showed above it. The stacked default ('above', 'inline'
 * or no value) keeps the exact DOM it always had: figure, extra images, stem.
 * A positioned figure goes in a `.pq-figpos` wrapper that orders the two, and
 * the extra images follow the wrapper, as they do in QuizRunnerV2.
 *
 * `showFigure` is false for a tick-page question, which draws its own page.
 */
export function QuestionFigureAndStem({ question, showFigure = true, children }) {
  const pos = question?.imagePosition
  const figureShown = showFigure && hasQuestionFigure(question)
  const figure = showFigure ? <QuestionFigure question={question} /> : null
  const extras = <ExtraQuestionImages question={question} />
  if (!usesFigurePositionWrapper(pos, figureShown)) {
    return (
      <>
        {figure}
        {extras}
        {children}
      </>
    )
  }
  return (
    <>
      <div className="pq-figpos" data-image-position={pos}>
        {figure}
        {children}
      </div>
      {extras}
    </>
  )
}

/** The question's own figure: a library diagram, an uploaded image, or the described fallback. */
export function QuestionFigure({ question }) {
  const figure = resolveQuestionFigure(question)
  return (
    <>
      {figure.kind === 'diagram' && (
        <div className="pq-figure">
          <DiagramSvg libraryKey={figure.libraryKey} params={figure.params} alt="Question diagram" />
        </div>
      )}
      {figure.kind === 'image' && (
        <div className="pq-figure">
          <ZoomableImage src={figure.imageUrl} alt="Question illustration" fallbackText={question.diagramText} />
        </div>
      )}
      {/* The described-diagram fallback: a figure we could not draw. Mutually
          exclusive with an image, so it never needs a place beside one. */}
      {figure.kind === 'none' && question.diagramText && (
        <div className="pq-passage">{question.diagramText}</div>
      )}
    </>
  )
}

function Option({ question, index, chosen, revealed, correctIndex, onChoose, shaking }) {
  const options = Array.isArray(question?.options) ? question.options : []
  const opt = options[index]
  const isCorrect = revealed && correctIndex === index
  const isWrong = revealed && chosen === index && correctIndex !== index

  let cls = 'pq-opt'
  if (revealed) {
    if (isCorrect) cls += ' is-correct'
    else if (isWrong) cls += ' is-wrong'
    else cls += ' is-dim'
  } else if (chosen === index) {
    cls += ' is-chosen'
  }
  if (shaking) cls += ' is-shake'

  const label = optionText(opt)
  const letter = optionLetter(index)

  return (
    <button
      type="button"
      className={cls}
      disabled={revealed}
      aria-pressed={chosen === index}
      onClick={() => onChoose(index)}
      // The screen reader gets the verdict as words. Colour and a tick are the
      // sighted learner's; "Correct answer" is everyone's.
      aria-label={revealed
        ? `${letter}. ${label}. ${isCorrect ? 'Correct answer' : isWrong ? 'Your answer, wrong' : ''}`
        : `${letter}. ${label}`}
    >
      <span className="pq-k" aria-hidden="true">{letter}</span>
      <span className="pq-t">
        <OptionPicture question={question} index={index} />
        <RichContent
          value={richOptionValue(opt)}
          fallback={<span>{label}</span>}
        />
      </span>
      <span className="pq-mark" aria-hidden="true">
        {isCorrect ? <IconCheck size={20} /> : isWrong ? <IconX size={20} /> : null}
      </span>
    </button>
  )
}

export default function QuestionCard({
  question,
  index,
  chosen,
  revealed,
  correctIndex,
  onChoose,
  shakingIndex,
  readAloud,
  // The quiz runner passes the question's number to draw the game quizzes'
  // look: the question in a card, with an orange "Q46" badge beside it.
  // Without it (results review, Take a quiz) the card looks as it always did.
  numberBadge = null,
}) {
  if (!question) return null
  const options = Array.isArray(question.options) ? question.options : []
  // A question answered on the printed page: same key, same callbacks, drawn
  // as rings over the scan instead of an option list. See tickPageCore.js.
  const tickPage = hasTickPage(question)
  return (
    <div className={numberBadge ? 'pq-qwrap pq-qcard' : 'pq-qwrap'}>
      {/* First, as on the printed page: "Study the diagrams below." has to
          come before the diagrams, not after them. */}
      <QuestionInstruction question={question} />
      <QuestionStimulus question={question} />
      {(question.passage || question.passageJSON) && (
        <div className="pq-passage">
          <RichContent
            value={question.passageJSON ?? question.passage ?? ''}
            fallback={<p>{question.passage}</p>}
          />
        </div>
      )}

      {/* A tick-page question draws its own page (with the rings on it); its
          `imageUrl` is only a fallback for apps that cannot. */}
      <QuestionFigureAndStem question={question} showFigure={!tickPage}>
        <div className={numberBadge ? 'pq-stem has-badge' : 'pq-stem'}>
          {numberBadge ? <span className="pq-qbadge">Q{numberBadge}</span> : null}
          <RichContent
            value={question.textJSON ?? question.text ?? ''}
            fallback={<p>{questionText(question)}</p>}
          />
          {readAloud?.enabled && (
            <TextToSpeechButton
              id={`pq-q:${index}`}
              label="question"
              getText={() => questionText(question)}
              tts={readAloud}
            />
          )}
        </div>
      </QuestionFigureAndStem>

      {tickPage ? (
        <TickPageQuestion
          question={question}
          chosen={chosen}
          revealed={revealed}
          correctIndex={correctIndex}
          onChoose={onChoose}
          shakingIndex={shakingIndex}
        />
      ) : (
      <div className="pq-opts">
        {options.map((_, i) => (
          <Option
            key={i}
            question={question}
            index={i}
            chosen={chosen}
            revealed={revealed}
            correctIndex={correctIndex}
            onChoose={onChoose}
            shaking={shakingIndex === i}
          />
        ))}
        {options.length === 0 && (
          <p className="pq-hint-foot">This question has no options configured yet.</p>
        )}
      </div>
      )}
    </div>
  )
}
