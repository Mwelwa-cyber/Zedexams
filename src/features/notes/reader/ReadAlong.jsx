/**
 * ReadAlong — the note's "Listen" button and player.
 *
 * Plays the note's recorded reading (noteReadings.js) and lights up each
 * word as it is spoken, karaoke style, in two places:
 *
 *   • In the note itself, with the CSS Custom Highlight API: a Range over
 *     the word, painted by `::highlight(zx-read-along)`. Nothing in the
 *     note's DOM is wrapped or changed, so the layout, the keyword
 *     bubbles and the stacked fractions are exactly as they were. Where
 *     the API is missing (older browsers and webviews) this part is
 *     simply skipped.
 *   • In the player's caption line, which shows the sentence being read
 *     with its current word marked. This also covers words the reading
 *     says that are not on screen (a Learn section not opened yet).
 *
 * Nothing loads until the learner presses Listen: the audio element gets
 * its src on that press, and the word timings are fetched then. play()
 * is called inside the press itself so phones and the Android webview
 * allow the sound.
 */
import { createContext, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import {
  activeWordIndex,
  alignWords,
  backToSentence,
  captionRange,
  parseReadingWords,
  spokenIndexForPageWord,
  spokenNorm,
  tokenizeText,
} from './readAlongCore'
import { readingLength } from './noteReadings'
import { scrollBehavior } from './noteScroll'
import { claimAudio, releaseAudio } from './noteAudio'
import { cachedReading, downloadReading, forgetReading } from './noteAudioStore'

const HIGHLIGHT = 'zx-read-along'

/** (clipKey) → recorded clip URL or null, for the note being read. */
export const WordClipContext = createContext(null)
const SKIP = '[aria-hidden="true"], .lhx-mixed, script, style'

const timingCache = new Map()

/** `source`: the timings file's address, or its data (a downloaded reading). */
async function loadTimings(source) {
  if (source && typeof source === 'object') {
    const own = parseReadingWords(source)
    if (!own) throw new Error('timings empty')
    return own
  }
  const url = source
  if (timingCache.has(url)) return timingCache.get(url)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`timings ${res.status}`)
  const words = parseReadingWords(await res.json())
  if (!words) throw new Error('timings empty')
  timingCache.set(url, words)
  return words
}

const isBlobUrl = (u) => typeof u === 'string' && u.startsWith('blob:')

/** Frees the object URL a downloaded or device-kept reading plays from. */
function revoke(s) {
  if (typeof URL?.revokeObjectURL === 'function' && isBlobUrl(s?.audio)) URL.revokeObjectURL(s.audio)
}

export function highlightSupported() {
  return typeof CSS !== 'undefined' && Boolean(CSS.highlights)
    && typeof Highlight === 'function' && typeof Range === 'function'
}

/** The words on the page, in reading order, with where each one is. */
export function collectPageWords(roots) {
  const out = []
  for (const root of roots) {
    if (!root) continue
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    })
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const t of tokenizeText(node.nodeValue)) out.push({ node, start: t.start, end: t.end, norm: t.norm })
    }
  }
  return out
}

/** What the bar says when the recording ends. A reading of only part of
 * a note says so, so silence after it isn't taken for a fault. */
export function endedText(reading) {
  const part = reading?.part
  if (part && !/whole|all of/i.test(part)) {
    return `${reading.voice || 'The reading'} has read ${part}. The rest of this note is not recorded yet. Press ▶ to hear it again.`
  }
  return 'Finished. Press ▶ to hear it again.'
}

function clearHighlight() {
  if (highlightSupported()) CSS.highlights.delete(HIGHLIGHT)
}

/** The text position under a tap: { node, offset } in a text node, or null. */
function caretAt(x, y) {
  if (typeof document === 'undefined') return null
  if (typeof document.caretPositionFromPoint === 'function') {
    const p = document.caretPositionFromPoint(x, y)
    if (p?.offsetNode?.nodeType === 3) return { node: p.offsetNode, offset: p.offset }
  }
  if (typeof document.caretRangeFromPoint === 'function') {
    const r = document.caretRangeFromPoint(x, y)
    if (r?.startContainer?.nodeType === 3) return { node: r.startContainer, offset: r.startOffset }
  }
  return null
}

/** True when the audio can jump to `t` without fetching again. */
function canSeek(a, t) {
  const r = a.seekable
  if (!r || typeof r.length !== 'number') return false
  for (let i = 0; i < r.length; i += 1) if (t >= r.start(i) && t <= r.end(i)) return true
  return false
}

/** True unless the word's box is known and the tap is clearly off it
 * (a tap in the margin beside a line, not on a word). */
function tapIsOnWord(pw, x, y) {
  if (x == null || y == null || typeof Range !== 'function') return true
  const r = new Range()
  r.setStart(pw.node, pw.start)
  r.setEnd(pw.node, pw.end)
  const box = r.getBoundingClientRect?.()
  if (!box || (!box.width && !box.height)) return true
  const slack = 6
  return x >= box.left - slack && x <= box.right + slack && y >= box.top - slack && y <= box.bottom + slack
}

/**
 * The tap-to-explore card the reading has reached, so its card opens by
 * itself (`{ key, n }`; n changes so the same card can be asked again).
 */
export const ReadFocusContext = createContext(null)

/**
 * `startAt(spokenNorms)` → the spoken word Listen should start from (a
 * learner coming back carries on at their section), with `resumeLabel`
 * naming that section; without it Listen starts at the beginning.
 * `onStart` runs on every press that starts the reading. `ref` gets
 * `readFromPoint(x, y)`: while listening is on (the learner pressed
 * Listen and hasn't turned it off), start the reading at the tapped word;
 * with listening off a tap does nothing, so a learner can just read.
 * `readFromElement(el)`: start at that element's words (a deliberate
 * "Read from here" press, so it works either way).
 */
export default function ReadAlong({ reading: given, getRoots, onMissing, onLeaveCard, startAt = null, resumeLabel = null, onStart = null, locked = false, onLocked = null, ref = null }) {
  // The note is checked against the server on every open, and comes back as
  // a new object with the same reading in it. Only a reading that really
  // differs may count as a new one: the player drops its sound and timings
  // for that, which in the middle of listening loses the highlight.
  const readingKey = given ? JSON.stringify(given) : ''
  const reading = useMemo(() => (readingKey ? JSON.parse(readingKey) : null), [readingKey])
  const audioRef = useRef(null)
  // Where the sound and timings play from. A reading kept in the locked
  // Storage folder (`audioPath`) has none until it is downloaded or found
  // on the device; any other reading plays from its own addresses.
  const srcRef = useRef(null)
  const blobRef = useRef(false) // the whole file was fetched so it can seek (applySeek)
  const [dl, setDl] = useState('none') // none | downloading | ready | failed
  const wordsRef = useRef(null)
  const pageRef = useRef({ dirty: true, words: [], map: [], askedAt: -99 })
  const rafRef = useRef(0)
  const lastScrollRef = useRef(0)
  const readInRef = useRef(null) // the picture card the voice has read in
  const activeRef = useRef(-1)
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState('idle') // idle | loading | playing | paused | ended | error
  const [active, setActive] = useState(-1)
  const [progress, setProgress] = useState(0)
  const [words, setWords] = useState(null)
  const [notice, setNotice] = useState('')
  // It plays for this visit, but the phone was too full to keep it.
  const [noRoom, setNoRoom] = useState(false)
  // "Read from here" pressed on a word before the reading is on the device:
  // { el, label }. The press downloads it, a bar says so, and its ▶ then
  // reads from that word. Without this the download ran out of sight, and
  // the Listen press that followed read from the top of the note.
  const [waiting, setWaiting] = useState(null)
  const seekRef = useRef(null) // a start time waiting for the audio to load

  // Counts readings, so a download that ends after the reading changed (or
  // the note closed) is not handed to the next one.
  const readingNoRef = useRef(0)

  // Find the reading's sound and timings. A locked account never gets
  // them, and a copy kept from when it had a plan is removed, so an ended
  // plan does not leave the recording playable on the phone.
  useEffect(() => {
    let alive = true
    readingNoRef.current += 1
    srcRef.current = null
    wordsRef.current = null
    // The element keeps the sound it was given: without this a replaced
    // recording went on playing, against the new one's word timings.
    const audio = audioRef.current
    if (audio?.getAttribute('src')) {
      audio.pause()
      audio.removeAttribute('src')
      cancelAnimationFrame(rafRef.current)
      clearHighlight()
      activeRef.current = -1
      seekRef.current = null
      blobRef.current = false
      setOpen(false)
      setStatus('idle')
      setActive(-1)
      setProgress(0)
      setWords(null)
      setNotice('')
    }
    setDl('none')
    setNoRoom(false)
    setWaiting(null)
    if (!reading) return undefined
    if (!reading.audioPath) {
      srcRef.current = { audio: reading.audio, words: reading.words }
      setDl('ready')
      return undefined
    }
    if (locked) {
      forgetReading(reading)
      return undefined
    }
    cachedReading(reading).then((s) => {
      if (!s) return
      if (!alive || srcRef.current) { revoke(s); return }
      srcRef.current = s
      setDl('ready')
    })
    return () => {
      alive = false
      // The object URL (from the device's copy or a download) belongs to
      // this reading only.
      const s = srcRef.current
      srcRef.current = null
      if (s) revoke(s)
    }
  }, [reading, locked])

  const download = () => {
    if (dl === 'downloading' || !reading?.audioPath) return
    setDl('downloading')
    setNotice('')
    const no = readingNoRef.current
    downloadReading(reading)
      .then((s) => {
        if (no !== readingNoRef.current) { revoke(s); return }
        srcRef.current = s
        setDl('ready')
        setNoRoom(Boolean(s.noRoom))
      })
      .catch(() => { if (no === readingNoRef.current) setDl('failed') })
  }

  // The page under the reading changes (a Learn section opens, Revise
  // re-lays the note, a reading setting changes): match again lazily.
  useEffect(() => {
    if (!open) return undefined
    const roots = (getRoots?.() || []).filter(Boolean)
    if (typeof MutationObserver !== 'function' || roots.length === 0) return undefined
    const obs = new MutationObserver(() => { pageRef.current.dirty = true })
    roots.forEach((r) => obs.observe(r, { childList: true, subtree: true, characterData: true }))
    return () => obs.disconnect()
  }, [open, getRoots])

  // The player bar sits over the bottom of the page: make room for it so
  // the note's last lines can still be scrolled clear of it.
  const barShown = open || Boolean(waiting)
  useEffect(() => {
    if (!barShown) return undefined
    document.body.classList.add('lhx-listening')
    return () => document.body.classList.remove('lhx-listening')
  }, [barShown])

  // A learner who scrolls by hand is reading somewhere else on purpose:
  // the highlight stops pulling the page along for a few seconds.
  useEffect(() => {
    if (!open) return undefined
    const mark = () => { lastScrollRef.current = Date.now() }
    const evs = ['wheel', 'touchmove', 'keydown']
    evs.forEach((e) => window.addEventListener(e, mark, { passive: true }))
    return () => evs.forEach((e) => window.removeEventListener(e, mark))
  }, [open])

  // The page's words, matched to the reading's (again if the page changed).
  const alignPage = useCallback(() => {
    const page = pageRef.current
    const spoken = wordsRef.current
    if (page.dirty && spoken) {
      page.words = collectPageWords((getRoots?.() || []).filter(Boolean))
      page.map = alignWords(spoken.map((w) => spokenNorm(w.text)), page.words.map((w) => w.norm))
      page.dirty = false
      page.askedAt = -99
    }
    return page
  }, [getRoots])

  const paint = useCallback((i) => {
    if (!highlightSupported()) return
    const spoken = wordsRef.current
    if (!spoken || i < 0) { clearHighlight(); return }
    const page = alignPage()
    const hit = page.words[page.map[i]]
    if (!hit || !hit.node.isConnected) {
      clearHighlight()
      // The voice has reached words that are not on screen: a Learn
      // section not opened yet, or a picture card still closed. Ask the
      // note to open it (once per change of page, or every few words).
      if (onMissing && i - page.askedAt >= 3) {
        page.askedAt = i
        onMissing(spoken.map((w) => spokenNorm(w.text)), i)
      }
      return
    }
    // The voice has moved on from an open picture card to the page. Only
    // once it has read in the card: a card opens a word or two early (as
    // the voice ends the line before it), and in Revise those last words
    // are on the page too, so leaving straight away shut it again.
    // (A card is told apart by its name: the next card can reuse the
    // same sheet on the page.)
    const sheet = onLeaveCard && document.querySelector('.lhx-organ-sheet')
    const card = sheet && sheet.getAttribute('aria-label')
    if (sheet && sheet.contains(hit.node)) readInRef.current = card
    else if (sheet && readInRef.current === card) onLeaveCard()
    const range = new Range()
    range.setStart(hit.node, hit.start)
    range.setEnd(hit.node, hit.end)
    CSS.highlights.set(HIGHLIGHT, new Highlight(range))
    if (Date.now() - lastScrollRef.current < 4000) return
    const rect = range.getBoundingClientRect?.()
    const h = window.innerHeight || 0
    if (rect && h && (rect.top < 96 || rect.bottom > h - 150)) {
      window.scrollBy?.({ top: rect.top - h * 0.35, behavior: scrollBehavior() })
    }
  }, [alignPage, onMissing, onLeaveCard])

  const tick = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    const t = audio.currentTime
    const i = activeWordIndex(wordsRef.current, t)
    if (i !== activeRef.current) {
      activeRef.current = i
      paint(i)
      setActive(i)
    } else if (pageRef.current.dirty && i >= 0) {
      paint(i) // a section or card just opened under the current word
    }
    const d = audio.duration || reading?.seconds || 0
    setProgress(d ? Math.min(1, t / d) : 0)
    if (!audio.paused && !audio.ended) rafRef.current = requestAnimationFrame(tick)
  }, [paint, reading])

  const stopLoop = () => { cancelAnimationFrame(rafRef.current); rafRef.current = 0 }

  useEffect(() => () => {
    readingNoRef.current += 1
    stopLoop()
    clearHighlight()
    const audio = audioRef.current
    if (audio) { audio.pause(); releaseAudio(audio) }
  }, [])

  const ensureWords = () => {
    if (wordsRef.current) return Promise.resolve(wordsRef.current)
    return loadTimings(srcRef.current?.words).then((w) => {
      wordsRef.current = w
      pageRef.current.dirty = true
      setWords(w)
      return w
    })
  }

  const go = (audio) => {
    claimAudio(audio)
    setStatus((s) => (s === 'idle' || s === 'ended' || s === 'error' ? 'loading' : s))
    const p = audio.play()
    if (p && typeof p.catch === 'function') {
      p.catch((err) => {
        // Paused before the sound had started: that is not a fault.
        if (err?.name === 'AbortError') setStatus((s) => (s === 'loading' ? 'paused' : s))
        else setStatus('error')
      })
    }
  }

  // Some servers send the recording only from its start (no byte
  // ranges), and then the audio can't jump ahead. When that happens the
  // whole file (about 1 MB) is fetched once and played from memory, where
  // every place can be reached.
  const applySeek = () => {
    const a = audioRef.current
    const t = seekRef.current
    if (!a || t == null || !(a.readyState >= 1)) return
    if (t === 0 || canSeek(a, t)) {
      if (Math.abs(a.currentTime - t) > 0.3) a.currentTime = t
      return
    }
    // A downloaded reading is in memory already: there is nothing to fetch
    // again, and the site's security policy refuses to fetch a blob: address.
    if (isBlobUrl(srcRef.current?.audio)) { a.currentTime = t; return }
    if (blobRef.current || typeof fetch !== 'function' || typeof URL?.createObjectURL !== 'function') return
    blobRef.current = true
    a.pause()
    fetch(srcRef.current?.audio)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`audio ${r.status}`))))
      .then((blob) => {
        a.src = URL.createObjectURL(blob)
        go(a)
      })
      .catch(() => setStatus('error'))
  }

  const seekTo = (audio, t) => {
    const at = Math.max(0, t)
    seekRef.current = at
    try { audio.currentTime = at } catch { /* applied once the audio has loaded */ }
    activeRef.current = -2 // repaint at the new place
    applySeek()
  }

  /**
   * Starts the reading. `pick(words)` → the spoken word to start at, or
   * -1 when there is nothing to read there (the reading then stops with
   * `missText`). Without `pick` it plays on from where it is.
   */
  const start = (pick = null, missText = '') => {
    const audio = audioRef.current
    if (!audio || !reading) return
    // Not for this account: the press asks for a plan, and nothing loads.
    if (locked) { onLocked?.(); return }
    // Not on the device yet: this press downloads it (a phone only lets
    // sound start inside a tap, so playing waits for the next press).
    if (!srcRef.current) { download(); return }
    setOpen(true)
    setWaiting(null)
    setNotice('')
    onStart?.()
    if (!audio.src) audio.src = srcRef.current.audio
    if (!pick) {
      ensureWords().catch(() => { /* the sound still plays; only the highlight is lost */ })
      if (audio.ended) audio.currentTime = 0
      go(audio)
      return
    }
    const apply = (w) => {
      const i = pick(w)
      if (i == null || i < 0) return false
      seekTo(audio, w[i].start - 0.05)
      return true
    }
    if (wordsRef.current) {
      if (apply(wordsRef.current)) go(audio)
      else if (missText) setNotice(missText)
      return
    }
    // Timings not here yet: start the sound now, inside the tap (phones
    // only allow sound that starts in a tap), but silent, and move it to
    // the right word once the timings arrive.
    audio.muted = true
    go(audio)
    ensureWords()
      .then((w) => {
        if (!apply(w)) {
          audio.pause()
          seekTo(audio, 0)
          if (missText) setNotice(missText)
        }
      })
      .catch(() => { audio.pause(); setStatus('error') })
      .finally(() => { audio.muted = false })
  }

  const play = () => start(startAt ? (w) => backToSentence(w, startAt(w.map((x) => spokenNorm(x.text)))) : null)
  const playFromTop = () => start(() => 0)
  const resume = () => start()

  // A word the learner tapped on the page: read from there.
  const fromPageWord = (find) => (w) => {
    if (!w) return -1
    const page = alignPage()
    const k = page.words.findIndex(find)
    return spokenIndexForPageWord(page.map, k)
  }
  const NOT_READ = 'That part is not in the reading yet.'
  const startAtElement = (el) => {
    pageRef.current.dirty = true
    start(fromPageWord((p) => el.contains(p.node)), NOT_READ)
  }
  useImperativeHandle(ref, () => ({
    readFromPoint(x, y) {
      if (!reading || !open) return false
      const c = caretAt(x, y)
      if (!c) return false
      pageRef.current.dirty = true
      const words = collectPageWords((getRoots?.() || []).filter(Boolean))
      const pw = words.find((p) => p.node === c.node && c.offset >= p.start && c.offset <= p.end)
        || words.find((p) => p.node === c.node && p.start >= c.offset)
      if (!pw || !tapIsOnWord(pw, x, y)) return false
      start(fromPageWord((p) => p.node === pw.node && p.start === pw.start), NOT_READ)
      return true
    },
    readFromElement(el) {
      if (!reading || !el) return false
      if (!locked && !srcRef.current) setWaiting({ el, label: el.textContent.trim() })
      startAtElement(el)
      return true
    },
  }))
  const playWaiting = () => {
    if (dl !== 'ready') { download(); return }
    const { el } = waiting
    setWaiting(null)
    startAtElement(el)
  }

  const pause = () => audioRef.current?.pause()

  const close = () => {
    const audio = audioRef.current
    if (audio) { audio.pause(); audio.currentTime = 0 }
    stopLoop()
    clearHighlight()
    activeRef.current = -1
    setActive(-1)
    setProgress(0)
    setStatus('idle')
    setOpen(false)
  }

  const seek = (e) => {
    const audio = audioRef.current
    const d = audio?.duration
    if (!audio || !d) return
    const box = e.currentTarget.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - box.left) / (box.width || 1)))
    seekTo(audio, x * d)
    tick()
  }

  if (!reading) return null

  const length = readingLength(reading.seconds)
  const sub = [reading.voice ? `${reading.voice} reads ${reading.part || 'this note'}` : null, length]
    .filter(Boolean).join(' · ')
  const [from, to] = captionRange(words || [], Math.max(active, 0))
  const caption = words && active >= 0 ? words.slice(from, to) : null
  const playing = status === 'playing' || status === 'loading'
  const needsDownload = Boolean(reading.audioPath) && dl !== 'ready'

  return (
    <>
      <audio
        ref={audioRef}
        preload="none"
        onLoadedMetadata={applySeek}
        onSeeked={() => {
          const a = audioRef.current
          if (a && seekRef.current != null && Math.abs(a.currentTime - seekRef.current) < 0.5) seekRef.current = null
        }}
        onPlaying={() => { setStatus('playing'); stopLoop(); rafRef.current = requestAnimationFrame(tick) }}
        onPause={() => { stopLoop(); setStatus((s) => (s === 'idle' || s === 'error' ? s : 'paused')) }}
        onEnded={() => { stopLoop(); clearHighlight(); activeRef.current = -1; setActive(-1); setProgress(1); setStatus('ended') }}
        onError={() => { if (audioRef.current?.src) setStatus('error') }}
        hidden
      />

      <div className={`lhx-listen-switch${open ? ' is-on' : ''}`} data-testid={open ? 'listen-on' : undefined}>
        <button
          type="button"
          role="switch"
          aria-checked={open}
          className={`lhx-listen-toggle${locked ? ' is-locked' : ''}`}
          onClick={open ? close : play}
          data-testid={open ? 'listen-off' : locked ? 'listen-locked' : 'listen-btn'}
        >
          <span className="lhx-listen-icon" aria-hidden="true">{locked ? '🔒' : open ? '🔊' : '🔈'}</span>
          <span className="lhx-listen-text">
            {locked ? (
              <>
                <b>Listen with {reading.voice || 'the reading'}</b>
                <small>Choose a plan to hear this note read aloud</small>
              </>
            ) : open ? (
              <>
                <b>Listening is ON</b>
                <small>Tap any word to hear {reading.voice || 'the reading'} from there</small>
              </>
            ) : needsDownload ? (
              <>
                <b>Listen with {reading.voice || 'the reading'}</b>
                <small data-testid="listen-download">
                  {dl === 'downloading'
                    ? 'Downloading the reading. Keep this page open…'
                    : dl === 'failed'
                      ? 'The download did not finish. Check your connection and press again.'
                      : `Download once${reading.mb ? ` (${reading.mb} MB)` : ''}, then no data needed`}
                </small>
              </>
            ) : (
              <>
                <b>{resumeLabel ? 'Carry on listening' : `Listen with ${reading.voice || 'the reading'}`}</b>
                {noRoom ? <small>Ready to play, but there was no space to keep it.</small> : resumeLabel ? <small>From: {resumeLabel}</small> : sub && <small>{sub}</small>}
              </>
            )}
          </span>
          <span className="lhx-lsw" aria-hidden="true">
            <span className="lhx-lsw-word">{open ? 'ON' : 'OFF'}</span>
            <i />
          </span>
        </button>
        {!open && !locked && !needsDownload && resumeLabel && (
          <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm lhx-listen-top" onClick={playFromTop} data-testid="listen-top">
            ↺ Start from the beginning
          </button>
        )}
      </div>

      {waiting && !open && (
        <div className="lhx-listen-bar is-waiting" role="region" aria-label="Note reading" data-testid="listen-waiting">
          <div className="lhx-listen-row">
            <button
              type="button"
              className="lhx-listen-play"
              aria-label={dl === 'ready' ? `Read from ${waiting.label}` : dl === 'failed' ? 'Download the reading again' : 'Downloading the reading'}
              disabled={dl === 'downloading' || dl === 'none'}
              onClick={playWaiting}
            >
              {dl === 'ready' ? '▶' : dl === 'failed' ? '↻' : '…'}
            </button>
            <p className="lhx-listen-caption" aria-live="polite">
              {dl === 'ready'
                ? `Ready. Press ▶ to hear it from “${waiting.label}”.`
                : dl === 'failed'
                  ? 'The download did not finish. Check your connection and press ↻ to try again.'
                  : `Downloading the reading${reading.mb ? ` (${reading.mb} MB)` : ''}. It will start from “${waiting.label}”.`}
            </p>
            <button type="button" className="lhx-listen-x" aria-label="Close" onClick={() => setWaiting(null)}>✕</button>
          </div>
        </div>
      )}

      {open && (
        <>
          <div className="lhx-listen-bar" role="region" aria-label="Note reading" data-testid="listen-bar">
            <div
              className="lhx-listen-track"
              role="progressbar"
              aria-label="Reading progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
              onClick={seek}
            >
              <i style={{ width: `${progress * 100}%` }} />
            </div>
            <div className="lhx-listen-row">
              <button
                type="button"
                className="lhx-listen-play"
                aria-label={playing ? 'Pause reading' : 'Play reading'}
                onClick={playing ? pause : resume}
              >
                {playing ? '❚❚' : '▶'}
              </button>
              <p className="lhx-listen-caption" aria-live="off" data-testid="listen-caption">
                {notice && status !== 'error' && notice}
                {!notice && status === 'error' && 'This reading could not play. Check your connection and try again.'}
                {!notice && status === 'ended' && endedText(reading)}
                {!notice && status !== 'error' && status !== 'ended' && !caption && (status === 'loading' ? 'Starting…' : '')}
                {!notice && status !== 'error' && status !== 'ended' && caption && caption.map((w, k) => (
                  <span key={from + k} className={from + k === active ? 'is-on' : undefined}>
                    {w.text}{' '}
                  </span>
                ))}
              </p>
              <button type="button" className="lhx-listen-x" aria-label="Turn off listening" onClick={close}>✕</button>
            </div>
          </div>
        </>
      )}
    </>
  )
}

/**
 * Plays a recorded word clip while a tapped word's meaning (or a
 * tap-to-explore card) is open, and stops when it closes. With no clip
 * it plays nothing.
 */
export function useWordClip(url) {
  useEffect(() => {
    if (!url || typeof Audio !== 'function') return undefined
    const audio = new Audio(url)
    claimAudio(audio)
    const p = audio.play()
    if (p && typeof p.catch === 'function') p.catch(() => {})
    return () => { audio.pause(); releaseAudio(audio) }
  }, [url])
}
