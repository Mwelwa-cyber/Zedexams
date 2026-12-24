/**
 * The end of a stage.
 *
 * Stars for ACCURACY, never speed — 3★ is every word right first time, 2★ is
 * most of them, 1★ is finishing. Time is recorded (My Progress and the weekly
 * report read it) and is never scored, because a spelling game that rewarded
 * speed would reward guessing.
 *
 * The three lists under the stars are the part that actually reports learning,
 * and they are three different facts rather than one:
 *
 *   MASTERED — words that crossed the line THIS stage. Mastery is three rights
 *   in three separate sessions, so this is a real claim and rare enough to be
 *   worth the celebration it gets.
 *
 *   ADDED TO YOUR TRICKY WORDS — words that were not on the list before. A word
 *   that was already tricky and was missed again is NOT here: listing it would
 *   tell a learner they had gone backwards when they had simply not got there
 *   yet.
 *
 *   COMING BACK — every unmastered word with the stage it returns in. This is
 *   the promise the whole spacing model makes, said out loud, so a learner
 *   knows the word is not gone and is not being punished for missing it.
 *
 * Playing the stage again is offered whenever there are stars left to win, and
 * the copy states the thing that makes replaying safe: nothing is lost by it.
 *
 * The card, its ring and its buttons are the shared FinishCard: the score, one
 * orange next step, then what is under it.
 */
import { Link } from 'react-router-dom'
import { TRICKY_STAGE } from '../lib/spellingMapCore'
import FinishCard from '../../../shared/components/FinishCard'
import { showTop } from '../lib/showTop'
import SignInButton from './SignInButton'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'

function BigStars({ count }) {
  return (
    <span className="lhx-sp-bigstars" role="img" aria-label={`${count} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={i < count ? '' : 'is-off'} aria-hidden="true">★</span>
      ))}
    </span>
  )
}

export default function SpellingResults({
  stage,
  summary,
  bestStreak = 0,
  previousStars = 0,
  hasNextStage = true,
  saveNote = null,
  askToSignIn = false,
  study = null,
  onNext,
  onReplay,
  onMap,
}) {
  const { stars, firstTryCorrect, words, mastered, addedTricky, returning } = summary
  const improved = stars > previousStars
  const isTricky = stage === TRICKY_STAGE
  const canGoOn = hasNextStage && !isTricky
  const canRetry = stars < 3 && !isTricky
  const retry = { label: `Play stage ${stage} again`, onClick: onReplay }
  const map = { label: 'Back to the map', onClick: onMap }

  return (
    <div className="lhx-sp-results" ref={showTop}>
      <LearnerPageTop back={{ label: 'Back to Stages', go: onMap }} title={isTricky ? 'Tricky words' : `Stage ${stage}`} />

      <div className="lhx-sp-win">
        <FinishCard
          percent={words ? (firstTryCorrect / words) * 100 : null}
          title={firstTryCorrect === 0 ? 'Good try. Let’s go again' : isTricky ? 'Practice done' : 'Stage cleared'}
          result={!isTricky && <BigStars count={stars} />}
          line={`${firstTryCorrect} of ${words} right first time${bestStreak > 1 ? ` · best streak ${bestStreak}` : ''}`}
          next={canGoOn ? { label: 'Next stage', onClick: onNext } : canRetry ? retry : map}
          // With both a next stage and a retry, the map is the quiet link in
          // sight, never one of the things behind "More".
          more={canGoOn && canRetry ? [retry] : [(canGoOn || canRetry) && map]}
          home={canGoOn && canRetry ? map : null}
          tucked={study ? <Link className="lhx-btn lhx-btn-second lhx-btn-block" to={study.to}>{study.label}</Link> : undefined}
        >
          {improved && previousStars > 0 && (
            <p className="lhx-sp-win-improved">Better than last time: {previousStars}★ → {stars}★</p>
          )}
          {!improved && previousStars > stars && (
            // Said explicitly, because a learner who scores worse on a replay
            // needs to know their rating did not drop. It is the thing that
            // makes practising safe.
            <p className="lhx-sp-win-kept">You keep your {previousStars}★ from before. Nothing is lost by replaying.</p>
          )}
          {canRetry && !(previousStars > stars) && (
            <p className="lhx-sp-win-kept">Three stars needs all {words} right first time. Playing again never loses a star.</p>
          )}
          {saveNote && <p className="lhx-sp-win-kept">{saveNote}</p>}
          {askToSignIn && <SignInButton look="second" />}
        </FinishCard>
      </div>

      {mastered.length > 0 && (
        <section className="lhx-sp-list">
          <h2>✓ Mastered: these are yours now</h2>
          {mastered.map((word) => (
            <p key={word} className="lhx-sp-list-row">
              {String(word).toLowerCase()}<em>3rd time right</em>
            </p>
          ))}
        </section>
      )}

      {addedTricky.length > 0 && (
        <section className="lhx-sp-list">
          <h2>📌 Added to your tricky words</h2>
          {addedTricky.map((word) => (
            <p key={word} className="lhx-sp-list-row">
              {String(word).toLowerCase()}<em>back in a couple of stages</em>
            </p>
          ))}
        </section>
      )}

      {returning.length > 0 && (
        <section className="lhx-sp-list">
          <h2>Coming back</h2>
          {returning.slice(0, 6).map((row) => (
            <p key={row.word} className="lhx-sp-list-row">
              {String(row.word).toLowerCase()}
              <em>{row.dueAt ? `stage ${row.dueAt}` : 'soon'}</em>
            </p>
          ))}
          {returning.length > 6 && <p className="lhx-sp-list-more">…and {returning.length - 6} more</p>}
        </section>
      )}
    </div>
  )
}
