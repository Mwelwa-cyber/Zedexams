/**
 * /admin/puff-answers: the answers Puff has saved. Every teacher who asks the
 * same gets the same one, so a wrong one is corrected here once.
 *
 * Reading, correcting and removing use no AI. Listen records an answer that has
 * no recording yet, which uses ElevenLabs credits once (functions/puffAsk).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import { useToast } from '../../../shared/components/Toast'
import { PLANS, askPuff, setTryPlan, soundOf, tryPlan } from '../../../services/puffAsk'

const num = new Intl.NumberFormat('en-ZM')
const SHAPE = 'rounded-radius-md border-2 border-[color:var(--text-muted)] min-h-[44px] px-4 text-sm font-bold disabled:opacity-50'
const BUTTON = `${SHAPE} theme-text`
const CHOSEN = `${SHAPE} theme-accent-fill theme-on-accent`
const CARD = 'rounded-radius-md border-2 border-transparent theme-bg-subtle p-4 mb-4'
const FIELD = 'w-full min-h-[44px] rounded-radius-md border-2 theme-border bg-transparent px-3 py-2 text-sm theme-text'
const NAMES = { free: 'Free', trial: 'Trial', pro: 'Pro', max: 'Max' }
const MOST = 480 // functions/puffAsk/askCore.js
const LEAST = 12
const WHY = { day: 'Today’s voice limit is reached.', month: 'This month’s voice limit is reached.', resting: 'This month’s AI limit is used up.' }

function Saved({ item, onDone }) {
  const toast = useToast()
  const [text, setText] = useState(null) // while it is being corrected
  const [busy, setBusy] = useState('')
  const [asking, setAsking] = useState(false)
  const audio = useRef(null)
  const stop = () => { audio.current?.pause(); if (audio.current) URL.revokeObjectURL(audio.current.src); audio.current = null }
  useEffect(() => stop, [])
  const removed = item.status !== 'ready'

  const act = async (data, done) => {
    setBusy(data.do)
    try { await askPuff({ ...data, id: item.id }); toast.success(done); setText(null); await onDone() } catch { toast.error('That was not saved. Check your connection and try again.') } finally { setBusy('') }
  }
  const listen = async () => {
    setBusy('voice')
    try {
      const reply = await askPuff({ do: 'voice', id: item.id })
      if (reply.status !== 'ready') { toast.error(WHY[reply.why] ?? 'It could not be recorded just now.'); return }
      stop()
      audio.current = new Audio(URL.createObjectURL(soundOf(reply)))
      await audio.current.play()
      if (!item.hasVoice) await onDone()
    } catch { toast.error('It could not be played just now.') } finally { setBusy('') }
  }

  return (
    <li className={`${CARD} mb-3 ${removed ? 'opacity-70' : ''}`}>
      <p className="theme-text font-bold break-words">{item.question}</p>
      {text === null
        ? <p className="theme-text text-sm mt-1 break-words">{item.answer}</p>
        : (
          <label className="block mt-2">
            <span className="theme-text-muted text-xs font-bold">What Puff says ({text.trim().length} of {MOST} letters). It is recorded again the next time somebody hears it.</span>
            <textarea rows={4} maxLength={MOST} value={text} onChange={(e) => setText(e.target.value)} className={`${FIELD} mt-1`} />
          </label>
        )}
      <p className="theme-text-muted text-xs mt-2">
        {[item.part ?? 'No page', `Asked again ${num.format(item.heard)} time${item.heard === 1 ? '' : 's'}`, item.hasVoice ? 'Recorded' : 'Not recorded yet', item.byAdmin && 'Corrected by an admin', removed && 'Removed'].filter(Boolean).join(' · ')}
      </p>
      {item.pageChanged && !removed && <p className="theme-text text-xs font-bold mt-1">Page changed: read this one again. Saving it, changed or not, takes this note away.</p>}
      <div className="flex flex-wrap gap-2 mt-3">
        {text === null ? (
          <>
            <button type="button" className={BUTTON} disabled={Boolean(busy)} onClick={listen}>{busy === 'voice' ? 'Getting it…' : item.hasVoice ? 'Listen' : 'Record and listen'}</button>
            <button type="button" className={BUTTON} disabled={Boolean(busy)} onClick={() => setText(item.answer)}>Correct</button>
            {removed
              ? <button type="button" className={BUTTON} disabled={Boolean(busy)} onClick={() => act({ do: 'restore' }, 'Puff gives this answer again.')}>Bring back</button>
              : <button type="button" className={BUTTON} disabled={Boolean(busy)} onClick={() => setAsking(true)}>Remove</button>}
          </>
        ) : (
          <>
            <button type="button" className={BUTTON} disabled={Boolean(busy) || text.trim().length < LEAST} onClick={() => act({ do: 'change', answer: text }, 'Saved. Teachers get this answer from now on.')}>{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" className={BUTTON} disabled={Boolean(busy)} onClick={() => setText(null)}>Cancel</button>
          </>
        )}
      </div>
      <ConfirmDialog
        open={asking}
        title="Remove this answer?"
        message="Teachers do not get it any more. The next one who asks this gets a new answer. You can bring this one back."
        confirmLabel="Remove"
        onConfirm={() => { setAsking(false); act({ do: 'remove' }, 'Removed. You can bring it back here.') }}
        onCancel={() => setAsking(false)}
      />
    </li>
  )
}

/** An admin has no plan, so they choose the one to try Puff with. Kept on this device. */
function TryAs({ limits }) {
  const toast = useToast()
  const [plan, setPlan] = useState(tryPlan)
  const [left, setLeft] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let here = true
    askPuff({ do: 'left' }).then((r) => { if (here) setLeft(r.left) }).catch(() => { if (here) setLeft(null) })
    return () => { here = false }
  }, [plan])
  const choose = (next) => { setTryPlan(next); setPlan(next) }
  const again = async () => {
    setBusy(true)
    try { setLeft((await askPuff({ do: 'again' })).left); toast.success('Your count starts again.') } catch { toast.error('That did not work. Try again.') } finally { setBusy(false) }
  }
  return (
    <section className={CARD}>
      <h2 className="theme-text font-display font-black text-sm uppercase tracking-wider mb-2">Try Puff as</h2>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Plan to try Puff as">
        {PLANS.map((id) => (
          <button key={id} type="button" aria-pressed={(plan ?? 'max') === id} className={(plan ?? 'max') === id ? CHOSEN : BUTTON} onClick={() => choose(id)}>
            {NAMES[id]} · {limits[id]} a day
          </button>
        ))}
      </div>
      <p className="theme-text-muted text-xs mt-2">Then open Teacher view and press Puff. Only your own count, on this device&rsquo;s choice: no teacher is changed.</p>
      <div className="flex flex-wrap items-center gap-3 mt-3">
        <span className="theme-text text-sm tabular-nums">{left === null ? '' : `You have ${left} left today.`}</span>
        <button type="button" className={BUTTON} disabled={busy} onClick={again}>Start my count again</button>
      </div>
    </section>
  )
}

export default function AdminPuffAnswers() {
  const [data, setData] = useState(null) // the list, or 'error'
  const [typed, setTyped] = useState('')
  const [only, setOnly] = useState('ready')
  const load = useCallback(() => askPuff({ do: 'list' }).then(setData).catch(() => setData((was) => (was && was !== 'error' ? was : 'error'))), [])
  useEffect(() => { load() }, [load])

  const words = typed.toLowerCase().split(/\s+/).filter(Boolean)
  const all = data && data !== 'error' ? data.answers : []
  const fits = { ready: (a) => a.status === 'ready', changed: (a) => a.status === 'ready' && a.pageChanged, removed: (a) => a.status !== 'ready' }
  const seen = all.filter(fits[only]).filter((a) => { const text = `${a.question} ${a.answer} ${a.part ?? ''}`.toLowerCase(); return words.every((w) => text.includes(w)) })
  return (
    <div className="max-w-3xl">
      <SeoHelmet title="Puff’s answers" noIndex />
      <h1 className="theme-text font-display font-black text-2xl mb-1">Puff&rsquo;s answers</h1>
      <p className="theme-text-muted text-sm mb-4">What Puff has told teachers about ZedExams. Everybody who asks the same gets the same answer, so correct a wrong one here once.</p>
      {data === null && <Skeleton height={160} />}
      {data === 'error' && <ContentLoadError onRetry={() => { setData(null); load() }} />}
      {data && data !== 'error' && (
        <>
          <TryAs limits={data.limits} />
          <section className={CARD}>
            <h2 className="theme-text font-display font-black text-sm uppercase tracking-wider mb-2">Puff&rsquo;s voice</h2>
            <p className="theme-text text-sm tabular-nums">
              ElevenLabs credits for new answers: {num.format(data.voice.today)} of {num.format(data.voice.creditsPerDay)} today, {num.format(data.voice.month)} of {num.format(data.voice.creditsPerMonth)} this month. {num.format(data.voice.voices)} recorded in all.
            </p>
            <p className="theme-text-muted text-xs mt-1">Each answer is recorded once, when a teacher first hears it. At the limit a new answer has words only.</p>
          </section>
          <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Which answers">
            {[['ready', 'In use'], ['changed', 'Page changed'], ['removed', 'Removed']].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={only === id} className={only === id ? CHOSEN : BUTTON} onClick={() => setOnly(id)}>{label} ({all.filter(fits[id]).length})</button>
            ))}
          </div>
          <label className="block mb-3">
            <span className="sr-only">Search the answers</span>
            <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search, such as register or print" className={FIELD} />
          </label>
          {seen.length === 0 && <p className="theme-text-muted text-sm">{all.length === 0 ? 'No answers yet. They come here as teachers ask.' : 'Nothing here fits.'}</p>}
          <ul>{seen.map((item) => <Saved key={item.id} item={item} onDone={load} />)}</ul>
          {data.more && <p className="theme-text-muted text-xs">Only the newest {all.length} are shown.</p>}
        </>
      )}
    </div>
  )
}
