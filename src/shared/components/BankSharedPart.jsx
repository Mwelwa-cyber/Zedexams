import RichContent from '../../editor/RichContent'
import DiagramSvg from '../../curriculum/diagrams/DiagramSvg'
import ZoomableImage from './ZoomableImage'

/**
 * The map, picture or passage a bank question shared with its neighbours in the
 * paper it came from (`passage` on the question, see utils/bankSharedPart.js).
 * Nothing when it had none.
 */
export default function BankSharedPart({ part }) {
  if (!part || typeof part !== 'object') return null
  return (
    <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-800">
      <p className="m-0 text-xs font-black text-gray-600">Comes with the question{part.title ? `: ${part.title}` : ''}</p>
      {part.instructions && <RichContent value={part.instructions} />}
      {part.imageDiagram?.libraryKey ? (
        <DiagramSvg libraryKey={part.imageDiagram.libraryKey} params={part.imageDiagram.params} alt={part.imageAlt || 'Diagram the question is about'} className="mx-auto max-h-60 w-full" />
      ) : part.imageUrl && (
        <ZoomableImage src={part.imageUrl} alt={part.imageAlt || 'Picture the question is about. Tap to open it.'} className="max-h-60 w-full rounded-xl object-contain" />
      )}
      {part.text && <div className="max-h-60 overflow-y-auto"><RichContent value={part.text} /></div>}
    </div>
  )
}
