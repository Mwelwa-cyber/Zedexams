import { useState } from 'react'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { useToast } from '../../../shared/components/Toast'
import { bringPicturesBack, lookForPictures, undoShared } from '../lib/bankPicturesService'

const n = v => (Number(v) || 0).toLocaleString()
const pictures = v => `${n(v)} picture${v === 1 ? '' : 's'}`
const questions = v => `${n(v)} question${v === 1 ? '' : 's'}`
const back = shared => shared.pictures + shared.words

/** The findings, one line each. */
function linesOf({ refused, shared }) {
  const { unsure, lost, read } = shared
  return [
    refused.pictures > 0 && `${pictures(refused.pictures)} in ${questions(refused.questions)} can be opened again${refused.papers ? ` (${n(refused.papers)} of them in copied papers)` : ''}.`,
    refused.gone > 0 && `${pictures(refused.gone)} cannot be opened, because the file is no longer there.`,
    back(shared) > 0 && `${questions(back(shared))} can get back the map, picture or passage shared with other questions.`,
    shared.alone > 0 && `${questions(shared.alone)} stood alone in the paper, so nothing is missing there.`,
    unsure > 0 && `${questions(unsure)} may have lost one, but the papers they are in do not agree.`,
    lost > 0 && `${questions(lost)} may have lost one, but no paper has the same question now.`,
    unsure + lost > 0 && 'Those are never counted as copies.',
    unsure + lost > 0 && read && `The words were compared with ${questions(read.questions)} in ${n(read.papers)} paper${read.papers === 1 ? '' : 's'}.`,
  ].filter(Boolean)
}

/**
 * Pictures that say "Image unavailable" because the bank's copy was saved
 * without its key, and questions that lost a map or passage they shared with
 * others. Looking only counts.
 *
 * @param {{last?: object, disabled: boolean, onBusy: (busy: boolean) => void, onChanged: () => void}} props
 *   `last` is agentControl/qix.shared: the last time maps were brought back, while it can be undone.
 */
export default function PicturesPanel({ last, disabled, onBusy, onChanged }) {
  const toast = useToast()
  const [found, setFound] = useState(null)
  const [asking, setAsking] = useState(null) // 'bring' | 'undo' | null
  const [doing, setDoing] = useState('')
  const busy = disabled || Boolean(doing)

  async function work(words, fn) {
    setAsking(null)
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

  const look = () => work('Checking every picture…', async () => { setFound(await lookForPictures()) })

  const bring = () => work('Bringing them back. Keep this page open.', async () => {
    const done = await bringPicturesBack(found)
    const failed = done.refused.failed + done.shared.failed
    toast.success(`Done. ${pictures(done.refused.pictures)} opened, and ${questions(back(done.shared))} got a map or passage back.${failed ? ` ${n(failed)} did not work, so look again.` : ''}`)
    setFound(null)
    onChanged()
  })

  const undo = () => work('Taking them out again…', async () => {
    toast.success(`${questions(await undoShared(last.run))} put back as before.`)
    setFound(null)
    onChanged()
  })

  const lines = found ? linesOf(found) : []
  const visible = found ? found.refused.pictures + back(found.shared) : 0
  const canSave = visible > 0 || found?.shared.alone > 0
  return (
    <section aria-label="Pictures" className="space-y-3 rounded-2xl border theme-border bg-white p-4">
      <ConfirmDialog
        open={asking === 'bring'}
        variant="primary"
        title={visible ? 'Bring them back?' : 'Save what was checked?'}
        message={`${visible ? `${pictures(found?.refused.pictures)} will open again, and ${questions(back(found?.shared || { pictures: 0, words: 0 }))} get a map or passage back from the paper. ` : ''}The words, choices and answers stay as they are, no paper changes, and nothing is deleted.`}
        confirmLabel={visible ? 'Bring them back' : 'Save'}
        onConfirm={bring}
        onCancel={() => setAsking(null)}
      />
      <ConfirmDialog
        open={asking === 'undo'}
        variant="primary"
        title="Take the maps and passages out again?"
        message="The questions go back to how they were. The pictures that were opened stay open."
        confirmLabel="Undo it"
        onConfirm={undo}
        onCancel={() => setAsking(null)}
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-72 space-y-1 text-sm text-gray-600" role="status">
          <p className="font-black text-gray-800">Pictures</p>
          {doing ? <p>{doing}</p> : !found ? (
            <p>Find pictures that say “Image unavailable”, and maps or passages that questions lost. This only counts them.</p>
          ) : lines.length ? lines.map(line => <p key={line}>{line}</p>) : <p>No picture is missing.</p>}
        </div>
        {!found && <Button variant="primary" size="md" disabled={busy} onClick={look}>Look for pictures</Button>}
        {canSave && (
          <Button variant="primary" size="md" disabled={busy} onClick={() => setAsking('bring')}>{visible ? 'Bring them back' : 'Save what was checked'}</Button>
        )}
      </div>
      {last?.count > 0 && !doing && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
          <span>Last time {questions(last.count)} got a map or passage back.</span>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => setAsking('undo')}>Undo</Button>
        </div>
      )}
    </section>
  )
}
