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
import { createContext, useCallback, useEffect, useRef, useState } from 'react'
import {
  activeWordIndex,
  alignWords,
  captionRange,
  parseReadingWords,
  spokenNorm,
  tokenizeText,
} from './readAlongCore'
import { readingLength } from './noteReadings'
import { claimAudio, releaseAudio } from './noteAudio'

const HIGHLIGHT = 'zx-read-along'

/** (clipKey) → recorded clip URL or null, for the note being read. */
export const WordClipContext = createContext(null)
const SKIP = '[aria-hidden="true"], .lhx-mixed, script, style'

const timingCache = new Map()

async function loadTimings(url) {
  if (timingCache.has(url)) return timingCache.get(url)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`timings ${res.status}`)
  const words = parseReadingWords(await res.json())
  if (!words) throw new Error('timings empty')
  timingCache.set(url, words)
  return words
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

/**
 * The tap-to-explore card the reading has reached, so its card opens by
 * itself (`{ key, n }`; n changes so the same card can be asked again).
 */
export const ReadFocusContext = createContext(null)

export default function ReadAlong({ reading, getRoots, onMissing, onLeaveCard }) {
  const audioRef = useRef(null)
  const wordsRef = useRef(null)
  const pageRef = useRef({ dirty: true, words: [], map: [], askedAt: -99 })
  const rafRef = useRef(0)
  const lastScrollRef = useRef(0)
  const activeRef = useRef(-1)
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState('idle') // idle | loading | playing | paused | ended | error
  const [active, setActive] = useState(-1)
  const [progress, setProgress] = useState(0)
  const [words, setWords] = useState(null)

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
  useEffect(() => {
    if (!open) return undefined
    document.body.classList.add('lhx-listening')
    return () => document.body.classList.remove('lhx-listening')
  }, [open])

  // A learner who scrolls by hand is reading somewhere else on purpose:
  // the highlight stops pulling the page along for a few seconds.
  useEffect(() => {
    if (!open) return undefined
    const mark = () => { lastScrollRef.current = Date.now() }
    const evs = ['wheel', 'touchmove', 'keydown']
    evs.forEach((e) => window.addEventListener(e, mark, { passive: true }))
    return () => evs.forEach((e) => window.removeEventListener(e, mark))
  }, [open])

  const paint = useCallback((i) => {
    if (!highlightSupported()) return
    const spoken = wordsRef.current
    if (!spoken || i < 0) { clearHighlight(); return }
    const page = pageRef.current
    if (page.dirty) {
      page.words = collectPageWords((getRoots?.() || []).filter(Boolean))
      page.map = alignWords(spoken.map((w) => spokenNorm(w.text)), page.words.map((w) => w.norm))
      page.dirty = false
      page.askedAt = -99
    }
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
    // The voice has moved on from an open picture card to the page.
    const sheet = onLeaveCard && document.querySelector('.lhx-organ-sheet')
    if (sheet && !sheet.contains(hit.node)) onLeaveCard()
    const range = new Range()
    range.setStart(hit.node, hit.start)
    range.setEnd(hit.node, hit.end)
    CSS.highlights.set(HIGHLIGHT, new Highlight(range))
    if (Date.now() - lastScrollRef.current < 4000) return
    const rect = range.getBoundingClientRect?.()
    const h = window.innerHeight || 0
    if (rect && h && (rect.top < 70 || rect.bottom > h - 150)) {
      window.scrollBy?.({ top: rect.top - h * 0.35, behavior: 'smooth' })
    }
  }, [getRoots, onMissing, onLeaveCard])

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
    stopLoop()
    clearHighlight()
    const audio = audioRef.current
    if (audio) { audio.pause(); releaseAudio(audio) }
  }, [])

  const play = () => {
    const audio = audioRef.current
    if (!audio || !reading) return
    setOpen(true)
    if (!audio.src) audio.src = reading.audio
    if (!wordsRef.current) {
      loadTimings(reading.words)
        .then((w) => { wordsRef.current = w; pageRef.current.dirty = true; setWords(w) })
        .catch(() => { /* the sound still plays; only the highlight is lost */ })
    }
    if (audio.ended) audio.currentTime = 0
    claimAudio(audio)
    setStatus((s) => (s === 'idle' ? 'loading' : s))
    const p = audio.play()
    if (p && typeof p.catch === 'function') p.catch(() => setStatus('error'))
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
    audio.currentTime = x * d
    tick()
  }

  if (!reading) return null

  const length = readingLength(reading.seconds)
  const sub = [reading.voice ? `${reading.voice} reads ${reading.part || 'this note'}` : null, length]
    .filter(Boolean).join(' · ')
  const [from, to] = captionRange(words || [], Math.max(active, 0))
  const caption = words && active >= 0 ? words.slice(from, to) : null
  const playing = status === 'playing' || status === 'loading'

  return (
    <>
      <audio
        ref={audioRef}
        preload="none"
        onPlaying={() => { setStatus('playing'); stopLoop(); rafRef.current = requestAnimationFrame(tick) }}
        onPause={() => { stopLoop(); setStatus((s) => (s === 'idle' ? s : 'paused')) }}
        onEnded={() => { stopLoop(); clearHighlight(); activeRef.current = -1; setActive(-1); setProgress(1); setStatus('ended') }}
        onError={() => { if (audioRef.current?.src) setStatus('error') }}
        hidden
      />

      {!open && (
        <button type="button" className="lhx-btn lhx-btn-soft lhx-btn-block lhx-listen-btn" onClick={play} data-testid="listen-btn">
          <span className="lhx-listen-icon" aria-hidden="true">🔊</span>
          <span className="lhx-listen-text">
            <b>Listen</b>
            {sub && <small>{sub}</small>}
          </span>
        </button>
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
                onClick={playing ? pause : play}
              >
                {playing ? '❚❚' : '▶'}
              </button>
              <p className="lhx-listen-caption" aria-live="off" data-testid="listen-caption">
                {status === 'error' && 'This reading could not play. Check your connection and try again.'}
                {status !== 'error' && status === 'ended' && endedText(reading)}
                {status !== 'error' && status !== 'ended' && !caption && (status === 'loading' ? 'Starting…' : '')}
                {status !== 'error' && status !== 'ended' && caption && caption.map((w, k) => (
                  <span key={from + k} className={from + k === active ? 'is-on' : undefined}>
                    {w.text}{' '}
                  </span>
                ))}
              </p>
              <button type="button" className="lhx-listen-x" aria-label="Stop reading" onClick={close}>✕</button>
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
