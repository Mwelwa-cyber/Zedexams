import PictureGame from '../components/PictureGame'
import RoundPage from '../components/RoundPage'
import { PICTURE_GAME } from '../lib/pictureGame'

/** A word to read and three pictures: tap the one that matches. */
export default function ZedphonicsPicturesPage() {
  return <RoundPage game={PICTURE_GAME} Game={PictureGame} />
}
