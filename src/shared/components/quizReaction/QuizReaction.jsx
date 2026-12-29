/**
 * A character reacting to a quiz answer: Zing, Chipo or Madam Mwila, taking
 * turns by `seed` (see quizReactionCore.js). `act` is another of Zing's moves
 * for the same moment (three right answers in a row).
 *
 * Chipo and Madam Mwila are animated SVGs. They are inlined (Vite `?raw`) and
 * not shown through <img>, because the browser shares one animation clock
 * between every <img> of the same file, so a second right answer would show a
 * finished animation instead of a fresh cheer. Remounting the inline markup
 * (keyed below) restarts it every time. The markup is our own static file,
 * bundled at build time; nothing in it comes from a user.
 *
 * Purely decorative: the verdict is always said in words next to it, so the
 * whole thing is aria-hidden. Each SVG holds its own prefers-reduced-motion
 * rule and shows a still pose instead.
 */
import ZingFriend from '../../characters/ZingFriend'
import { reactionFor } from './quizReactionCore'
import chipoCorrect from './art/chipo-correct.svg?raw'
import chipoWrong from './art/chipo-wrong.svg?raw'
import mwilaCorrect from './art/mwila-correct.svg?raw'
import mwilaWrong from './art/mwila-wrong.svg?raw'
import './quizReaction.css'

const ART = {
  'chipo-correct': chipoCorrect,
  'chipo-wrong': chipoWrong,
  'mwila-correct': mwilaCorrect,
  'mwila-wrong': mwilaWrong,
}

export default function QuizReaction({ pose = 'neutral', seed = 0, character, act, className = '' }) {
  const r = reactionFor({ pose, seed, character })
  const cls = `qr qr-${r.character} qr-${r.pose} ${className}`.trim()

  if (r.kind === 'zing') {
    return (
      <span className={cls} aria-hidden="true" data-character={r.character}>
        <ZingFriend key={seed} act={act || r.act} />
      </span>
    )
  }

  return (
    <span
      key={`${r.art}-${seed}`}
      className={cls}
      aria-hidden="true"
      data-character={r.character}
      dangerouslySetInnerHTML={{ __html: ART[r.art] }}
    />
  )
}
