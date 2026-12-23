import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiUrl } from '../utils/runtime'
import { noteCloudVoiceRefusal, ttsAuthHeaders } from '../utils/ttsAuth'
import { DEVICE_VOICE_MISSING, deviceVoiceUsable } from '../utils/deviceVoice'

/**
 * useSpeech — Cloud-TTS-powered (Google Cloud Text-to-Speech via /api/tts)
 * with automatic fallback to browser speechSynthesis if the cloud is
 * unreachable. Public API is identical to the previous browser-only
 * version, so no consumer changes required.
 *
 * Speech recognition (microphone → text) is untouched from the previous
 * version — same Web Speech API path, same return shape.
 */

const TTS_ENDPOINT = '/api/tts'
const LS_VOICE_KEY = 'examprep:zedVoiceURI'

// Language hints for the BROWSER fallback voice, and the list a learner voice
// picker would render. This does NOT decide the cloud voice — /api/tts owns
// that, from the admin's selection in /admin/voice — so an id here going stale
// costs a fallback accent, never a failed request.
const CLOUD_VOICES = [
  { voiceURI: 'en-GB-Neural2-A',  name: 'British Female (Neural)',   lang: 'en-GB' },
  { voiceURI: 'en-GB-Neural2-B',  name: 'British Male (Neural)',     lang: 'en-GB' },
  { voiceURI: 'en-ZA-Standard-A', name: 'South African Female',      lang: 'en-ZA' },
  { voiceURI: 'en-ZA-Standard-B', name: 'South African Male',        lang: 'en-ZA' },
  { voiceURI: 'en-GB-Studio-B',   name: 'British Male (Studio HQ)',  lang: 'en-GB' },
  { voiceURI: 'en-GB-Studio-C',   name: 'British Female (Studio HQ)',lang: 'en-GB' },
  { voiceURI: 'en-US-Neural2-F',  name: 'American Female (Neural)',  lang: 'en-US' },
  { voiceURI: 'en-US-Neural2-J',  name: 'American Male (Neural)',    lang: 'en-US' },
  { voiceURI: 'en-GB-Standard-A', name: 'British (Standard)',        lang: 'en-GB' },
]

export function useSpeech() {
  const supported = typeof window !== 'undefined' && typeof window.Audio !== 'undefined'

  const [voices] = useState(CLOUD_VOICES)
  const [voiceURI, setVoiceURI] = useState(() => {
    if (typeof localStorage === 'undefined') return ''
    try { return localStorage.getItem(LS_VOICE_KEY) || '' } catch { return '' }
  })
  const [speaking, setSpeaking] = useState(false)
  const [paused, setPaused]     = useState(false)
  const [activeId, setActiveId] = useState(null)
  const activeIdRef  = useRef(null)
  const audioRef     = useRef(null)
  const objectUrlRef = useRef(null)
  // Goes up with every new read, stop and unmount. A read that was still loading
  // compares its own number and says nothing if it is no longer the current one.
  const requestRef   = useRef(0)
  const abortRef     = useRef(null)
  // Which backend is currently playing — pause/resume differ between the cloud
  // <audio> element and the browser speechSynthesis engine.
  const modeRef      = useRef(null) // 'cloud' | 'browser' | null
  // Set when a read could not play at all (no cloud voice and no device
  // voice), so the screen can say so instead of a button that does nothing.
  // A fresh object each time, so the same message twice still shows twice.
  const [notice, setNotice] = useState(null)

  const voice = useMemo(() => {
    if (voiceURI) {
      const match = voices.find(v => v.voiceURI === voiceURI)
      if (match) return match
    }
    return voices[0] // default: en-GB-Neural2-A
  }, [voices, voiceURI])

  const setVoice = useCallback((uri) => {
    setVoiceURI(uri || '')
    try { localStorage.setItem(LS_VOICE_KEY, uri || '') } catch { /* storage may be disabled */ }
  }, [])

  const cleanupAudio = useCallback(() => {
    if (audioRef.current) {
      try { audioRef.current.pause() } catch { /* ignore */ }
      audioRef.current = null
    }
    if (objectUrlRef.current) {
      try { URL.revokeObjectURL(objectUrlRef.current) } catch { /* ignore */ }
      objectUrlRef.current = null
    }
  }, [])

  // Silence whatever is playing AND whatever is still on its way.
  const cancelCurrent = useCallback(() => {
    requestRef.current += 1
    try { abortRef.current?.abort() } catch { /* ignore */ }
    abortRef.current = null
    cleanupAudio()
    try { window.speechSynthesis?.cancel() } catch { /* ignore */ }
    return requestRef.current
  }, [cleanupAudio])

  const stop = useCallback(() => {
    cancelCurrent()
    setSpeaking(false)
    setPaused(false)
    setActiveId(null)
    activeIdRef.current = null
    modeRef.current = null
  }, [cancelCurrent])

  // Pause the current utterance without discarding it. No-op if nothing plays.
  const pause = useCallback(() => {
    if (!activeIdRef.current) return
    if (modeRef.current === 'cloud' && audioRef.current) {
      try { audioRef.current.pause() } catch { /* ignore */ }
      setPaused(true)
    } else if (modeRef.current === 'browser') {
      try { window.speechSynthesis?.pause() } catch { /* ignore */ }
      setPaused(true)
    }
  }, [])

  // Resume a paused utterance.
  const resume = useCallback(() => {
    if (!activeIdRef.current) return
    if (modeRef.current === 'cloud' && audioRef.current) {
      try { audioRef.current.play() } catch { /* ignore */ }
      setPaused(false)
    } else if (modeRef.current === 'browser') {
      try { window.speechSynthesis?.resume() } catch { /* ignore */ }
      setPaused(false)
    }
  }, [])

  // Browser fallback used only when Cloud TTS fails (network down, etc.)
  const speakBrowserFallback = useCallback((text, id) => {
    if (!deviceVoiceUsable()) {
      setSpeaking(false); setActiveId(null); activeIdRef.current = null
      modeRef.current = null
      setNotice({ message: DEVICE_VOICE_MISSING })
      return
    }
    const synth = window.speechSynthesis
    synth.cancel()
    modeRef.current = 'browser'
    const request = requestRef.current
    const chunks = chunkBySentence(text, 200)
    if (!chunks.length) {
      setSpeaking(false); setActiveId(null); activeIdRef.current = null
      modeRef.current = null
      return
    }
    chunks.forEach((chunk, index) => {
      const utter = new window.SpeechSynthesisUtterance(chunk)
      utter.lang = voice?.lang || 'en-GB'
      utter.rate = 0.98
      utter.pitch = 1.0
      utter.volume = 1.0
      if (index === chunks.length - 1) {
        const finish = () => {
          if (requestRef.current === request && activeIdRef.current === id) {
            setSpeaking(false); setPaused(false); setActiveId(null); activeIdRef.current = null
            modeRef.current = null
          }
        }
        utter.onend = finish
        utter.onerror = finish
      }
      synth.speak(utter)
    })
  }, [voice])

  const speak = useCallback(async (rawText, id = null) => {
    if (!supported) return
    const text = stripMarkdown(rawText)
    if (!text) return

    const request = cancelCurrent()
    const isCurrent = () => requestRef.current === request
    modeRef.current = null

    setSpeaking(true)
    setPaused(false)
    setActiveId(id)
    activeIdRef.current = id

    // /api/tts refuses an unauthenticated request (401). Without a token there
    // is nothing to gain from the round trip, so read with the browser voice
    // directly — the normal path for a signed-out learner on /papers.
    const headers = await ttsAuthHeaders()
    if (!isCurrent()) return
    if (!headers) {
      speakBrowserFallback(text, id)
      return
    }

    try {
      const abort = typeof AbortController === 'undefined' ? null : new AbortController()
      abortRef.current = abort
      const res = await fetch(apiUrl(TTS_ENDPOINT), {
        method:  'POST',
        headers,
        ...(abort && { signal: abort.signal }),
        // NO `voice` field, deliberately. Which voice a learner hears is the
        // ADMIN's choice, resolved server-side from settings/ttsVoices; the
        // server uses its first offered voice when the request names none.
        // Sending a hard-coded Google id here pinned every learner to a voice
        // the admin may no longer offer — /api/tts answers 400 for an unoffered
        // id, and the catch below turns that into the browser voice, so the
        // admin's selection was inaudible while still sounding like it worked.
        body: JSON.stringify({
          text: text.slice(0, 3000), // backend cap
          rate: 0.98,                // gentle teacher pacing
        }),
      })
      if (!res.ok) {
        await noteCloudVoiceRefusal(res)
        throw new Error(`Cloud TTS ${res.status}`)
      }

      const blob  = await res.blob()
      if (!isCurrent()) return
      const url   = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audioRef.current     = audio
      objectUrlRef.current = url
      modeRef.current      = 'cloud'

      const finish = () => {
        if (!isCurrent()) return
        if (activeIdRef.current === id) {
          setSpeaking(false); setPaused(false); setActiveId(null); activeIdRef.current = null
          modeRef.current = null
        }
        cleanupAudio()
      }
      audio.onended = finish
      audio.onerror = finish

      await audio.play()
    } catch (err) {
      if (!isCurrent()) return // stopped, or another read took over
      console.warn('[useSpeech] Cloud TTS failed, falling back to browser:', err?.message || err)
      speakBrowserFallback(text, id)
    }
  }, [supported, cancelCurrent, cleanupAudio, speakBrowserFallback])

  // Cancel any speech on unmount
  useEffect(() => {
    return () => { cancelCurrent() }
  }, [cancelCurrent])

  /* ────────────────────────────────────────────────────────────────────
   * Speech recognition (microphone → text) — unchanged from previous
   * ──────────────────────────────────────────────────────────────────── */

  const SpeechRecognition = typeof window !== 'undefined'
    ? (window.SpeechRecognition || window.webkitSpeechRecognition)
    : null
  const recognitionSupported = Boolean(SpeechRecognition)
  const [listening,         setListening]         = useState(false)
  const [interimTranscript, setInterimTranscript] = useState('')
  const [finalTranscript,   setFinalTranscript]   = useState('')
  const [recognitionError,  setRecognitionError]  = useState(null)
  const recognitionRef     = useRef(null)
  const committedFinalRef  = useRef('')

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop() } catch { /* already stopped */ }
      recognitionRef.current = null
    }
    setListening(false)
  }, [])

  const startListening = useCallback(() => {
    if (!recognitionSupported) return
    stop()
    const rec = new SpeechRecognition()
    rec.lang            = voice?.lang || 'en-GB'
    rec.continuous      = true
    rec.interimResults  = true
    rec.maxAlternatives = 1
    rec.onstart = () => { committedFinalRef.current = '' }
    rec.onresult = (event) => {
      let interim = ''
      let allFinal = ''
      for (let i = 0; i < event.results.length; i++) {
        const r = event.results[i]
        if (r.isFinal) allFinal += r[0].transcript + ' '
        else           interim  += r[0].transcript
      }
      allFinal = allFinal.replace(/\s+/g, ' ').trim()
      if (allFinal.length > committedFinalRef.current.length
          && allFinal.startsWith(committedFinalRef.current)) {
        const newSegment = allFinal.slice(committedFinalRef.current.length).trim()
        committedFinalRef.current = allFinal
        if (newSegment) setFinalTranscript(newSegment)
      } else if (allFinal && allFinal !== committedFinalRef.current) {
        committedFinalRef.current = allFinal
        setFinalTranscript(allFinal)
      }
      setInterimTranscript(interim)
    }
    rec.onerror = (e) => {
      if (e.error && e.error !== 'no-speech' && e.error !== 'aborted') {
        setRecognitionError(friendlyRecognitionError(e.error))
      }
      stopListening()
    }
    rec.onend = () => {
      setListening(false)
      setInterimTranscript('')
      recognitionRef.current = null
    }
    try {
      committedFinalRef.current = ''
      rec.start()
      recognitionRef.current = rec
      setListening(true)
      setInterimTranscript('')
      setRecognitionError(null)
    } catch (err) {
      setRecognitionError('Could not start the microphone. Is another tab using it?')
    }
  }, [recognitionSupported, SpeechRecognition, voice, stopListening, stop])

  const resetTranscript = useCallback(() => {
    setFinalTranscript('')
    setInterimTranscript('')
    setRecognitionError(null)
  }, [])

  useEffect(() => {
    if (!recognitionSupported) return undefined
    return () => stopListening()
  }, [recognitionSupported, stopListening])

  return {
    // Text-to-speech
    supported, voices, voice, setVoice, speaking, paused, activeId, speak, stop, pause, resume, notice,
    // Speech-to-text (microphone)
    recognitionSupported,
    listening,
    interimTranscript,
    finalTranscript,
    recognitionError,
    startListening,
    stopListening,
    resetTranscript,
  }
}

function friendlyRecognitionError(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access was blocked. Enable mic permission in your browser settings and try again.'
    case 'audio-capture':
      return 'No microphone detected. Check that your device has one connected.'
    case 'network':
      return 'Network error while transcribing. Check your connection.'
    case 'language-not-supported':
      return 'The selected language is not supported for voice input on this device.'
    default:
      return 'Voice input stopped unexpectedly. Tap the mic to try again.'
  }
}

function stripMarkdown(text) {
  return String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^>\s*/gm, '')
    .replace(/\s*\|\s*/g, ', ')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function chunkBySentence(text, maxLen = 200) {
  if (!text) return []
  const sentences = text.split(/(?<=[.!?])\s+/)
  const chunks = []
  let current = ''
  for (const sentence of sentences) {
    if (!sentence.trim()) continue
    if (current && (current.length + 1 + sentence.length) > maxLen) {
      chunks.push(current.trim())
      current = sentence
    } else {
      current = current ? `${current} ${sentence}` : sentence
    }
  }
  if (current.trim()) chunks.push(current.trim())
  return chunks
}
