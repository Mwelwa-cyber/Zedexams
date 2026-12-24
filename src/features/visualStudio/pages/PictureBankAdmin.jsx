// Picture bank admin (/admin/picture-bank) — the pictures teachers search when
// they add one to a test. Every picture nobody has looked at yet waits under
// "Check these first": pictures made with AI, cut out of sample papers, sent in
// by teachers, or uploaded many at a time. Only an admin's "Add to the bank"
// makes one findable.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import LeaveGuard from '../../../shared/components/LeaveGuard'
import PageHeader from '../../../shared/components/PageHeader'
import ResponsiveModal from '../../../shared/components/ResponsiveModal'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../contexts/AuthContext'
import { friendlyMessage } from '../../../utils/friendlyErrors'
import {
  listBankPictures, activateBankPicture, deleteBankPicture,
  uploadBankPicture, generateBankPicture, warmPictureUrls,
  bulkUploadStagedPictures, nameStagedPictures,
} from '../../../utils/pictureBankService'
import {
  cameFrom, detailsReady, findPictures, missingStarters, roughCost, startingDetails,
} from '../lib/pictureBankCore'
import { SUBJECT_OPTIONS, subjectLabel } from '../lib/subjectWords'

const plural = (n) => `${n} ${n === 1 ? 'picture' : 'pictures'}`

/** The service's own words are plain; anything with a code gets a friendly line. */
function why(err, fallback) {
  console.error(fallback, err)
  return err?.code ? friendlyMessage(err, fallback) : err?.message || fallback
}

export default function PictureBankAdmin() {
  const { currentUser } = useAuth()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [pictures, setPictures] = useState(null) // null until the bank has really been read
  const [failed, setFailed] = useState(false)
  const [urls, setUrls] = useState({}) // id -> resolved url
  const [open, setOpen] = useState(null) // the picture being edited
  const [pendingDelete, setPendingDelete] = useState(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [stagedBusy, setStagedBusy] = useState('') // '' | 'naming' | 'adding'
  const [askAddAll, setAskAddAll] = useState(null)

  const words = params.get('q') || ''
  const subject = params.get('subject') || 'all'
  const setParam = (key, value) => setParams((prev) => {
    const next = new URLSearchParams(prev)
    if (value && value !== 'all') next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const rows = await listBankPictures({})
      setPictures(rows)
      // Resolve preview URLs best effort, capped concurrency (up to 500 rows
      // can come back — see warmPictureUrls for why this isn't one request
      // per row).
      warmPictureUrls(rows, (id, u) => setUrls((m) => (m[id] ? m : { ...m, [id]: u })))
    } catch (err) {
      console.error('picture bank could not be read', err)
      setFailed(true)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const waiting = useMemo(() => (pictures || []).filter((p) => p.status === 'staged'), [pictures])
  const found = useMemo(() => findPictures(pictures, { subject, words }), [pictures, subject, words])
  const inBank = (pictures || []).filter((p) => p.status === 'active').length
  const waitingPage = useShowMore(waiting, 24)
  const foundPage = useShowMore(found, 48, `${subject}|${words}`)

  const urlFor = (p) => p.url || urls[p.id] || null

  async function save(pic, details) {
    try {
      await activateBankPicture(pic, { ...details, gradeBand: pic.gradeBand || '' })
      toast.success(pic.status === 'active' ? `“${details.name.trim()}” is saved.` : `“${details.name.trim()}” is in the bank. Teachers can find it now.`)
      await load()
      return true
    } catch (err) {
      toast.error(why(err, 'Could not save. Please try again.'))
      return false
    }
  }

  async function performDelete(pic) {
    setDeleteBusy(true)
    const ok = await deleteBankPicture(pic)
    setDeleteBusy(false)
    if (!ok) {
      toast.error('Could not delete it. Please try again.')
      return
    }
    setPendingDelete(null)
    toast.success('The picture is deleted.')
    await load()
  }

  async function nameWithAi(list) {
    if (!list.length) return
    setStagedBusy('naming')
    try {
      const res = await nameStagedPictures(list.map((p) => p.id))
      const left = list.length - (res?.named || 0)
      toast.success(`${plural(res?.named || 0)} named.${left > 0 ? ` ${left} could not be named.` : ''} Check them, then add them to the bank.`)
      await load()
    } catch (err) {
      toast.error(why(err, 'The names could not be made. Please try again.'))
    } finally {
      setStagedBusy('')
    }
  }

  const unnamed = waiting.filter((p) => !detailsReady(startingDetails(p)))
  const named = waiting.filter((p) => detailsReady(startingDetails(p)))

  async function addAll(list) {
    setAskAddAll(null)
    setStagedBusy('adding')
    let added = 0
    for (const pic of list) {
      try {
        await activateBankPicture(pic, { ...startingDetails(pic), gradeBand: pic.gradeBand || '' })
        added += 1
      } catch (err) {
        console.warn('picture could not be added', pic.id, err?.message)
      }
    }
    setStagedBusy('')
    if (added < list.length) toast.error(`${added} of ${list.length} pictures were added. Please try the rest again.`)
    else toast.success(`${plural(added)} added. Teachers can find them now.`)
    await load()
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6">
      <SeoHelmet title="Picture bank" noIndex />
      <PageHeader
        eyebrow="Pictures"
        title="Picture bank"
        description="Teachers search these pictures when they add one to a test. New ones wait here until you have checked them."
      />

      <AddPictures uid={currentUser?.uid} toast={toast} onDone={load} />

      {failed && !pictures ? (
        <ContentLoadError title="Couldn’t load the pictures" onRetry={load} />
      ) : !pictures ? (
        <p className="theme-text-muted text-sm" role="status">Loading the pictures…</p>
      ) : (
        <>
          <StarterPack pictures={pictures} uid={currentUser?.uid} toast={toast} onDone={load} />

          {waiting.length > 0 && (
            <section>
              <h2 className="theme-text text-lg font-extrabold">Check these first ({waiting.length})</h2>
              <p className="theme-text-muted mb-3 max-w-3xl text-sm">
                Teachers cannot see these yet. Give each one a clear name and the words a teacher would search for, then add it.
              </p>
              <div className="mb-4 flex flex-wrap gap-2">
                {unnamed.length > 0 && (
                  <button type="button" onClick={() => nameWithAi(unnamed)} disabled={Boolean(stagedBusy)} className="admin-game-btn-ghost min-h-[44px] text-sm disabled:opacity-50">
                    {stagedBusy === 'naming' ? 'Making the names…' : `Let the AI name ${unnamed.length === 1 ? 'the one' : `the ${unnamed.length}`} without a name`}
                  </button>
                )}
                {named.length > 1 && (
                  <button type="button" onClick={() => setAskAddAll(named)} disabled={Boolean(stagedBusy)} className="admin-game-btn-ghost min-h-[44px] text-sm disabled:opacity-50">
                    {stagedBusy === 'adding' ? 'Adding them…' : `Add all ${named.length} that have a name`}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {waitingPage.shown.map((p) => (
                  <WaitingCard
                    key={p.id}
                    pic={p}
                    url={urlFor(p)}
                    busy={Boolean(stagedBusy)}
                    onSave={save}
                    onDelete={() => setPendingDelete(p)}
                    onAutoName={() => nameWithAi([p])}
                  />
                ))}
              </div>
              <ShowMore {...waitingPage.more} />
            </section>
          )}

          <section>
            <h2 className="theme-text mb-3 text-lg font-extrabold">In the bank ({inBank})</h2>
            <div className="mb-4 flex flex-wrap gap-2">
              <input
                type="search"
                aria-label="Search the bank"
                value={words}
                onChange={(e) => setParam('q', e.target.value)}
                placeholder="Search by name or word…"
                className="admin-game-input min-h-[44px] !w-auto min-w-[200px] flex-1 text-sm sm:max-w-sm"
              />
              <select aria-label="Subject" value={subject} onChange={(e) => setParam('subject', e.target.value)} className="admin-game-input min-h-[44px] !w-auto text-sm">
                <option value="all">Every subject</option>
                {SUBJECT_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.value === '_generic' ? 'Fits all subjects' : s.label}</option>)}
              </select>
            </div>
            {found.length === 0 ? (
              <p className="theme-text-muted text-sm">
                {inBank === 0 ? 'The bank is empty. Add a picture above.' : 'No picture matches. Try another word or subject.'}
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                  {foundPage.shown.map((p) => (
                    <button key={p.id} type="button" onClick={() => setOpen(p)} className="admin-game-card is-pressable min-w-0 p-2 text-left">
                      <Picture url={urlFor(p)} alt="" className="h-28" />
                      <span className="theme-text mt-2 block text-sm font-bold leading-snug">{p.name}</span>
                      <span className="theme-text-muted block truncate text-xs">{subjectLabel(p.subject)}</span>
                    </button>
                  ))}
                </div>
                <ShowMore {...foundPage.more} />
              </>
            )}
          </section>
        </>
      )}

      {open && (
        <EditPicture
          pic={open}
          url={urlFor(open)}
          onSave={save}
          onClose={() => setOpen(null)}
          onDelete={() => { setPendingDelete(open); setOpen(null) }}
        />
      )}

      <ConfirmDialog
        open={Boolean(askAddAll)}
        title={`Add ${plural(askAddAll?.length || 0)} to the bank?`}
        message="Teachers can find them straight away. Please look at each picture and name first."
        confirmLabel="Add them"
        cancelLabel="Not yet"
        variant="primary"
        onConfirm={() => addAll(askAddAll)}
        onCancel={() => setAskAddAll(null)}
      />
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={pendingDelete?.status === 'active' ? `Delete “${pendingDelete.name}”?` : 'Delete this picture?'}
        message={pendingDelete?.status === 'active'
          ? 'Teachers will no longer find it. Tests that already use it keep it.'
          : 'It has not been added to the bank yet. It cannot be brought back.'}
        confirmLabel="Delete it"
        cancelLabel="Keep it"
        variant="danger"
        loading={deleteBusy}
        onConfirm={() => pendingDelete && performDelete(pendingDelete)}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}

/** The drawings are black on white, so the box behind them stays white in Night. */
function Picture({ url, alt, className = '' }) {
  return url
    ? <img src={url} alt={alt} loading="lazy" decoding="async" className={`w-full rounded-lg object-contain ${className}`} style={{ background: '#fff' }} />
    : <span className={`theme-bg-subtle block w-full rounded-lg ${className}`} />
}

function Labelled({ label, children }) {
  return (
    <label className="block min-w-0">
      <span className="theme-text mb-1 block text-xs font-bold">{label}</span>
      {children}
    </label>
  )
}

/** Name, search words and subject: the same three boxes wherever a picture is described. */
function DetailFields({ value, onChange }) {
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.value })
  return (
    <>
      <Labelled label="Name">
        <input type="text" value={value.name} onChange={set('name')} maxLength={120} placeholder="Human ear, labelled" className="admin-game-input min-h-[44px] text-sm" />
      </Labelled>
      <Labelled label="Search words, with commas between them">
        <input type="text" value={value.keywords} onChange={set('keywords')} placeholder="ear, hearing, senses" className="admin-game-input min-h-[44px] text-sm" />
      </Labelled>
      <Labelled label="Subject">
        <select value={value.subject} onChange={set('subject')} className="admin-game-input min-h-[44px] text-sm">
          {SUBJECT_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </Labelled>
    </>
  )
}

function WaitingCard({ pic, url, busy, onSave, onDelete, onAutoName }) {
  const [details, setDetails] = useState(() => startingDetails(pic))
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)

  // When the AI names this card (the same id comes back after a reload), take
  // its words unless the admin has already typed something.
  useEffect(() => {
    if (!touched) setDetails(startingDetails(pic))
  }, [pic, touched])

  async function add() {
    setSaving(true)
    if (!await onSave(pic, details)) setSaving(false)
  }

  return (
    <div className="admin-game-card min-w-0 space-y-2 p-3">
      <Picture url={url} alt={details.name || 'Picture to check'} className="h-44" />
      <p className="theme-text-muted truncate text-xs">{cameFrom(pic)}</p>
      <DetailFields value={details} onChange={(d) => { setTouched(true); setDetails(d) }} />
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" onClick={add} disabled={busy || saving || !detailsReady(details)} className="admin-game-btn-primary min-h-[44px] w-full text-sm">
          {saving ? 'Adding it…' : 'Add to the bank'}
        </button>
        {!detailsReady(startingDetails(pic)) && (
          <button type="button" onClick={onAutoName} disabled={busy || saving} className="admin-game-btn-ghost min-h-[44px] flex-1 text-sm disabled:opacity-50">
            Name it with AI
          </button>
        )}
        <button type="button" onClick={onDelete} disabled={busy || saving} className="admin-game-btn-ghost min-h-[44px] flex-1 text-sm disabled:opacity-50">
          Delete
        </button>
      </div>
    </div>
  )
}

function EditPicture({ pic, url, onSave, onClose, onDelete }) {
  const [details, setDetails] = useState(() => ({
    name: pic.name || '', keywords: (pic.keywords || []).join(', '), subject: pic.subject || '_generic',
  }))
  const [start] = useState(details)
  const [saving, setSaving] = useState(false)
  const [asking, setAsking] = useState(false)
  const changed = JSON.stringify(details) !== JSON.stringify(start)
  // Typed words are not thrown away by a tap outside or the phone's Back.
  const close = () => (changed ? setAsking(true) : onClose())

  async function saveIt() {
    setSaving(true)
    if (await onSave(pic, details)) onClose()
    else setSaving(false)
  }

  if (asking) {
    return (
      <ConfirmDialog
        open
        title="Close without saving?"
        message="What you changed on this picture will be lost."
        confirmLabel="Close"
        cancelLabel="Go back"
        emphasis="cancel"
        onConfirm={onClose}
        onCancel={() => setAsking(false)}
      />
    )
  }
  return (
    <ResponsiveModal
      wide
      onClose={close}
      labelledBy="bank-picture-title"
      footer={(
        <div className="flex gap-2">
          <button type="button" onClick={saveIt} disabled={saving || !changed || !detailsReady(details)} className="admin-game-btn-primary min-h-[44px] flex-1 text-sm">
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" onClick={onDelete} disabled={saving} className="admin-game-btn-ghost min-h-[44px] text-sm">Delete</button>
        </div>
      )}
    >
      <div className="space-y-3 p-4 sm:p-6">
        <h2 id="bank-picture-title" className="theme-text pr-10 text-lg font-extrabold">{pic.name}</h2>
        <Picture url={url} alt={pic.name} className="max-h-[40vh]" />
        <DetailFields value={details} onChange={setDetails} />
      </div>
    </ResponsiveModal>
  )
}

// Makes the everyday school pictures (pictureBankStarterPack) that are not in
// the bank yet, one after another. Each one costs money, so it asks first, can
// be stopped, and stops by itself after three failures in a row.
function StarterPack({ pictures, uid, toast, onDone }) {
  const [asking, setAsking] = useState(false)
  const [progress, setProgress] = useState(null) // { done, total, current }
  const [stopping, setStopping] = useState(false)
  const stop = useRef(false)
  useEffect(() => () => { stop.current = true }, [])

  const missing = useMemo(() => missingStarters(pictures), [pictures])
  const running = Boolean(progress)

  async function run() {
    setAsking(false)
    setStopping(false)
    stop.current = false
    const list = missing
    let made = 0
    let failures = 0
    for (let i = 0; i < list.length && !stop.current && failures < 3; i++) {
      const item = list[i]
      setProgress({ done: i, total: list.length, current: item.name })
      try {
        await generateBankPicture({
          prompt: item.prompt, name: item.name, keywords: item.keywords,
          subject: item.subject, provider: item.provider, uid,
        })
        made += 1
        failures = 0
      } catch (err) {
        failures += 1
        console.warn('starter picture failed', item.name, err?.message)
      }
    }
    setProgress(null)
    const next = made ? ' Look at them under “Check these first”.' : ''
    if (failures >= 3) toast.error(`Stopped, because three pictures in a row could not be made. ${plural(made)} made.${next}`)
    else if (stop.current) toast.info(`Stopped. ${plural(made)} made.${next}`)
    else if (made < list.length) toast.error(`${made} of ${list.length} pictures were made.${next}`)
    else toast.success(`${plural(made)} made.${next}`)
    await onDone()
  }

  if (!missing.length && !running) return null
  return (
    <section className="admin-game-card p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[220px] flex-1">
          <h2 className="theme-text text-base font-extrabold">
            {running ? 'Making the everyday pictures' : `${missing.length} everyday school ${missing.length === 1 ? 'picture is' : 'pictures are'} not in the bank`}
          </h2>
          <p className="theme-text-muted mt-1 text-sm">
            {running
              ? 'Keep this page open. New pictures wait for you to check them before teachers see them.'
              : `Body parts, plants, the water cycle, the provinces, shapes, farm animals and more. The AI can make them, for ${roughCost(missing.length)}.`}
          </p>
        </div>
        {running ? (
          <button type="button" onClick={() => { stop.current = true; setStopping(true) }} disabled={stopping} className="admin-game-btn-primary min-h-[44px] text-sm">
            {stopping ? 'Stopping after this one…' : 'Stop'}
          </button>
        ) : (
          <button type="button" onClick={() => setAsking(true)} className="admin-game-btn-ghost min-h-[44px] text-sm">
            Make {missing.length === 1 ? 'it' : `the ${missing.length}`}
          </button>
        )}
      </div>
      {running && <Progress {...progress} words={`Now: ${progress.current}`} />}
      <ConfirmDialog
        open={asking}
        title={`Make ${plural(missing.length)}?`}
        message={`This costs ${roughCost(missing.length)}. You can stop it at any time. You check each picture before teachers can see it.`}
        confirmLabel="Make them"
        cancelLabel="Not now"
        variant="primary"
        onConfirm={run}
        onCancel={() => setAsking(false)}
      />
      <LeaveGuard
        when={running}
        up="/admin/visuals"
        title="Leave while pictures are being made?"
        message="It stops after the one being made now. The ones already made are kept."
      />
    </section>
  )
}

function Progress({ done, total, words = '' }) {
  return (
    <div className="mt-3" role="status">
      <div className="h-2 overflow-hidden rounded-full" style={{ background: 'var(--adm-track)' }}>
        <div className="h-full transition-all" style={{ width: `${Math.round((done / Math.max(1, total)) * 100)}%`, background: 'var(--zt-accent)' }} />
      </div>
      <p className="theme-text-muted mt-1 text-xs">{done} of {total} done. {words}</p>
    </div>
  )
}

const TABS = [
  { id: 'upload', label: 'Upload a picture' },
  { id: 'many', label: 'Upload many' },
  { id: 'ai', label: 'Make one with AI' },
]
const EMPTY = { name: '', keywords: '', subject: '_generic' }

function AddPictures({ uid, toast, onDone }) {
  const [tab, setTab] = useState('')
  const [details, setDetails] = useState(EMPTY)
  const [prompt, setPrompt] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const ai = tab === 'ai'

  async function run() {
    setBusy(true)
    try {
      if (ai) {
        await generateBankPicture({ ...details, prompt, uid })
        toast.success(`“${details.name.trim()}” is made. Look at it under “Check these first”.`)
      } else {
        await uploadBankPicture(file, { ...details, uid })
        toast.success(`“${details.name.trim()}” is in the bank. Teachers can find it now.`)
      }
      setDetails({ ...EMPTY, subject: details.subject })
      setPrompt('')
      setFile(null)
      setTab('')
      await onDone()
    } catch (err) {
      toast.error(why(err, ai ? 'The picture could not be made. Please try again.' : 'The picture could not be uploaded. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  const typed = Boolean(details.name || details.keywords || prompt || file)
  return (
    <section className="admin-game-card p-4">
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-expanded={tab === t.id}
            disabled={busy}
            onClick={() => setTab(tab === t.id ? '' : t.id)}
            className={`${tab === t.id ? 'admin-game-btn-primary' : 'admin-game-btn-ghost'} min-h-[44px] text-sm`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'many' && <UploadMany uid={uid} toast={toast} onDone={onDone} onClose={() => setTab('')} />}

      {(tab === 'upload' || ai) && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ai ? (
            <div className="sm:col-span-2">
              <Labelled label="What should be in the picture?">
                <textarea
                  value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3}
                  placeholder="The human ear, showing the earlobe, eardrum, middle ear and inner ear, with labels"
                  className="admin-game-input text-sm"
                />
              </Labelled>
            </div>
          ) : (
            <div className="sm:col-span-2">
              <Labelled label="Picture (JPEG, PNG or WebP, up to 10 MB)">
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] || null)} className="theme-text min-h-[44px] w-full text-sm" />
              </Labelled>
            </div>
          )}
          <DetailFields value={details} onChange={setDetails} />
          <div className="flex items-end">
            <button type="button" onClick={run} disabled={busy || !detailsReady(details) || !(ai ? prompt.trim() : file)} className="admin-game-btn-primary min-h-[44px] w-full text-sm sm:w-auto">
              {ai ? (busy ? 'Making it. About a minute…' : 'Make the picture') : (busy ? 'Uploading…' : 'Add to the bank')}
            </button>
          </div>
          {ai && <p className="theme-text-muted text-xs sm:col-span-2">One picture costs {roughCost(1)}. You check it before teachers see it.</p>}
        </div>
      )}
      <LeaveGuard
        when={busy || typed}
        up="/admin/visuals"
        title={busy ? 'Leave while the picture is on its way?' : 'Leave without adding the picture?'}
        message={busy ? 'It may not be added.' : 'What you typed here is not kept.'}
      />
    </section>
  )
}

// Many files at once. They wait under "Check these first"; with the box ticked
// the AI suggests a name, search words and a subject for each.
function UploadMany({ uid, toast, onDone, onClose }) {
  const [files, setFiles] = useState([])
  const [subject, setSubject] = useState('_generic')
  const [autoName, setAutoName] = useState(true)
  const [phase, setPhase] = useState('') // '' | 'uploading' | 'naming'
  const [progress, setProgress] = useState(null) // { done, total }

  async function run() {
    setPhase('uploading')
    setProgress({ done: 0, total: files.length })
    try {
      const { ids, failures } = await bulkUploadStagedPictures(files, { subject, uid, onProgress: setProgress })
      let naming = ''
      if (autoName && ids.length) {
        setPhase('naming')
        setProgress(null)
        try {
          const res = await nameStagedPictures(ids)
          naming = ` The AI named ${res?.named || 0} of them.`
        } catch (err) {
          console.error('naming failed', err)
          naming = ' The AI could not name them, so please type the names.'
        }
      }
      const uploaded = ids.length ? `${plural(ids.length)} uploaded.${naming} Look at them under “Check these first”.` : ''
      if (failures.length) toast.error(`${plural(failures.length)} could not be uploaded: ${failures.slice(0, 3).map((f) => f.name).join(', ')}. ${uploaded}`)
      else toast.success(uploaded)
      onClose()
      await onDone()
    } catch (err) {
      toast.error(why(err, 'The pictures could not be uploaded. Please try again.'))
      setPhase('')
      setProgress(null)
    }
  }

  const busy = Boolean(phase)
  return (
    <div className="mt-4 space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Labelled label="Pictures (JPEG, PNG or WebP, up to 10 MB each)">
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={(e) => setFiles(Array.from(e.target.files || []))} className="theme-text min-h-[44px] w-full text-sm" />
        </Labelled>
        <Labelled label="Subject for all of them">
          <select value={subject} disabled={busy} onChange={(e) => setSubject(e.target.value)} className="admin-game-input min-h-[44px] text-sm">
            {SUBJECT_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </Labelled>
        <label className="theme-text flex min-h-[44px] items-center gap-2 text-sm">
          <input type="checkbox" checked={autoName} disabled={busy} onChange={(e) => setAutoName(e.target.checked)} className="h-5 w-5" />
          Let the AI suggest the names
        </label>
      </div>
      <button type="button" onClick={run} disabled={busy || !files.length} className="admin-game-btn-primary min-h-[44px] w-full text-sm sm:w-auto">
        {phase === 'uploading' ? 'Uploading…' : phase === 'naming' ? 'Making the names…' : files.length ? `Upload ${plural(files.length)}` : 'Upload'}
      </button>
      {progress && <Progress {...progress} />}
      <LeaveGuard
        when={busy}
        up="/admin/visuals"
        title="Leave while pictures are being uploaded?"
        message="The ones not uploaded yet will be left out."
      />
    </div>
  )
}
