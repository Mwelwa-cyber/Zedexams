import { useState } from 'react'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { useToast } from '../../../shared/components/Toast'
import { countRefusedPictures, openRefusedPictures } from '../lib/bankPicturesService'

const n = v => (Number(v) || 0).toLocaleString()
const pictures = v => `${n(v)} picture${v === 1 ? '' : 's'}`

/**
 * Pictures that say "Image unavailable" because the bank's copy was saved
 * without its key. Looking only counts, and opening them changes no question.
 *
 * @param {{disabled: boolean, onBusy: (busy: boolean) => void, onOpened: () => void}} props
 */
export default function PicturesPanel({ disabled, onBusy, onOpened }) {
  const toast = useToast()
  const [found, setFound] = useState(null)
  const [asking, setAsking] = useState(false)
  const [doing, setDoing] = useState('')
  const busy = disabled || Boolean(doing)

  async function work(words, fn) {
    setAsking(false)
    setDoing(words)
    onBusy(true)
    try {
      await fn()
    } catch (e) {
      console.warn('question bank pictures failed', e)
      toast.error('That did not work. Check your connection and try again.')
    }
    setDoing('')
    onBusy(false)
  }

  const look = () => work('Checking every picture…', async () => { setFound(await countRefusedPictures()) })

  const open = () => work('Opening the pictures. Keep this page open.', async () => {
    const done = await openRefusedPictures()
    toast.success(`${pictures(done.pictures)} opened.${done.failed ? ` ${n(done.failed)} did not work, so look again.` : ''}`)
    setFound({ ...done, pictures: done.failed, bank: 0, papers: 0 })
    onOpened()
  })

  return (
    <section aria-label="Pictures" className="space-y-3 rounded-2xl border theme-border bg-white p-4">
      <ConfirmDialog
        open={asking}
        variant="primary"
        title={`Open ${pictures(found?.pictures)}?`}
        message="Each picture gets back the key its link already carries. No question or paper changes, and nothing is deleted."
        confirmLabel={`Open ${n(found?.pictures)}`}
        onConfirm={open}
        onCancel={() => setAsking(false)}
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-72 space-y-1 text-sm text-gray-600" role="status">
          <p className="font-black text-gray-800">Pictures</p>
          {doing ? <p>{doing}</p> : !found ? (
            <p>Find the pictures that say “Image unavailable” but are still there. This only counts them.</p>
          ) : found.pictures ? (
            <p>
              {pictures(found.pictures)} in {n(found.questions)} question{found.questions === 1 ? '' : 's'} can be opened again
              {found.papers > 0 && ` (${n(found.papers)} of them in copied papers)`}.
            </p>
          ) : <p>No refused pictures are left.</p>}
          {!doing && found?.gone > 0 && <p>{pictures(found.gone)} cannot be opened, because the file is no longer there.</p>}
        </div>
        {found?.pictures > 0 ? (
          <Button variant="primary" size="md" disabled={busy} onClick={() => setAsking(true)}>Open {pictures(found.pictures)}</Button>
        ) : !found && <Button variant="primary" size="md" disabled={busy} onClick={look}>Look for pictures</Button>}
      </div>
    </section>
  )
}
