import { PICTURES, pictureUrl } from '../lib/zedphonicsContent'
import WordDrawing from './WordDrawing'

/**
 * One picture by its name. Always decorative here: the button or panel around
 * it carries the label, so a screen reader never hears the word twice, or
 * before the child has read it.
 */
export default function Picture({ name }) {
  const pic = PICTURES[name]
  if (!pic) return null
  if (pic.drawing) return <WordDrawing name={pic.drawing} />
  return <img className="zph-pic" src={pictureUrl(pic.file)} alt="" draggable="false" />
}
