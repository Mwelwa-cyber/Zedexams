import RoundPage from '../components/RoundPage'
import WordGame from '../components/WordGame'
import { WORD_GAME } from '../lib/wordGame'

/** A word is said: find its first sound, its next and its last. */
export default function ZedphonicsWordsPage() {
  return <RoundPage game={WORD_GAME} Game={WordGame} />
}
