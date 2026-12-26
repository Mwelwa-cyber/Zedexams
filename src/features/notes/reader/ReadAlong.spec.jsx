/**
 * The note "Listen" read-along and the tap-to-hear word clips: the
 * button shows only on a note with a recording, nothing loads before the
 * press, the caption marks the word being spoken, and a tapped word
 * plays its clip only when one was recorded.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import ReaderEngine from './ReaderEngine'
import { collectPageWords } from './ReadAlong'
import { CONJUNCTIONS_NOTE, CONJUNCTIONS_BLOCKS } from './fixtures/conjunctionsDemo'
import { cachedReading, downloadReading, forgetReading } from './noteAudioStore'

vi.mock('./noteAudioStore', () => ({
  cachedReading: vi.fn(() => Promise.resolve(null)),
  downloadReading: vi.fn(),
  forgetReading: vi.fn(() => Promise.resolve()),
}))

// A reading kept in the locked Storage folder (readingForNote's shape).
const LOCKED_READING = {
  voice: 'Mahenga',
  part: 'the whole note',
  seconds: 10,
  mb: 3.6,
  audio: null,
  words: null,
  audioPath: 'note-audio/test.mp3',
  wordsPath: 'note-audio/test.words.json',
}

const READING = {
  voice: 'Chinasa',
  part: 'the opening',
  seconds: 10,
  audio: '/notes/audio/test.mp3',
  words: '/notes/audio/test.words.json',
}

const TIMINGS = {
  words: [
    { text: 'A', start: 0, end: 0.2 },
    { text: 'conjunction', start: 0.3, end: 0.9 },
    { text: 'is', start: 1, end: 1.1 },
    { text: 'a', start: 1.2, end: 1.3 },
    { text: 'joining', start: 1.4, end: 1.8 },
    { text: 'word.', start: 1.9, end: 2.3 },
  ],
}

function renderEngine(props = {}) {
  return render(
    <MemoryRouter>
      <ReaderEngine
        note={{ title: CONJUNCTIONS_NOTE.title, kicker: CONJUNCTIONS_NOTE.kicker }}
        blocks={CONJUNCTIONS_BLOCKS}
        onBack={vi.fn()}
        {...props}
      />
    </MemoryRouter>,
  )
}

let playSpy
let audioInstances

beforeEach(() => {
  playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve())
  vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(TIMINGS) })))
  vi.stubGlobal('requestAnimationFrame', (cb) => { cb(); return 1 })
  vi.stubGlobal('cancelAnimationFrame', () => {})
  audioInstances = []
  vi.stubGlobal('Audio', class {
    constructor(src) { this.src = src; this.play = vi.fn(() => Promise.resolve()); this.pause = vi.fn(); audioInstances.push(this) }
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Listen (read-along)', () => {
  it('shows no Listen button on a note without a recording', () => {
    renderEngine()
    expect(screen.queryByTestId('listen-btn')).toBeNull()
  })

  it('loads nothing until Listen is pressed', () => {
    renderEngine({ reading: READING })
    expect(screen.getByTestId('listen-btn')).toHaveTextContent('Chinasa reads the opening · 1 min')
    expect(fetch).not.toHaveBeenCalled()
    expect(document.querySelector('audio').getAttribute('src')).toBeNull()
    expect(playSpy).not.toHaveBeenCalled()
  })

  it('plays on the press and marks the word being spoken in the caption', async () => {
    renderEngine({ reading: READING })
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    const audio = document.querySelector('audio')
    expect(audio.getAttribute('src')).toBe(READING.audio)
    expect(playSpy).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith(READING.words)

    Object.defineProperty(audio, 'currentTime', { value: 1.5, configurable: true, writable: true })
    act(() => { fireEvent(audio, new Event('playing')) })
    const caption = screen.getByTestId('listen-caption')
    expect(caption.querySelector('.is-on')).toHaveTextContent('joining')
    expect(caption).toHaveTextContent('A conjunction is a joining word.')
    expect(screen.getByRole('button', { name: 'Pause reading' })).toBeInTheDocument()
  })

  it('stopping closes the player and brings the Listen button back', async () => {
    renderEngine({ reading: READING })
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    fireEvent.click(screen.getByRole('button', { name: 'Turn off listening' }))
    expect(screen.queryByTestId('listen-bar')).toBeNull()
    expect(screen.getByTestId('listen-btn')).toBeInTheDocument()
  })

  it('reads the page words in order, leaving out hidden parts and fractions', () => {
    const root = document.createElement('div')
    root.innerHTML = '<p>Add <span class="lhx-mixed"><span aria-hidden="true">3</span></span> cups <span aria-hidden="true">9</span>now</p>'
    expect(collectPageWords([root]).map((w) => w.norm)).toEqual(['add', 'cups', 'now'])
  })
})

describe('Listen is part of the paid note', () => {
  beforeEach(() => {
    cachedReading.mockReset().mockImplementation(() => Promise.resolve(null))
    downloadReading.mockReset()
    forgetReading.mockReset().mockImplementation(() => Promise.resolve())
  })

  it('without a plan the button stays, and a press asks for a plan and loads nothing', async () => {
    const onListenLocked = vi.fn()
    renderEngine({ reading: LOCKED_READING, listenLocked: true, onListenLocked })
    const btn = screen.getByTestId('listen-locked')
    expect(btn).toHaveTextContent('Choose a plan to hear this note read aloud')
    await act(async () => { fireEvent.click(btn) })
    expect(onListenLocked).toHaveBeenCalledTimes(1)
    expect(downloadReading).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
    expect(playSpy).not.toHaveBeenCalled()
    expect(document.querySelector('audio').getAttribute('src')).toBeNull()
    expect(screen.queryByTestId('listen-bar')).toBeNull()
  })

  it('without a plan a copy kept on the device is removed and never looked up', async () => {
    await act(async () => { renderEngine({ reading: LOCKED_READING, listenLocked: true, onListenLocked: vi.fn() }) })
    expect(forgetReading).toHaveBeenCalledWith(LOCKED_READING)
    expect(cachedReading).not.toHaveBeenCalled()
  })

  it('with a plan the first press downloads it, and the next press plays it', async () => {
    let finish
    downloadReading.mockImplementation(() => new Promise((r) => { finish = r }))
    renderEngine({ reading: LOCKED_READING })
    expect(screen.getByTestId('listen-download')).toHaveTextContent('Download once (3.6 MB), then no data needed')
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    expect(downloadReading).toHaveBeenCalledWith(LOCKED_READING)
    expect(playSpy).not.toHaveBeenCalled()
    expect(screen.getByTestId('listen-download')).toHaveTextContent('Downloading the reading')
    await act(async () => { finish({ audio: 'blob:audio', words: TIMINGS }) })
    expect(screen.queryByTestId('listen-download')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    expect(document.querySelector('audio').getAttribute('src')).toBe('blob:audio')
    expect(fetch).not.toHaveBeenCalled()
    expect(playSpy).toHaveBeenCalledTimes(1)
  })

  it('a reading already on the device plays on the first press, without data', async () => {
    cachedReading.mockImplementation(() => Promise.resolve({ audio: 'blob:kept', words: TIMINGS }))
    await act(async () => { renderEngine({ reading: LOCKED_READING }) })
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    expect(downloadReading).not.toHaveBeenCalled()
    expect(document.querySelector('audio').getAttribute('src')).toBe('blob:kept')
    expect(playSpy).toHaveBeenCalledTimes(1)
  })

  it('says so when the phone was too full to keep it, and still plays it', async () => {
    downloadReading.mockImplementation(() => Promise.resolve({ audio: 'blob:a', words: TIMINGS, noRoom: true }))
    renderEngine({ reading: LOCKED_READING })
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    expect(screen.getByTestId('listen-btn')).toHaveTextContent('there was no space to keep it')
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    expect(playSpy).toHaveBeenCalledTimes(1)
  })

  it('a failed download says so, and a press tries again', async () => {
    downloadReading.mockImplementationOnce(() => Promise.reject(new Error('offline')))
    renderEngine({ reading: LOCKED_READING })
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    expect(screen.getByTestId('listen-download')).toHaveTextContent('The download did not finish')
    downloadReading.mockImplementationOnce(() => Promise.resolve({ audio: 'blob:a', words: TIMINGS }))
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    expect(downloadReading).toHaveBeenCalledTimes(2)
  })

  // The live site's Content-Security-Policy refuses fetch() of a blob:
  // address (connect-src in firebase.json), so a downloaded reading must
  // highlight and start from a tapped word without fetching anything.
  it('a downloaded reading highlights the word and starts from a tapped word, fetching nothing', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
    vi.stubGlobal('CSS', { highlights: new Map() })
    vi.stubGlobal('Highlight', class { constructor(...r) { this.ranges = r } })
    cachedReading.mockImplementation(() => Promise.resolve({ audio: 'blob:kept', words: TIMINGS }))
    const blocks = [{ id: 'p1', type: 'paragraph', text: 'A conjunction is a joining word.' }]
    await act(async () => {
      render(
        <MemoryRouter>
          <ReaderEngine note={{ title: 'Test' }} blocks={blocks} reading={LOCKED_READING} onBack={vi.fn()} />
        </MemoryRouter>,
      )
    })
    const audio = document.querySelector('audio')
    const times = []
    Object.defineProperty(audio, 'currentTime', { get: () => times.at(-1) ?? 0.4, set: (v) => { times.push(v) }, configurable: true })
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    await act(async () => { fireEvent(audio, new Event('playing')) })
    expect(CSS.highlights.get('zx-read-along').ranges[0].toString()).toBe('conjunction')

    const node = document.createTreeWalker(screen.getByText('A conjunction is a joining word.'), NodeFilter.SHOW_TEXT).nextNode()
    document.caretRangeFromPoint = () => ({ startContainer: node, startOffset: 21 })
    await act(async () => { fireEvent.click(node.parentElement, { clientX: 5, clientY: 5 }) })
    delete document.caretRangeFromPoint
    expect(times.at(-1)).toBeCloseTo(1.35) // "joining"
    expect(screen.getByTestId('listen-caption')).not.toHaveTextContent('could not play')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('the note coming back from the server with the same reading leaves the player alone', async () => {
    cachedReading.mockImplementation(() => Promise.resolve({ audio: 'blob:kept', words: TIMINGS }))
    const page = (reading) => (
      <MemoryRouter>
        <ReaderEngine note={{ title: 'Test' }} blocks={CONJUNCTIONS_BLOCKS} reading={reading} onBack={vi.fn()} />
      </MemoryRouter>
    )
    let view
    await act(async () => { view = render(page(LOCKED_READING)) })
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    await act(async () => { view.rerender(page({ ...LOCKED_READING })) })
    expect(cachedReading).toHaveBeenCalledTimes(1)
    const audio = document.querySelector('audio')
    Object.defineProperty(audio, 'currentTime', { value: 1.5, configurable: true, writable: true })
    act(() => { fireEvent(audio, new Event('playing')) })
    expect(screen.getByTestId('listen-caption').querySelector('.is-on')).toHaveTextContent('joining')
  })

  const notePage = (reading) => (
    <MemoryRouter>
      <ReaderEngine note={{ title: 'Test' }} blocks={CONJUNCTIONS_BLOCKS} reading={reading} onBack={vi.fn()} />
    </MemoryRouter>
  )

  it('a replaced recording stops the old sound, and Listen plays the new one', async () => {
    let view
    await act(async () => { view = render(notePage(READING)) })
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    const audio = document.querySelector('audio')
    expect(audio.getAttribute('src')).toBe(READING.audio)
    const next = { ...READING, audio: '/notes/audio/new.mp3', words: '/notes/audio/new.words.json' }
    await act(async () => { view.rerender(notePage(next)) })
    expect(audio.getAttribute('src')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    expect(audio.getAttribute('src')).toBe(next.audio)
  })

  it('a download that ends after the recording was replaced is not used', async () => {
    cachedReading.mockImplementation(() => Promise.resolve(null))
    let finish
    downloadReading.mockImplementationOnce(() => new Promise((r) => { finish = r }))
    let view
    await act(async () => { view = render(notePage(LOCKED_READING)) })
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    await act(async () => { view.rerender(notePage({ ...LOCKED_READING, audioPath: 'note-audio/new.mp3' })) })
    await act(async () => { finish({ audio: 'blob:old', words: TIMINGS }) })
    expect(screen.getByTestId('listen-download')).toHaveTextContent('Download once')
  })
})

describe('Listen opens the picture card it reads', () => {
  // The voice ends the line before the card ("...and anus") with a word
  // the page leaves out, so the card opens a word early. In Revise those
  // last words are on the page too: the card must stay open, not shut
  // again before the voice reads it.
  const CARD_BLOCKS = [
    { id: 'p1', type: 'paragraph', text: 'The tube ends at the anus.' },
    { id: 'te', type: 'tapexplore', items: [
      { key: 'mouth', name: 'Mouth', url: '', role: 'Putting food in the mouth is called ingestion.' },
      { key: 'gullet', name: 'Gullet', url: '', role: 'A muscular tube that pushes food down.' },
    ] },
  ]
  const words = ['The', 'tube', 'ends', 'at', 'the', 'um', 'anus.', 'Putting', 'food', 'in', 'the', 'mouth', 'is', 'called', 'ingestion.']
  const CARD_TIMINGS = { words: words.map((text, i) => ({ text, start: i, end: i + 0.8 })) }

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(CARD_TIMINGS) })))
    vi.stubGlobal('CSS', { highlights: new Map() })
    vi.stubGlobal('Highlight', class { constructor(...r) { this.ranges = r } })
  })

  it('keeps a card it opened early until the voice has read in it', async () => {
    render(
      <MemoryRouter>
        <ReaderEngine note={{ title: 'Organs' }} blocks={CARD_BLOCKS} reading={{ ...READING, words: '/notes/audio/card.words.json' }} onBack={vi.fn()} />
      </MemoryRouter>,
    )
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    const audio = document.querySelector('audio')
    const at = async (t) => {
      Object.defineProperty(audio, 'currentTime', { value: t, configurable: true, writable: true })
      await act(async () => { fireEvent(audio, new Event('playing')) })
      await act(async () => { await Promise.resolve() })
      await act(async () => { fireEvent(audio, new Event('playing')) })
    }
    // The card sheet (the Word meaning sheet is a dialog too, so look it up by name).
    const mouthCard = () => document.querySelector('[role="dialog"][aria-label="Mouth"]')
    for (const t of [0.1, 1.1, 2.1, 3.1, 4.1]) await at(t) // "The tube ends at the"
    await at(5.1) // "um": not on the page, so the card ahead opens
    expect(mouthCard()).not.toBeNull()
    await at(6.1) // "anus.": still on the page, behind the open card
    expect(mouthCard()).not.toBeNull()
    await at(7.1) // "Putting": read in the card
    await at(8.1)
    expect(mouthCard()).not.toBeNull()
  })
})

describe('Tap-to-hear word clips', () => {
  it('plays the recorded clip when a purple word is tapped, and stops on close', () => {
    const wordClip = vi.fn((key) => (key === 'word:conjunction' ? '/notes/audio/x/conjunction.mp3' : null))
    renderEngine({ wordClip })
    fireEvent.click(screen.getAllByRole('button', { name: 'conjunction' })[0])
    expect(wordClip).toHaveBeenCalledWith('word:conjunction')
    expect(audioInstances).toHaveLength(1)
    expect(audioInstances[0].src).toBe('/notes/audio/x/conjunction.mp3')
    expect(audioInstances[0].play).toHaveBeenCalled()
    const sheet = screen.getByRole('dialog', { name: /meaning of conjunction/i })
    fireEvent.click(within(sheet).getByRole('button', { name: /close word meaning/i }))
    expect(audioInstances[0].pause).toHaveBeenCalled()
  })

  it('plays nothing for a word with no recording', () => {
    renderEngine({ wordClip: () => null })
    fireEvent.click(screen.getAllByRole('button', { name: 'conjunction' })[0])
    expect(screen.getByRole('dialog', { name: /meaning of conjunction/i })).toBeInTheDocument()
    expect(audioInstances).toHaveLength(0)
  })
})

describe('Listen goes where the voice goes', () => {
  const BLOCKS = [
    { id: 'p1', type: 'paragraph', text: 'A conjunction is a joining word.' },
    { id: 'h1', type: 'heading', level: 2, text: 'More' },
    { id: 'p2', type: 'paragraph', text: 'Hidden words come later here.' },
    { id: 'te', type: 'tapexplore', items: [
      { key: 'mouth', name: 'Mouth', role: 'Teeth mash the food well.' },
      { key: 'gut', name: 'Gut', role: 'A long tube.' },
    ] },
    { id: 'hh', type: 'heading', level: 2, text: 'Helpers' },
    { id: 'p4', type: 'paragraph', text: 'Then come the helper parts.' },
    { id: 'h2', type: 'heading', level: 2, text: 'Not read' },
    { id: 'p3', type: 'paragraph', text: 'Nobody reads this part, though hidden words come later here too.' },
  ]
  const SPOKEN = 'A conjunction is a joining word. Hidden words come later here. Teeth mash the food well. A long tube where teeth mash bits. Then come the helper parts.'
    .split(' ').map((text, i) => ({ text, start: i * 0.5, end: i * 0.5 + 0.4 }))

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ words: SPOKEN }) })))
    vi.stubGlobal('CSS', { highlights: new Map() })
    vi.stubGlobal('Highlight', class { constructor(...ranges) { this.ranges = ranges } })
  })

  const at = async (audio, word) => {
    const i = SPOKEN.findIndex((w) => w.text.startsWith(word))
    Object.defineProperty(audio, 'currentTime', { value: SPOKEN[i].start + 0.1, configurable: true, writable: true })
    await act(async () => { fireEvent(audio, new Event('playing')) })
    await act(async () => { await Promise.resolve() })
    await act(async () => { fireEvent(audio, new Event('playing')) })
  }

  it('opens the next Learn section and the picture card it reads, and nothing past the recording', async () => {
    render(
      <MemoryRouter>
        <ReaderEngine note={{ title: 'Test' }} blocks={BLOCKS} reading={{ ...READING, words: '/notes/audio/go.words.json' }} onBack={vi.fn()} />
      </MemoryRouter>,
    )
    expect(screen.queryByText('Hidden words come later here.')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    const audio = document.querySelector('audio')

    await at(audio, 'Hidden')
    expect(screen.getByText('Hidden words come later here.')).toBeInTheDocument()
    expect(CSS.highlights.get('zx-read-along')).toBeTruthy()

    await at(audio, 'Teeth')
    expect(screen.getByRole('dialog', { name: 'Mouth' })).toHaveTextContent('Teeth mash the food well.')
    expect(screen.queryByText(/Nobody reads this part/)).toBeNull()

    await at(audio, 'long')
    expect(screen.getByRole('dialog', { name: 'Gut' })).toHaveTextContent('A long tube.')
    // Words that also sit on the earlier Mouth card never send it back.
    await at(audio, 'where')
    expect(screen.getByRole('dialog', { name: 'Gut' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Mouth' })).toBeNull()

    await at(audio, 'Then')
    expect(screen.getByText('Then come the helper parts.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Mouth' })).toBeNull()
    expect(screen.queryByText(/Nobody reads this part/)).toBeNull()

    await act(async () => { fireEvent(audio, new Event('ended')) })
    expect(screen.getByTestId('listen-caption')).toHaveTextContent('Chinasa has read the opening. The rest of this note is not recorded yet.')
  })

  it('a whole-note reading just says it has finished', async () => {
    render(
      <MemoryRouter>
        <ReaderEngine note={{ title: 'Test' }} blocks={BLOCKS} reading={{ ...READING, part: 'the whole note', words: '/notes/audio/go.words.json' }} onBack={vi.fn()} />
      </MemoryRouter>,
    )
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    await act(async () => { fireEvent(document.querySelector('audio'), new Event('ended')) })
    expect(screen.getByTestId('listen-caption')).toHaveTextContent('Finished. Press ▶ to hear it again.')
  })
})

describe('Listen carries on where the learner is, and reads from a tapped word', () => {
  const BLOCKS = [
    { id: 'p1', type: 'paragraph', text: 'A conjunction is a joining word.' },
    { id: 'h1', type: 'heading', level: 2, text: 'More 🤝' },
    { id: 'p2', type: 'paragraph', text: 'Hidden words come later here.' },
    { id: 'h2', type: 'heading', level: 2, text: 'Last' },
    { id: 'p3', type: 'paragraph', text: 'Final words end it.' },
    { id: 'p4', type: 'paragraph', text: 'Nobody reads this part at all.' },
  ]
  const SPOKEN = 'A conjunction is a joining word. More. Hidden words come later here. Last. Final words end it.'
    .split(' ').map((text, i) => ({ text, start: i * 0.5, end: i * 0.5 + 0.4 }))
  const startOf = (word) => SPOKEN[SPOKEN.findIndex((w) => w.text.startsWith(word))].start - 0.05

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ words: SPOKEN }) })))
  })

  const setup = (props, url) => {
    render(
      <MemoryRouter>
        <ReaderEngine note={{ title: 'Test' }} blocks={BLOCKS} reading={{ ...READING, part: 'the whole note', words: url }} onBack={vi.fn()} {...props} />
      </MemoryRouter>,
    )
    const audio = document.querySelector('audio')
    const times = []
    Object.defineProperty(audio, 'currentTime', { get: () => times.at(-1) ?? 0, set: (v) => { times.push(v) }, configurable: true })
    return { audio, times }
  }

  it('a learner coming back hears their section first, and can start from the beginning instead', async () => {
    const { audio, times } = setup({ resumeStep: 1 }, '/notes/audio/carry.words.json')
    expect(screen.getByTestId('listen-btn')).toHaveTextContent('Carry on listening')
    expect(screen.getByTestId('listen-btn')).toHaveTextContent('From: More')
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    await act(async () => { await Promise.resolve() })
    expect(times.at(-1)).toBeCloseTo(startOf('More'))
    expect(audio.muted).toBe(false)
    expect(playSpy).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Turn off listening' }))
    await act(async () => { fireEvent.click(screen.getByTestId('listen-top')) })
    expect(times.at(-1)).toBe(0)
  })

  it('a new learner just gets Listen, from the start', () => {
    setup({}, '/notes/audio/fresh.words.json')
    expect(screen.getByTestId('listen-btn')).toHaveTextContent('Listen with Chinasa')
    expect(screen.queryByTestId('listen-top')).toBeNull()
  })

  it('with listening off, tapping a word does nothing; the learner just reads', async () => {
    const { times } = setup({ initialMode: 'revise' }, '/notes/audio/tap.words.json')
    const el = screen.getByText('Hidden words come later here.')
    const node = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()
    document.caretRangeFromPoint = () => ({ startContainer: node, startOffset: 8 })
    await act(async () => { fireEvent.click(el, { clientX: 5, clientY: 5 }) })
    expect(times).toEqual([])
    expect(screen.queryByTestId('listen-bar')).toBeNull()
    expect(screen.getByTestId('listen-btn')).toHaveTextContent('OFF')
    delete document.caretRangeFromPoint
  })

  it('with listening on, tapping a word reads from that word; Turn off stops it', async () => {
    const { times } = setup({ initialMode: 'revise' }, '/notes/audio/tap.words.json')
    const textOf = (s) => {
      const el = screen.getByText(s)
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      return w.nextNode()
    }
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    await act(async () => { await Promise.resolve() })
    expect(screen.getByTestId('listen-on')).toHaveTextContent('Listening is ON')
    const node = textOf('Hidden words come later here.')
    document.caretRangeFromPoint = () => ({ startContainer: node, startOffset: 8 })
    await act(async () => { fireEvent.click(node.parentElement, { clientX: 5, clientY: 5 }) })
    await act(async () => { await Promise.resolve() })
    expect(times.at(-1)).toBeCloseTo(startOf('words'))
    expect(screen.getByTestId('listen-bar')).toBeInTheDocument()

    const skipped = textOf('Nobody reads this part at all.')
    document.caretRangeFromPoint = () => ({ startContainer: skipped, startOffset: 2 })
    await act(async () => { fireEvent.click(skipped.parentElement, { clientX: 5, clientY: 5 }) })
    expect(screen.getByTestId('listen-caption')).toHaveTextContent('That part is not in the reading yet.')

    await act(async () => { fireEvent.click(screen.getByTestId('listen-off')) })
    expect(screen.queryByTestId('listen-on')).toBeNull()
    const n = times.length
    document.caretRangeFromPoint = () => ({ startContainer: node, startOffset: 8 })
    await act(async () => { fireEvent.click(node.parentElement, { clientX: 5, clientY: 5 }) })
    expect(times.length).toBe(n)
    expect(screen.queryByTestId('listen-bar')).toBeNull()
    delete document.caretRangeFromPoint
  })
})

describe('Read from a purple word', () => {
  it('the word meaning offers Read from here, which starts the reading at that word', async () => {
    const r = render(
      <MemoryRouter>
        <ReaderEngine
          note={{ title: CONJUNCTIONS_NOTE.title }}
          blocks={CONJUNCTIONS_BLOCKS}
          reading={{ ...READING, words: '/notes/audio/purple.words.json' }}
          onBack={vi.fn()}
        />
      </MemoryRouter>,
    )
    const audio = r.container.querySelector('audio')
    const times = []
    Object.defineProperty(audio, 'currentTime', { get: () => times.at(-1) ?? 0, set: (v) => { times.push(v) }, configurable: true })
    fireEvent.click(screen.getAllByRole('button', { name: 'conjunction' })[0])
    const sheet = screen.getByRole('dialog', { name: /meaning of conjunction/i })
    await act(async () => { fireEvent.click(within(sheet).getByTestId('read-from-here')) })
    await act(async () => { await Promise.resolve() })
    expect(times.at(-1)).toBeCloseTo(0.25)
    expect(screen.queryByRole('dialog', { name: /meaning of conjunction/i })).toBeNull()
  })

  // A reading not on the device yet: the press downloads it, says so where
  // the learner is looking, and ▶ then starts at the word, not at the top.
  it('before the reading is downloaded, Read from here downloads it and ▶ then starts at that word', async () => {
    let finish
    cachedReading.mockReset().mockImplementation(() => Promise.resolve(null))
    downloadReading.mockReset().mockImplementation(() => new Promise((res) => { finish = res }))
    await act(async () => { renderEngine({ reading: LOCKED_READING }) })
    const audio = document.querySelector('audio')
    const times = []
    Object.defineProperty(audio, 'currentTime', { get: () => times.at(-1) ?? 0, set: (v) => { times.push(v) }, configurable: true })
    fireEvent.click(screen.getAllByRole('button', { name: 'conjunction' })[0])
    await act(async () => { fireEvent.click(screen.getByTestId('read-from-here')) })
    expect(downloadReading).toHaveBeenCalledTimes(1)
    expect(playSpy).not.toHaveBeenCalled()
    const bar = screen.getByTestId('listen-waiting')
    expect(bar).toHaveTextContent('Downloading the reading (3.6 MB). It will start from “conjunction”.')
    await act(async () => { finish({ audio: 'blob:audio', words: TIMINGS }) })
    expect(bar).toHaveTextContent('Ready. Press ▶ to hear it from “conjunction”.')
    await act(async () => { fireEvent.click(within(bar).getByRole('button', { name: 'Read from conjunction' })) })
    expect(times.at(-1)).toBeCloseTo(0.25)
    expect(playSpy).toHaveBeenCalled()
    expect(screen.queryByTestId('listen-waiting')).toBeNull()
    expect(screen.getByTestId('listen-bar')).toBeInTheDocument()
  })

  it('without a plan, Read from here asks for a plan and downloads nothing', async () => {
    downloadReading.mockReset()
    const onListenLocked = vi.fn()
    renderEngine({ reading: LOCKED_READING, listenLocked: true, onListenLocked })
    fireEvent.click(screen.getAllByRole('button', { name: 'conjunction' })[0])
    await act(async () => { fireEvent.click(screen.getByTestId('read-from-here')) })
    expect(onListenLocked).toHaveBeenCalledTimes(1)
    expect(downloadReading).not.toHaveBeenCalled()
    expect(screen.queryByTestId('listen-waiting')).toBeNull()
  })

  it('no Read from here on a note without a recording', () => {
    renderEngine()
    fireEvent.click(screen.getAllByRole('button', { name: 'conjunction' })[0])
    expect(screen.queryByTestId('read-from-here')).toBeNull()
  })
})

describe('Listen paused before the sound starts', () => {
  it('does not report a fault', async () => {
    let stop
    playSpy.mockImplementation(() => new Promise((_, reject) => { stop = reject }))
    renderEngine({ reading: READING })
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    await act(async () => { stop(Object.assign(new Error('interrupted by pause()'), { name: 'AbortError' })) })
    expect(screen.queryByText(/could not play/i)).toBeNull()
  })

  it('still reports a sound that cannot play', async () => {
    playSpy.mockImplementation(() => Promise.reject(Object.assign(new Error('no'), { name: 'NotSupportedError' })))
    renderEngine({ reading: READING })
    await act(async () => { fireEvent.click(screen.getByTestId('listen-btn')) })
    expect(screen.getByText(/could not play/i)).toBeInTheDocument()
  })
})
