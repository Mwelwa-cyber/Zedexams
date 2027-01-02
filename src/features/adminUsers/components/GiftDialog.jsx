import { useEffect, useState } from 'react'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { Gift } from '../../../shared/components/icons'
import { MAX_PER_GIFT, giftCountText } from '../../../engines/payment-engine/teacherGifts'
import { actionError, personName } from '../lib/accountActionsCore'
import { giftRows } from '../lib/giftCore'
import { giveTeacherGift } from '../services/giveGift'
import { loadUsage } from '../services/userRecord'

const stepper = 'theme-bg-subtle theme-border theme-text h-12 w-12 shrink-0 rounded-xl border text-xl font-black disabled:opacity-40'
const newGiftId = () => `gift-${Date.now().toString(36)}-${globalThis.crypto.getRandomValues(new Uint32Array(2)).join('-')}`

/**
 * Gift papers to a teacher: which studio, how many. The teacher is told in a
 * pop-up the next time they open ZedExams (TeacherGiftPopup).
 *
 * @param {object} person  the teacher's profile, with its id
 * @param {(gift: {tool: string, count: number, gifts: object}) => void} onGiven
 * @param {(tried: boolean) => void} onCancel  tried: a press got no clear answer, so
 *   what the page shows may be old
 */
export default function GiftDialog({ person, onGiven, onCancel }) {
  const [tool, setTool] = useState('')
  const [count, setCount] = useState('1')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // undefined: not known. The window works without it.
  const [meter, setMeter] = useState(undefined)
  // One id for as long as the window is open: pressing again after a lost
  // connection is the same gift to the server, never a second one.
  const [giftId] = useState(newGiftId)

  const { id } = person
  useEffect(() => {
    let gone = false
    loadUsage(id, person).then((m) => { if (!gone) setMeter(m) }).catch(() => {})
    return () => { gone = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for this person
  }, [id])

  // After a press with no clear answer the choice stays as it was: the gift may
  // have gone through, and a different one under the same id would be dropped.
  const fixed = busy || Boolean(error)
  const n = /^\d+$/.test(count) ? Number(count) : 0
  const fits = n >= 1 && n <= MAX_PER_GIFT
  const step = (by) => setCount(String(Math.min(MAX_PER_GIFT, Math.max(1, (n || 0) + by))))

  async function give() {
    setBusy(true)
    try {
      const { gifts } = await giveTeacherGift({ uid: id, tool, count: n, giftId })
      onGiven({ tool, count: n, gifts })
    } catch (e) {
      console.error('GiftDialog:', e)
      setError(`${actionError(e)} If you press Give again, it is still only one gift.`)
      setBusy(false)
    }
  }

  return (
    <ConfirmDialog
      open
      title={`Gift papers to ${personName(person)}`}
      icon={Gift}
      variant="primary"
      confirmLabel={tool && fits ? `Give ${giftCountText(tool, n)}` : 'Give'}
      confirmDisabled={!tool || !fits}
      loading={busy}
      onConfirm={give}
      onCancel={() => onCancel(Boolean(error))}
      message={(
        <div className="space-y-4">
          <p>Extra papers, on top of the plan. They are used after the plan’s own and do not run out at the end of the month.</p>
          <fieldset className="space-y-2">
            <legend className="mb-1 font-black theme-text">Which studio?</legend>
            {giftRows(person, meter).map((row) => (
              <label
                key={row.tool}
                className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 ${tool === row.tool ? 'theme-accent-bg border-current theme-accent-text' : 'theme-border theme-text'}`}
              >
                <input type="radio" name="gift-studio" value={row.tool} checked={tool === row.tool} onChange={() => setTool(row.tool)} disabled={fixed} />
                <span className="min-w-0">
                  <span className="block font-black">{row.name}</span>
                  <span className="block text-xs">{row.line}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div>
            <label htmlFor="gift-count" className="mb-1 block font-black theme-text">How many?</label>
            <div className="flex items-center gap-2">
              <button type="button" className={stepper} onClick={() => step(-1)} disabled={fixed || n <= 1} aria-label="One less">−</button>
              <input
                id="gift-count"
                type="text"
                inputMode="numeric"
                value={count}
                onChange={(e) => setCount(e.target.value.trim())}
                disabled={fixed}
                aria-invalid={!fits}
                aria-describedby="gift-count-most"
                className="theme-input h-12 w-16 rounded-xl border theme-border text-center text-base font-black"
              />
              <button type="button" className={stepper} onClick={() => step(1)} disabled={fixed || n >= MAX_PER_GIFT} aria-label="One more">+</button>
              <span id="gift-count-most" className="text-xs">{fits ? `up to ${MAX_PER_GIFT}` : `Type a number from 1 to ${MAX_PER_GIFT}.`}</span>
            </div>
          </div>
          {error && <p role="alert" className="font-bold text-danger">{error}</p>}
        </div>
      )}
    />
  )
}
