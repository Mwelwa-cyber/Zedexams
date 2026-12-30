/**
 * /admin/voice — the text-to-speech control room.
 *
 * Four questions an operator actually has, in the order they matter:
 *   1. Is each provider connected and reachable?
 *   2. How many ElevenLabs credits are left? (their count, not ours)
 *   3. What did today's speech cost?
 *   4. Which voices exist, and what does each cost per million characters?
 *
 * The ticks decide which voices learners are offered.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import LeaveGuard from '../../../shared/components/LeaveGuard'
import { useToast } from '../../../shared/components/Toast'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import {
  buildOfferedPayload,
  catalogueRows,
  fetchTtsControlRoom,
  fetchTtsDay,
  messageFromError,
  offeredIds,
  previewVoice,
  saveOfferedVoices,
  summariseTtsDay,
} from '../lib/ttsControlRoom'
import { fetchSpeechSwitch, saveSpeechSwitch } from '../lib/speechSwitch'
import BlopNameCard from '../components/BlopNameCard'

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4,
})
const num = new Intl.NumberFormat('en-ZM')

function todayKey() {
  return new Date().toISOString().slice(0, 10)
}

function Card({ title, children, tone = 'neutral' }) {
  const border = tone === 'warn' ? 'border-amber-400' : 'border-transparent'
  return (
    <section className={`rounded-radius-md border-2 ${border} theme-bg-subtle p-4 mb-4`}>
      <h2 className="theme-text font-display font-black text-sm uppercase tracking-wider mb-3">{title}</h2>
      {children}
    </section>
  )
}

function Stat({ value, label, hint }) {
  return (
    <div className="min-w-0">
      <p className="theme-text font-display font-black text-2xl tabular-nums leading-none">{value}</p>
      <p className="theme-text-muted text-[11px] uppercase tracking-wider font-bold mt-1">{label}</p>
      {hint && <p className="theme-text-muted text-[10px] mt-0.5">{hint}</p>}
    </div>
  )
}

/** Codes and system messages, for whoever is asked to look. */
function Details({ children }) {
  return (
    <details className="min-w-0 text-xs theme-text-muted">
      <summary className="min-h-[44px] cursor-pointer px-1 leading-[44px] underline">Details</summary>
      <p className="break-all pb-1">{children}</p>
    </details>
  )
}

/** Providers price a million letters; an admin thinks in pages (about 2,000). */
function pricePer(usdPerMchar) {
  if (usdPerMchar == null) return 'price not known'
  return `about ${usd.format((usdPerMchar * 2000) / 1_000_000)} a page`
}

function StatusDot({ ok, label }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className={`inline-block h-2 w-2 rounded-full ${ok ? 'bg-emerald-500' : 'bg-slate-400'}`}
      />
      <span className="theme-text text-sm font-semibold">{label}</span>
    </span>
  )
}

export default function AdminVoice() {
  const [room, setRoom] = useState(null)
  const [day, setDay] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)

  // ── Voice picking ────────────────────────────────────────────────
  // `checked` mirrors the server's offered list until the admin touches
  // it; Save writes the whole list back and the server reports what it
  // dropped. `testText` feeds the per-voice "Say it" synthesis — the
  // spend an audition budget exists for.
  const [checked, setChecked] = useState([])
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testText, setTestText] = useState('Chipolopolo won at Levy Mwanawasa Stadium in Ndola.')
  const [speakingId, setSpeakingId] = useState(null)
  // Google Cloud TTS for learners (settings/speech). null = not read yet.
  const [googleOn, setGoogleOn] = useState(null)
  const [switching, setSwitching] = useState(false)
  const [asking, setAsking] = useState(false)
  const toast = useToast()
  const audioRef = useRef(null)
  const urlRef = useRef(null)

  const stopAudio = useCallback(() => {
    if (audioRef.current) { try { audioRef.current.pause() } catch { /* ignore */ } audioRef.current = null }
    if (urlRef.current) { try { URL.revokeObjectURL(urlRef.current) } catch { /* ignore */ } urlRef.current = null }
    setSpeakingId(null)
  }, [])
  useEffect(() => stopAudio, [stopAudio])

  const playUrl = useCallback((url, id, { revoke = false } = {}) => {
    stopAudio()
    const audio = new Audio(url)
    audioRef.current = audio
    if (revoke) urlRef.current = url
    setSpeakingId(id)
    const done = () => { if (audioRef.current === audio) stopAudio() }
    audio.onended = done
    audio.onerror = done
    audio.play().catch(done)
  }, [stopAudio])

  const toggleVoice = useCallback((id) => {
    setChecked((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]))
    setDirty(true)
  }, [])


  const save = useCallback(async () => {
    setSaving(true)
    try {
      const rows = catalogueRows(room)
      const payload = buildOfferedPayload(rows, checked)
      const r = await saveOfferedVoices(payload)
      setDirty(false)
      toast.success(
        payload.length === 0
          ? 'Saved. Learners get the standard Google voices.'
          : `Saved. Learners can choose from ${r.saved} voice${r.saved === 1 ? '' : 's'}.${r.dropped ? ` ${r.dropped} could not be used and ${r.dropped === 1 ? 'was' : 'were'} left out.` : ''}`,
      )
    } catch (err) {
      toast.error(messageFromError(err))
    } finally {
      setSaving(false)
    }
  }, [room, checked, toast])

  const sayIt = useCallback(async (row) => {
    const text = testText.trim().slice(0, 200)
    if (!text) return
    setSpeakingId(`busy:${row.id}`)
    try {
      const url = await previewVoice({
        voice: { id: row.id, provider: row.provider, label: row.label, lang: row.lang },
        text,
      })
      playUrl(url, row.id, { revoke: true })
    } catch (err) {
      setSpeakingId(null)
      toast.error(messageFromError(err))
    }
  }, [testText, playUrl, toast])

  // Ticks not saved yet survive a Refresh.
  const dirtyRef = useRef(false)
  useEffect(() => { dirtyRef.current = dirty }, [dirty])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    // The two reads are independent: the callable can fail (provider down)
    // while the Firestore rollups are perfectly readable, and a page that
    // showed neither because one failed would hide the spend numbers exactly
    // when something is wrong.
    const [roomRes, dayRes] = await Promise.allSettled([
      fetchTtsControlRoom(),
      fetchTtsDay(todayKey()),
    ])
    if (roomRes.status === 'fulfilled') {
      setRoom(roomRes.value)
      if (!dirtyRef.current) setChecked(offeredIds(roomRes.value))
    } else setError(messageFromError(roomRes.reason))
    setDay(dayRes.status === 'fulfilled' ? dayRes.value : null)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    fetchSpeechSwitch()
      .then(setGoogleOn)
      .catch(() => {})
  }, [])

  const flipGoogle = useCallback(async () => {
    const next = !googleOn
    setAsking(false)
    setSwitching(true)
    try {
      await saveSpeechSwitch(next)
      setGoogleOn(next)
      toast.success(next
        ? 'Google is on for learners again. It takes up to a minute to reach them.'
        : 'Google is off for learners. It takes up to a minute to reach them.')
    } catch (err) {
      toast.error(messageFromError(err))
    } finally {
      setSwitching(false)
    }
  }, [googleOn, toast])

  const elRate = room?.rates?.elevenlabs?.usdPerMchar ?? null
  const spend = summariseTtsDay(day || [], { usdPerMchar: elRate })
  const el = room?.providers?.elevenlabs
  const unpriced = room?.rates?.elevenlabs && room.rates.elevenlabs.priced === false

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto">
      <SeoHelmet title="Voice & speech" path="/admin/voice" noIndex />

      <header className="flex items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="theme-text font-display font-black text-2xl">Voice &amp; speech</h1>
          <p className="theme-text-muted text-sm">Who reads aloud to learners, and what it costs.</p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="rounded-radius-md border-2 border-[color:var(--text-muted)] min-h-[44px] px-4 text-sm font-bold theme-text disabled:opacity-50"
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>

      <LeaveGuard when={dirty} up="/admin/settings" />
      {error && <div className="mb-4"><ContentLoadError title="Could not load the voices" message={error} onRetry={load} /></div>}

      {!room ? (loading && <Skeleton height={160} />) : (
        <>
          {/* The unpriced warning sits ABOVE the numbers, because when it is
              showing, every cost on this page is wrong in the reassuring
              direction and the operator needs that before they read them. */}
          {unpriced && (
            <Card title="The ElevenLabs price is not set" tone="warn">
              <p className="theme-text text-sm">The costs below leave out what ElevenLabs charges.</p>
              <Details>{room.rates.elevenlabs.note}</Details>
            </Card>
          )}

          <Card title="Who reads aloud">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <StatusDot ok label="Google" />
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="theme-text text-sm font-bold">
                    For learners: {googleOn === null ? 'not known' : googleOn ? 'On' : 'Off'}
                  </span>
                  <button
                    type="button"
                    onClick={() => (googleOn ? setAsking(true) : flipGoogle())}
                    disabled={googleOn === null || switching}
                    aria-pressed={googleOn === true}
                    className="rounded-radius-md border-2 border-[color:var(--text-muted)] min-h-[44px] px-4 text-sm font-bold theme-text disabled:opacity-50"
                  >
                    {switching ? 'Saving…' : googleOn ? 'Switch off for learners' : 'Switch on for learners'}
                  </button>
                </div>
                <p className="theme-text-muted text-xs mt-1">
                  Off: learners hear recordings and the phone&rsquo;s own voice. Admins can still use Google.
                </p>
              </div>
              <div>
                <StatusDot
                  ok={Boolean(el?.reachable)}
                  label={
                    !el?.configured ? 'ElevenLabs: not connected'
                      : el?.reachable ? 'ElevenLabs: connected'
                        : 'ElevenLabs: not answering'
                  }
                />
                {(el?.error || el?.tier) && <Details>{[el.tier && `Plan: ${el.tier}`, el.error].filter(Boolean).join('. ')}</Details>}
              </div>
            </div>
          </Card>

          <BlopNameCard />

          {el?.configured && el?.reachable && el.characterLimit != null && (
            <Card title="ElevenLabs credits">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <Stat value={num.format(el.charactersRemaining ?? 0)} label="letters left" />
                <Stat
                  value={`${num.format(el.charactersUsed ?? 0)} / ${num.format(el.characterLimit)}`}
                  label="used"
                />
                <Stat
                  value={el.resetsAt ? new Date(el.resetsAt).toLocaleDateString('en-GB') : '—'}
                  label="starts again"
                />
              </div>
              <p className="theme-text-muted text-xs mt-3">
                ElevenLabs charges by the letter. This is their own count.
              </p>
            </Card>
          )}

          <Card title="Speech today">
            {day === null ? (
              <p className="theme-text-muted text-sm">Could not load today&rsquo;s speech. Refresh to try again.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <Stat value={usd.format(spend.costUsd)} label="spent (US dollars)" />
                <Stat value={num.format(spend.totalCalls)} label="times played" />
                <Stat
                  value={num.format(spend.cachedCalls)}
                  label="of them free"
                  hint={spend.savedUsd == null ? 'played again from a saved copy' : `saved ${usd.format(spend.savedUsd)}`}
                />
              </div>
            )}
          </Card>

          <Card title="Voices">
            {/* One test phrase for every "Say it" button. Auditioning is the
                one thing the endpoint's allow-list deliberately does not
                gate — hearing a voice is how it EARNS a place on the list.
                A full 200-char test costs ~$0.03 at ElevenLabs rates; the
                shared cache makes repeating the same phrase free. */}
            <label className="block mb-3">
              <span className="theme-text-muted text-sm font-bold">
                Words to try the voices with (a very small cost each time)
              </span>
              <input
                type="text"
                maxLength={200}
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                className="mt-1 w-full rounded-radius-md border-2 theme-border bg-transparent px-3 py-2 text-sm theme-text"
              />
            </label>
            <ul className="grid gap-3 sm:grid-cols-2">
              {catalogueRows(room).map((v) => (
                <li key={v.id} className="min-w-0 rounded-radius-md border theme-border theme-card p-3">
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={checked.includes(v.id)}
                      onChange={() => toggleVoice(v.id)}
                      aria-label={`Offer ${v.label} to learners`}
                      className="h-6 w-6 shrink-0"
                    />
                    <span className="min-w-0">
                      <span className="block break-words text-base font-black theme-text">{v.label}</span>
                      <span className="block text-sm theme-text-muted">
                        {v.provider === 'google' ? 'Google' : 'ElevenLabs'}
                        {v.unlisted ? ', not on their list right now' : ''} · {pricePer(v.usdPerMchar)}
                      </span>
                    </span>
                  </label>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => (speakingId === v.id ? stopAudio() : sayIt(v))}
                      disabled={speakingId === `busy:${v.id}` || !testText.trim()}
                      className="min-h-[44px] rounded-radius-md border-2 border-[color:var(--text-muted)] px-4 text-sm font-bold theme-text disabled:opacity-50"
                    >
                      {speakingId === `busy:${v.id}` ? 'Getting it…' : speakingId === v.id ? 'Stop' : 'Listen'}
                    </button>
                    {v.previewUrl && (
                      <button
                        type="button"
                        onClick={() => (speakingId === `sample:${v.id}` ? stopAudio() : playUrl(v.previewUrl, `sample:${v.id}`))}
                        className="min-h-[44px] rounded-radius-md border-2 border-[color:var(--text-muted)] px-4 text-sm font-bold theme-text"
                      >
                        {speakingId === `sample:${v.id}` ? 'Stop' : 'Free sample'}
                      </button>
                    )}
                    <Details>{v.id} ({v.sub})</Details>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={save}
                disabled={!dirty || saving}
                className="rounded-radius-md border-2 border-[color:var(--text-muted)] min-h-[44px] px-5 text-sm font-bold theme-text disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
              <p className="theme-text-muted text-xs flex-1 min-w-[200px]">
                {dirty
                  ? 'Not saved yet.'
                  : room?.offered?.configured
                    ? 'Learners can choose the voices with a tick. With no ticks they get the standard Google voices.'
                    : 'Nothing chosen yet, so learners get the standard Google voices.'}
              </p>
            </div>
            {room?.voices?.elevenlabsError && (
              <div className="mt-2">
                <p className="theme-text-muted text-sm">The ElevenLabs voices could not be loaded.</p>
                <Details>{room.voices.elevenlabsError}</Details>
              </div>
            )}
            {!room?.voices?.elevenlabs?.length && !room?.voices?.elevenlabsError && (
              <p className="theme-text-muted text-xs mt-2">
                ElevenLabs is not connected, so its voices are not listed.
              </p>
            )}
          </Card>
        </>
      )}
      <ConfirmDialog
        open={asking}
        title="Turn Google off for learners?"
        message="Learners will hear recorded words and notes, and the phone&rsquo;s own voice for the rest. In the Android app there is no phone voice, so anything without a recording will be silent there. You can turn it back on here."
        confirmLabel="Turn off"
        onConfirm={flipGoogle}
        onCancel={() => setAsking(false)}
      />
    </div>
  )
}
