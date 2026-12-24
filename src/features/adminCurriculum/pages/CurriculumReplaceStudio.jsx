import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import SeoHelmet from '../../../shared/components/SeoHelmet'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import LeaveGuard from '../../../shared/components/LeaveGuard'
import { useToast } from '../../../shared/components/Toast'
import {
  activateVersion,
  deleteArchivedRag,
  deleteOldVersion,
  formatSubject,
  getActiveVersionMeta,
  getSyllabusSummary,
  invalidateKbCache,
  isPlausibleVersionId,
  listSyllabi,
  rollbackVersion,
  subscribeDraftSummary,
  subscribeUploadStatus,
  timestampToDate,
  uploadSyllabusFile,
} from '../lib/syllabusReplaceService'
import {
  compareSyllabi, stampForFile, syllabusFiles, syllabusName, versionFromName,
} from '../lib/uploadStatusCore'
import { expandKbLessons } from '../../../utils/adminCbcKbService'

const ACCEPT_XLSX = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const CARD = 'theme-card theme-text rounded-2xl border theme-border p-4 space-y-3'
const INPUT = 'w-full min-h-[44px] rounded-xl border theme-border theme-card theme-text px-3 py-2 text-base'
const SWITCH_WORD = 'REPLACE'
const DELETE_WORD = 'DELETE'
const NO_DRAFTS = { loaded: false, topicCount: 0, subtopicCount: 0, bySubject: {}, topics: [] }

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const sizeOf = (s) => `${count(s.topicCount, 'topic')}, ${count(Object.keys(s.bySubject || {}).length, 'subject')}`
const sameWord = (typed, word) => typed.trim().toUpperCase() === word

/** A refused call in words. The server's own text carries codes and field names. */
function reasonFor(result) {
  if (result?.code === 'functions/failed-precondition') return 'Something changed since you opened this page. Open it again and check.'
  if (result?.code === 'functions/permission-denied') return 'Your account is not allowed to do this.'
  return 'Check your internet and try again.'
}

/**
 * `/admin/curriculum/replace` — put a whole new national syllabus in place of
 * the present one.
 *
 *   1. name it   2. send the files   3. check what was read   4. start using it
 *
 * Nothing teachers use changes before step 4. The server reads each file as it
 * arrives (`parseSyllabusUpload`), keeps the topics as drafts, and switches in
 * one go (`activateSyllabusVersion`). It does NOT compare sizes, so step 4 does:
 * it puts the present syllabus beside the new one and asks for a typed word when
 * anything would be lost or could not be checked.
 *
 * The name in work is in the address (`?version=`), so an unfinished upload is
 * still open after a refresh; the ones left earlier are listed at the top.
 */
export default function CurriculumReplaceStudio() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const chosen = params.get('version') || ''
  const versionId = isPlausibleVersionId(chosen) ? chosen : ''

  const [active, setActive] = useState({ status: 'loading' })
  const [present, setPresent] = useState() // undefined = counting, null = could not count
  const [stored, setStored] = useState({ status: 'loading' })
  const [name, setName] = useState(() => `${new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} syllabus`)

  const [uploads, setUploads] = useState([])
  const [statusRows, setStatusRows] = useState([])
  const [draft, setDraft] = useState(NO_DRAFTS)
  const [draftFailed, setDraftFailed] = useState(false)
  const [openSubject, setOpenSubject] = useState(null)

  const [busy, setBusy] = useState('')
  const [asking, setAsking] = useState(null) // { kind: 'switch' | 'back' | 'version' | 'books', version? }
  const [typed, setTyped] = useState('')

  const fileInputRef = useRef(null)
  // The latest status documents, for a callback that outlives its render.
  // null = not loaded yet.
  const statusRowsRef = useRef(null)

  const loadActive = useCallback(async () => {
    const meta = await getActiveVersionMeta()
    // On a failed read the service answers with the first syllabus ever used;
    // acting on that guess is how the wrong one gets replaced.
    if (meta.error) { setActive({ status: 'error' }); return null }
    setActive({ status: 'ready', ...meta })
    setPresent(undefined)
    getSyllabusSummary(meta.version)
      .then(setPresent)
      .catch((err) => { console.error('present syllabus could not be counted', err); setPresent(null) })
    return meta
  }, [])

  const loadStored = useCallback(async () => {
    try {
      setStored({ status: 'ready', ...(await listSyllabi()) })
    } catch (err) {
      console.error('stored syllabuses could not be listed', err)
      setStored({ status: 'error' })
    }
  }, [])

  useEffect(() => { loadActive(); loadStored() }, [loadActive, loadStored])

  // Live: what the server has read so far for the syllabus in work.
  useEffect(() => {
    setUploads([]); setStatusRows([]); setDraft(NO_DRAFTS); setDraftFailed(false)
    if (!versionId) return undefined
    const failed = (r) => { console.error('syllabus progress could not be read', r.error); setDraftFailed(true) }
    const stopStatus = subscribeUploadStatus(versionId, (r) => {
      if (!r.ok) { failed(r); return }
      statusRowsRef.current = r.rows
      setStatusRows(r.rows)
    })
    const stopDrafts = subscribeDraftSummary(versionId, (r) => {
      if (!r.ok) { failed(r); return }
      setDraft({ loaded: true, ...r })
    })
    return () => { stopStatus(); stopDrafts(); statusRowsRef.current = null }
  }, [versionId])

  const files = useMemo(() => syllabusFiles(uploads, statusRows), [uploads, statusRows])
  const waitingFor = files.filter((f) => f.status === 'uploading' || f.status === 'parsing').length
  const sending = files.some((f) => f.status === 'uploading')
  const verdict = compareSyllabi({ present, next: draft, files })
  const isLive = Boolean(versionId && active.version === versionId)
  const openVersion = (id) => setParams(id ? { version: id } : {}, { replace: true })

  function start(e) {
    e.preventDefault()
    const id = versionFromName(name)
    if (!isPlausibleVersionId(id)) { toast.error('Type a name with at least three letters or numbers.'); return }
    if (id === active.version || stored.stored?.some((v) => v.version === id)) {
      toast.error('A syllabus with that name is already kept. Type another name.')
      return
    }
    openVersion(id)
  }

  function sendFiles(list) {
    const xlsx = list.filter((f) => /\.xlsx$/i.test(f.name))
    if (xlsx.length < list.length) toast.error('Only Excel files (.xlsx) can be read. The others were left out.')
    for (const file of xlsx) {
      const id = `${Date.now()}-${file.name}`
      const rowsAtStart = statusRowsRef.current
      const priorStamp = stampForFile(rowsAtStart, file.name)
      const patch = (change) => setUploads((rows) => rows.map((r) => (r.id === id ? { ...r, ...change } : r)))
      setUploads((rows) => [...rows, {
        id, filename: file.name, upload: 0, status: 'uploading', topicCount: null, error: null, priorStamp,
      }])
      uploadSyllabusFile({
        version: versionId,
        file,
        onProgress: ({ bytesTransferred, totalBytes }) => patch({
          upload: totalBytes ? Math.round((bytesTransferred / totalBytes) * 100) : 0,
        }),
      }).then(() => {
        // Started before the status documents had loaded: read the old stamp now.
        const stamp = rowsAtStart ? priorStamp : stampForFile(statusRowsRef.current, file.name)
        patch({ upload: 100, status: 'parsing', priorStamp: stamp })
      }).catch((err) => {
        console.error('syllabus file did not send', err)
        patch({ status: 'error', error: 'The file was not sent. Check your internet and send it again.' })
      })
    }
  }

  function ask(next) { setTyped(''); setAsking(next) }

  /** Run one button's work: one at a time, and say how it ended. */
  async function run(kind, work) {
    setBusy(kind)
    try {
      await work()
    } catch (err) {
      console.error(`syllabus ${kind} failed`, err)
      toast.error('That did not work. Check your internet and try again.')
    } finally {
      setBusy('')
      setAsking(null)
    }
  }

  const switchOn = () => run('switch', async () => {
    const result = await activateVersion({ version: versionId, expectedPreviousVersion: active.version })
    const meta = await loadActive()
    loadStored()
    // A lost answer is not a "no": the page looks at which one is in use.
    if (result.ok || meta?.version === versionId) {
      toast.success(`Teachers now use ${syllabusName(versionId)}. You can go back to the old one from this page.`)
    } else {
      toast.error(`The syllabus was not changed. ${reasonFor(result)}`)
    }
  })

  const goBack = () => run('back', async () => {
    const target = active.previousVersion
    const result = await rollbackVersion({ expectedCurrentVersion: active.version })
    const meta = await loadActive()
    loadStored()
    if (result.ok || meta?.version === target) toast.success(`Teachers use ${syllabusName(target)} again.`)
    else toast.error(`The syllabus was not changed. ${reasonFor(result)}`)
  })

  const removeVersion = (version) => run('version', async () => {
    const result = await deleteOldVersion({ version, confirmVersion: version })
    if (result.ok) toast.success(`${syllabusName(version)} is deleted.`)
    else toast.error(`${syllabusName(version)} was not deleted. ${reasonFor(result)}`)
    await loadStored()
  })

  const removeBooks = () => run('books', async () => {
    const result = await deleteArchivedRag()
    if (result.ok) toast.success(`${count(result.deleted?.curriculum ?? 0, 'teaching book')} deleted.`)
    else toast.error(`The teaching books were not deleted. ${reasonFor(result)}`)
    await loadStored()
  })

  const refreshTools = () => run('refresh', async () => {
    const result = await invalidateKbCache()
    if (result.ok) toast.success('Done. The teachers’ tools read the syllabus again within a minute.')
    else toast.error(`That did not work. ${reasonFor(result)}`)
  })

  const rebuildLessons = () => run('lessons', async () => {
    const result = await expandKbLessons({ version: active.version })
    if (result.ok) toast.success(`Done. ${count(result.topicsScanned ?? 0, 'topic')} checked.`)
    else toast.error(`That did not work. ${reasonFor(result)}`)
  })

  const waiting = (stored.waiting || []).filter((v) => v.version !== versionId && v.version !== active.version)
  const kept = (stored.stored || []).filter((v) => v.version !== active.version && v.version !== active.previousVersion)
  const since = timestampToDate(active.activatedAt)
  // The books setting comes back with the old syllabus (rollbackSyllabusVersion).
  const booksNow = active.usePrivateCurriculum !== false
  const booksBack = active.previousUsePrivateCurriculum !== false
  const canSwitch = versionId && !isLive && draft.topicCount > 0 && active.status === 'ready' && present !== undefined && !draftFailed

  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-6 space-y-4 theme-text">
      <SeoHelmet title="New national syllabus · Admin" path="/admin/curriculum/replace" noIndex />
      <LeaveGuard
        when={sending}
        title="Leave while a file is being sent?"
        message="A file is still on its way. If you leave now it is not sent."
      />

      <header className="space-y-1">
        <h1 className="text-2xl font-black">New national syllabus</h1>
        <p className="text-sm theme-text-muted">
          Use this only when the whole syllabus changes. To correct one topic, open{' '}
          <Link to="/admin/cbc-kb" className="underline font-bold">Syllabus topics</Link>.
        </p>
      </header>

      {active.status === 'error' ? (
        <ContentLoadError title="We could not see which syllabus is in use" message="Check your internet and try again." onRetry={loadActive} />
      ) : (
        <section className={CARD} aria-label="The syllabus in use">
          <p className="text-sm theme-text-muted">Teachers use this syllabus now</p>
          <p className="text-lg font-black">{active.status === 'loading' ? 'Loading…' : syllabusName(active.version)}</p>
          {present?.topicCount > 0 && <p className="text-sm">{sizeOf(present)}</p>}
          {active.previousVersion && (
            <Button variant="secondary" size="md" disabled={busy !== ''} onClick={() => ask({ kind: 'back' })}>
              Go back to {syllabusName(active.previousVersion)}
            </Button>
          )}
        </section>
      )}

      {waiting.length > 0 && (
        <section className={CARD} aria-label="Not finished">
          <h2 className="font-black">Not finished</h2>
          <ul className="space-y-3">
            {waiting.map((v) => {
              const failed = v.files.filter((f) => f.status === 'error').length
              return (
                <li key={v.version} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0">
                    <strong className="block break-words">{syllabusName(v.version)}</strong>
                    <span className="text-sm theme-text-muted">
                      {sizeOf(v)}{failed ? `, ${count(failed, 'file')} did not work` : ''}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="md" onClick={() => openVersion(v.version)}>Continue</Button>
                    <Button variant="ghost" size="md" disabled={busy !== ''} aria-label={`Delete ${syllabusName(v.version)}`} onClick={() => ask({ kind: 'version', version: v.version, unfinished: true })}>Delete</Button>
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      {stored.status === 'error' && !versionId && (
        <ContentLoadError title="We could not look for unfinished uploads" message="Check your internet and try again." onRetry={loadStored} />
      )}

      {!versionId ? (
        <form className={CARD} onSubmit={start}>
          <h2 className="font-black">1. Give the new syllabus a name</h2>
          <label className="block text-sm space-y-1">
            <span className="theme-text-muted">Name</span>
            <input className={INPUT} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </label>
          <p className="text-sm theme-text-muted">Nothing changes for teachers until the last step.</p>
          {/* Until the stored names are known, a name already in use could be taken. */}
          <Button type="submit" disabled={active.status !== 'ready' || stored.status !== 'ready'}>Next: send the files</Button>
        </form>
      ) : isLive ? (
        <section className={CARD}>
          <h2 className="font-black">This syllabus is live</h2>
          <p className="text-sm">
            Teachers use {syllabusName(versionId)}
            {since ? ` since ${since.toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}` : ''}.
            {active.previousVersion ? ' If something is wrong, go back to the old one with the button above.' : ''}
          </p>
          <Button variant="secondary" onClick={() => openVersion('')}>Close</Button>
        </section>
      ) : (
        <>
          <section className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-black min-w-0 break-words">{syllabusName(versionId)}</h2>
              <Button variant="secondary" size="md" disabled={sending} onClick={() => { openVersion(''); loadStored() }}>Close</Button>
            </div>
            <h3 className="font-bold">2. Send the Excel files</h3>
            <div
              onDragEnter={(e) => e.preventDefault()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); sendFiles(Array.from(e.dataTransfer?.files || [])) }}
              className="rounded-2xl border-2 border-dashed theme-border p-4 text-center space-y-2"
            >
              <Button onClick={() => fileInputRef.current?.click()}>Choose files</Button>
              <p className="text-sm theme-text-muted">
                One Excel file (.xlsx) for each subject, up to 25 MB. On a computer you can also drop them here.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPT_XLSX}
                multiple
                className="hidden"
                aria-label="Excel files"
                onChange={(e) => { sendFiles(Array.from(e.target.files || [])); e.target.value = '' }}
              />
            </div>
            {draftFailed && (
              <p role="alert" className="text-sm font-bold text-rose-700">
                We could not see how the files are doing. Check your internet, then open this page again.
              </p>
            )}
            {files.length > 0 && (
              <ul aria-label="Files">
                {files.map((f) => <FileRow key={f.id} file={f} />)}
              </ul>
            )}
            {verdict.failed.length > 0 && (
              <p className="text-sm theme-text-muted">
                Correct a file that did not work and send it again with the same name.
              </p>
            )}
          </section>

          {draft.topicCount > 0 && (
            <section className={CARD}>
              <h3 className="font-bold">3. Check what was read</h3>
              <p className="text-sm">{sizeOf(draft)}, {count(draft.subtopicCount, 'sub-topic')}</p>
              <ul className="space-y-2">
                {Object.entries(draft.bySubject).sort(([a], [b]) => a.localeCompare(b)).map(([subject, n]) => (
                  <li key={subject} className="rounded-xl border theme-border">
                    <button
                      type="button"
                      aria-expanded={openSubject === subject}
                      onClick={() => setOpenSubject(openSubject === subject ? null : subject)}
                      className="w-full min-h-[44px] px-3 flex items-center justify-between gap-3 text-sm font-bold text-left"
                    >
                      <span>{openSubject === subject ? '▾' : '▸'} {formatSubject(subject)}</span>
                      <span className="theme-text-muted">{count(n, 'topic')}</span>
                    </button>
                    {openSubject === subject && (
                      <ul className="px-3 pb-3 text-sm space-y-1 max-h-72 overflow-y-auto">
                        {draft.topics.filter((t) => (t.subject || 'unknown') === subject)
                          .sort((a, b) => String(a.grade).localeCompare(String(b.grade)))
                          .map((t) => (
                            <li key={t.id} className="flex gap-3">
                              <span className="w-10 shrink-0 font-bold">{t.grade}</span>
                              <span className="break-words min-w-0">{t.topic}</span>
                            </li>
                          ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {draft.topicCount > 0 && (
            <section className={CARD}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold">4. Start using it</h3>
                {present !== undefined && !verdict.complete && (
                  <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-1 text-xs font-bold">Not complete</span>
                )}
              </div>
              <Comparison active={active} present={present} draft={draft} verdict={verdict} />
              <Button disabled={!canSwitch || waitingFor > 0 || busy !== ''} onClick={() => ask({ kind: 'switch' })}>
                {waitingFor > 0 ? `Wait, ${count(waitingFor, 'file')} still being read` : 'Start using this syllabus'}
              </Button>
            </section>
          )}
        </>
      )}

      <details className="theme-text group">
        <summary className="min-h-[44px] flex items-center cursor-pointer font-bold"><span aria-hidden="true" className="mr-2 transition-transform group-open:rotate-90">▸</span>Advanced</summary>
        <div className="space-y-4 pt-2">
          <section className={CARD}>
            <h2 className="font-black">If the teachers’ tools show old topics</h2>
            <Button variant="secondary" loading={busy === 'refresh'} disabled={busy !== ''} onClick={refreshTools}>
              Make the tools read the syllabus again
            </Button>
            <Button variant="secondary" loading={busy === 'lessons'} disabled={busy !== '' || active.status !== 'ready'} onClick={rebuildLessons}>
              Prepare every sub-topic for the AI tools
            </Button>
            <p className="text-sm theme-text-muted">Both are safe to press again. Nothing is deleted.</p>
          </section>

          <section className={CARD}>
            <h2 className="font-black">Old syllabuses kept</h2>
            {stored.status === 'loading' && <p className="text-sm theme-text-muted">Loading…</p>}
            {stored.status === 'error' && <p className="text-sm theme-text-muted">The list did not load. Open this page again.</p>}
            {stored.status === 'ready' && kept.length === 0 && (
              <p className="text-sm theme-text-muted">None, apart from the one in use{active.previousVersion ? ' and the one you can go back to' : ''}.</p>
            )}
            {kept.map((v) => (
              <div key={v.version} className="flex flex-wrap items-center justify-between gap-2">
                <span><strong>{syllabusName(v.version)}</strong> · {count(v.topicCount, 'topic')}</span>
                <Button variant="secondary" disabled={busy !== ''} onClick={() => ask({ kind: 'version', version: v.version })}>Delete</Button>
              </div>
            ))}
          </section>

          <section className={CARD}>
            <h2 className="font-black">Delete all teaching books</h2>
            <p className="text-sm theme-text-muted">
              Removes every book on the{' '}
              <Link to="/admin/curriculum-upload" className="underline font-bold">Teaching books</Link> page.
              {active.usePrivateCurriculum !== false && ' The AI tools read them now, so they cannot be deleted. That changes when a new syllabus is in use.'}
            </p>
            <Button variant="danger" disabled={busy !== '' || active.usePrivateCurriculum !== false} onClick={() => ask({ kind: 'books' })}>
              Delete all teaching books
            </Button>
          </section>
        </div>
      </details>

      <ConfirmDialog
        open={asking?.kind === 'switch'}
        title={`Start using ${syllabusName(versionId)}?`}
        confirmLabel="Start using it"
        variant={verdict.complete ? 'primary' : 'danger'}
        loading={busy === 'switch'}
        confirmDisabled={!verdict.complete && !sameWord(typed, SWITCH_WORD)}
        onConfirm={switchOn}
        onCancel={() => setAsking(null)}
        message={(
          <div className="space-y-3">
            {/* Scrolls by itself, so the box to type in stays on a small phone. */}
            <div className="max-h-[26vh] overflow-y-auto" tabIndex={0} role="group" aria-label="What changes">
              <Comparison active={active} present={present} draft={draft} verdict={verdict} />
            </div>
            <p>The new topics are added to what teachers’ tools read, and the AI tools stop reading the Teaching books. Your corrections on Syllabus topics are kept. The old syllabus is kept, so you can go back.</p>
            {!verdict.complete && <TypeWord word={SWITCH_WORD} value={typed} onChange={setTyped} />}
          </div>
        )}
      />
      <ConfirmDialog
        open={asking?.kind === 'back'}
        title={`Go back to ${syllabusName(active.previousVersion)}?`}
        message={`Teachers’ tools read the topics of ${syllabusName(active.previousVersion)} again. ${syllabusName(active.version)} is kept, so you can change back.${booksBack === booksNow ? '' : ` The AI tools ${booksBack ? 'read' : 'stop reading'} the Teaching books again.`}`}
        confirmLabel="Go back to it"
        variant="primary"
        loading={busy === 'back'}
        onConfirm={goBack}
        onCancel={() => setAsking(null)}
      />
      <ConfirmDialog
        open={asking?.kind === 'version' || asking?.kind === 'books'}
        title={asking?.kind === 'books' ? 'Delete all teaching books?' : `Delete ${syllabusName(asking?.version)}?`}
        confirmLabel="Delete for ever"
        loading={busy === 'version' || busy === 'books'}
        confirmDisabled={!sameWord(typed, DELETE_WORD)}
        onConfirm={() => (asking.kind === 'books' ? removeBooks() : removeVersion(asking.version))}
        onCancel={() => setAsking(null)}
        message={(
          <div className="space-y-3">
            <p>
              {asking?.kind === 'books'
                ? `${stored.books == null ? 'Every teaching book' : count(stored.books, 'teaching book')} will be deleted.`
                : asking?.unfinished ? 'What was read from its files is deleted. Teachers never used it, so nothing changes for them.'
                  : 'All its topics are deleted.'} This cannot be undone.
            </p>
            <TypeWord word={DELETE_WORD} value={typed} onChange={setTyped} />
          </div>
        )}
      />
    </div>
  )
}

/** Now against new, and what would be lost. Said the same on the page and in the question. */
function Comparison({ active, present, draft, verdict }) {
  return (
    <div className="text-sm space-y-1 theme-text">
      <p><strong>Now:</strong> {present?.topicCount ? sizeOf(present) : present === undefined ? 'counting…' : `we could not count ${syllabusName(active.version)}`}</p>
      <p><strong>New:</strong> {sizeOf(draft)}</p>
      {verdict.missing.length > 0 && (
        <p className="font-bold text-rose-700">
          The new syllabus has no topics for: {verdict.missing.map(formatSubject).join(', ')}. Teachers’ tools keep the
          topics built into the app for these.
        </p>
      )}
      {verdict.smaller && (
        <p className="font-bold text-rose-700">
          The new syllabus has {count(present.topicCount - draft.topicCount, 'topic')} fewer.
        </p>
      )}
      {verdict.failed.length > 0 && (
        <p className="font-bold text-rose-700 break-words">Not read: {verdict.failed.join(', ')}.</p>
      )}
    </div>
  )
}

function TypeWord({ word, value, onChange }) {
  return (
    <label className="block space-y-1">
      <span>Type <strong className="theme-text">{word}</strong> if you are sure.</span>
      <input className={INPUT} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" autoCapitalize="characters" />
    </label>
  )
}

function FileRow({ file: f }) {
  const failed = f.status === 'error'
  const said = {
    uploading: `Sending, ${f.upload || 0}%`,
    parsing: 'Being read. This can take a few minutes.',
    parsed: f.topicCount ? `${count(f.topicCount, 'topic')} read` : 'Read. It holds the term plan, not topics.',
    error: `Did not work. ${f.error || ''}`,
  }[f.status]
  return (
    <li className="py-3 border-t first:border-t-0 theme-border">
      <p className="font-bold text-sm break-words">{f.filename}</p>
      <p className={`text-sm break-words ${failed ? 'text-rose-700 font-bold' : 'theme-text-muted'}`}>{said}</p>
      {!failed && f.warnings?.length > 0 && (
        <details className="mt-1 text-sm group">
          <summary className="cursor-pointer min-h-[36px] flex items-center font-bold"><span aria-hidden="true" className="mr-2 transition-transform group-open:rotate-90">▸</span>{count(f.warnings.length, 'row or sheet', 'rows or sheets')} to check</summary>
          <ul className="ml-4 list-disc space-y-0.5">
            {f.warnings.map((w, i) => <li key={i} className="break-words">{w}</li>)}
          </ul>
        </details>
      )}
    </li>
  )
}
