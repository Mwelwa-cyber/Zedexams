/**
 * LearnerDownloadsPage — Downloads and storage (/offline) as a LEARNER sees it,
 * inside the learner shell, on the Z-Study look (2026-12-20).
 *
 * The owner picked "update" for this page from the old-look mockup: it used to
 * render under the legacy Navbar (whose menu is the retired Lessons / Quizzes /
 * Exams / Results list) in plain slate Tailwind. Teachers keep
 * OfflineLibraryPage inside the teacher shell; nothing about that arm changes.
 *
 * It lists everything a learner has saved, from the three places it is kept:
 * notes (offlineStore), past papers (features/papers) and the Listen
 * recordings (features/notes). A note or a paper opens from its row, and each
 * shows its own title, never the raw document id.
 */
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import '../shared/styles/learnerTheme.css'
import './learnerDownloads.css'
import SeoHelmet from '../shared/components/SeoHelmet'
import LearnerPageTop from '../shared/components/LearnerPageTop'
import LearnerLoading from '../shared/components/LearnerLoading'
import Icon from '../shared/components/Icon'
import ConfirmDialog from '../shared/components/ConfirmDialog'
import { Download, Trash2 } from '../shared/components/icons'
import { useBackTo } from '../shared/hooks/useGoBack.js'
import { listSavedPapers, removePaperOffline } from '../features/papers'
import { forgetReading, listSavedReadings } from '../features/notes'
import { getCachedPublishedPapers } from '../utils/pastPapers'
import { listEntries, getContent, clearUnpinned, clearPinned } from './offlineStore.js'
import { unpin } from './contentCache.js'
import { summarizeStorage, formatBytes } from './storageStatsCore.js'

const KIND = {
  quiz: 'Quiz', test: 'Test', exam: 'Exam', 'exam-paper': 'Exam paper',
  lesson: 'Lesson', 'lesson-notes': 'Lesson notes', note: 'Note',
  worksheet: 'Worksheet', flashcards: 'Flashcards', 'past-paper': 'Past paper',
  curriculum: 'Curriculum', image: 'Picture', diagram: 'Diagram', reading: 'Recording',
}

/** Papers and recordings, in the shape the saved notes come in. */
async function otherDownloads() {
  const [papers, readings] = await Promise.all([listSavedPapers(), listSavedReadings()])
  const known = papers.some((p) => !p.title) ? getCachedPublishedPapers() || [] : []
  return [
    ...papers.map((p) => ({
      key: `past-paper:${p.id}`,
      type: 'past-paper',
      id: p.id,
      size: p.size,
      title: p.title || known.find((k) => k.id === p.id)?.title || 'Past paper',
      to: `/papers/${p.id}`,
      pinned: true,
      remove: () => removePaperOffline(p.id),
    })),
    ...readings.map((r) => ({
      key: `reading:${r.audioPath}`,
      type: 'reading',
      size: r.size,
      title: r.title ? `${r.title} (Listen)` : 'Note recording',
      pinned: true,
      remove: () => forgetReading(r),
    })),
  ]
}

/** A readable name for a saved item, from its saved copy; never the raw id. */
export function savedItemTitle(payload, type) {
  const t = payload && typeof payload === 'object'
    ? (payload.title || payload.name || payload.topic || '')
    : ''
  const clean = String(t || '').trim()
  return clean || `Saved ${(KIND[type] || 'item').toLowerCase()}`
}

/** Share of the bar each part takes, in whole percent, never below 0. */
export function storageBarParts(summary) {
  const total = Number(summary?.totalBytes) || 0
  if (total <= 0) return { down: 0, cache: 0 }
  const down = Math.round(((Number(summary.downloadedBytes) || 0) / total) * 100)
  const cache = Math.max(0, Math.min(100 - down, Math.round(((Number(summary.cacheBytes) || 0) / total) * 100)))
  return { down: Math.max(0, Math.min(100, down)), cache }
}

const DID_NOT_WORK = 'That did not work. Try again.'

export default function LearnerDownloadsPage() {
  const back = useBackTo('/settings')
  const [summary, setSummary] = useState(() => summarizeStorage([]))
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [askAll, setAskAll] = useState(false)
  // What the last button did, in words: { ok, text } or null.
  const [said, setSaid] = useState(null)

  const load = useCallback(async () => {
    const [entries, others] = await Promise.all([listEntries(), otherDownloads()])
    const now = summarizeStorage([...entries, ...others])
    setSummary(now)
    const pinned = entries.filter((e) => e.pinned)
    const named = await Promise.all(pinned.map(async (e) => {
      let payload = null
      try { payload = (await getContent(e.type, e.id))?.payload ?? null } catch { /* the title is a nicety */ }
      return {
        ...e,
        title: savedItemTitle(payload, e.type),
        to: e.type === 'note' ? `/notes/${e.id}` : null,
        remove: () => unpin(e.type, e.id),
      }
    }))
    const all = [...named, ...others]
    setItems(all)
    setLoading(false)
    return { ...now, items: all }
  }, [])

  useEffect(() => { load() }, [load])

  // The store's own functions never throw, so the words come from what is on
  // the device afterwards: `words(after)` returns them, or null if it failed.
  const withBusy = useCallback(async (fn, words) => {
    setBusy(true)
    setSaid(null)
    try {
      await fn().catch(() => {})
      const text = words(await load())
      setSaid(text ? { ok: true, text } : { ok: false, text: DID_NOT_WORK })
    } catch {
      setSaid({ ok: false, text: DID_NOT_WORK })
    } finally {
      setBusy(false)
    }
  }, [load])

  const remove = (e) => withBusy(
    e.remove,
    (after) => (after.items.some((x) => x.key === e.key) ? null : `Removed ${e.title}.`),
  )
  const clearCache = () => withBusy(clearUnpinned, (after) => {
    const freed = (summary.cacheBytes || 0) - (after.cacheBytes || 0)
    return freed > 0 ? `Cleared ${formatBytes(freed)}.` : null
  })
  const removeAll = () => {
    setAskAll(false)
    return withBusy(
      () => Promise.all([clearPinned(), ...items.filter((e) => e.type === 'past-paper' || e.type === 'reading').map((e) => e.remove())]),
      (after) => (after.items.length ? null : 'All downloads removed.'),
    )
  }
  const bar = storageBarParts(summary)

  return (
    <>
      <SeoHelmet title="Downloads and storage" path="/offline" noIndex />

      <div className="zs-dl">
        <LearnerPageTop
          back={back}
          title="Downloads and storage"
          sub="What you download works without internet and is never removed by itself."
        />

        <section className="lhx-card zs-dl-use" aria-label="Space used on this device">
          <div className="zs-dl-use-top">
            <span className="zs-dl-use-label">Saved on this device</span>
            <span className="zs-dl-use-total">{formatBytes(summary.totalBytes)}</span>
          </div>
          <div className="zs-dl-bar" aria-hidden="true">
            <span className="zs-dl-bar-down" style={{ width: `${bar.down}%` }} />
            <span className="zs-dl-bar-cache" style={{ width: `${bar.cache}%` }} />
          </div>
          <dl className="zs-dl-facts">
            <div className="zs-dl-fact"><dt>Downloads</dt><dd>{formatBytes(summary.downloadedBytes)}</dd></div>
            <div className="zs-dl-fact"><dt>Saved while reading</dt><dd>{formatBytes(summary.cacheBytes)}</dd></div>
          </dl>
        </section>

        <section className="lhx-card" aria-labelledby="zs-dl-list-h">
          <h2 id="zs-dl-list-h" className="zs-dl-list-h">Downloaded</h2>
          {loading ? (
            <LearnerLoading shape="list" label="Looking on this device…" />
          ) : items.length === 0 ? (
            <p className="zs-dl-empty">Nothing downloaded yet. Tap Save on a note or a past paper to keep it here.</p>
          ) : (
            <ul className="zs-dl-list">
              {items.map((e) => (
                <li key={e.key} className="zs-dl-item">
                  <span className="zs-dl-ic" aria-hidden="true"><Icon as={Download} size="sm" strokeWidth={2.2} /></span>
                  <div className="zs-dl-main">
                    {e.to
                      ? <Link to={e.to} className="zs-dl-name zs-dl-open">{e.title}</Link>
                      : <p className="zs-dl-name">{e.title}</p>}
                    <p className="zs-dl-meta">{KIND[e.type] || 'Saved item'} · {formatBytes(e.size)}</p>
                  </div>
                  <button
                    type="button"
                    className="zs-dl-remove"
                    onClick={() => remove(e)}
                    disabled={busy}
                    aria-label={`Remove ${e.title}`}
                  >
                    <Icon as={Trash2} size="sm" strokeWidth={2.2} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="zs-dl-actions">
          <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={clearCache} disabled={busy || !summary.cacheBytes}>
            Clear files saved while reading
          </button>
          <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={() => setAskAll(true)} disabled={busy || items.length === 0}>
            Remove all downloads
          </button>
        </div>
        <ConfirmDialog
          open={askAll}
          title="Remove all downloads?"
          message="You will need the internet to save them again."
          confirmLabel="Remove all"
          cancelLabel="Keep them"
          emphasis="cancel"
          onConfirm={removeAll}
          onCancel={() => setAskAll(false)}
        />
        <p className={`zs-dl-said${said && !said.ok ? ' is-bad' : ''}`} role="status">{said?.text}</p>

        <p className="zs-dl-note">
          Files saved while reading are cleared by themselves when space runs low. Your account and plan details are never saved on the device.
        </p>
      </div>
    </>
  )
}
