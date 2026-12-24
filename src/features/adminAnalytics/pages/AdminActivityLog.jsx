import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { collection, getDocs, limit, orderBy, query, startAfter, where } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import PageHeader from '../../../shared/components/PageHeader'
import Card from '../../../shared/components/Card'
import Button from '../../../shared/components/Button'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import Icon from '../../../shared/components/Icon'
import { useToast } from '../../../shared/components/Toast'
import { Download, Search } from '../../../shared/components/icons'
import { AUDIT_FILTERS, auditParts, auditPerson } from '../../../shared/utils/auditWords'
import { seenOrThrow } from '../../../shared/utils/liveRead'
import { loadUserDirectory } from '../../../utils/adminUserDirectory'
import { csvCell } from '../../../utils/csvCell'

const PAGE = 50

function fmt(ts) {
  if (!ts) return '—'
  try {
    const d = typeof ts?.toDate === 'function' ? ts.toDate() : new Date(ts)
    if (Number.isNaN(d.getTime?.())) return '—'
    return d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
  } catch { return '—' }
}

function downloadCSV(rows, names) {
  const header = ['createdAt', 'what', 'actorEmail', 'action', 'targetType', 'targetId', 'metadata']
  const csv = [
    header.join(','),
    ...rows.map(r => {
      const { who, did } = auditParts(r, names)
      return [
        fmt(r.createdAt),
        `${who} ${did}`,
        r.actorEmail || r.actorUid || '',
        r.action || '',
        r.targetType || '',
        r.targetId || '',
        JSON.stringify(r.metadata || {}),
      ].map(csvCell).join(',')
    }),
  ].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'zedexams-activity.csv'
  a.click()
  URL.revokeObjectURL(url)
}

export default function AdminActivityLog() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const wanted = params.get('show') || ''
  const action = AUDIT_FILTERS.some(([value]) => value === wanted) ? wanted : ''
  const search = params.get('q') || ''

  const [rows, setRows] = useState([])
  const [state, setState] = useState('loading') // loading | ready | failed
  const [cursor, setCursor] = useState(null) // null = nothing older
  const [loadingMore, setLoadingMore] = useState(false)
  const [names, setNames] = useState({}) // uid -> name; the sentences read well without it
  const askedRef = useRef(new Set())
  const runRef = useRef(0)

  function put(key, value) {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (value) next.set(key, value)
      else next.delete(key)
      return next
    }, { replace: true })
  }

  const readPage = useCallback(async (after) => {
    const parts = [orderBy('createdAt', 'desc')]
    if (action) parts.unshift(where('action', '==', action))
    if (after) parts.push(startAfter(after))
    const snap = seenOrThrow(await getDocs(query(collection(db, 'adminAuditLogs'), ...parts, limit(PAGE))))
    const page = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    const fresh = [...new Set(page.flatMap(r => [r.actorUid, auditPerson(r)]))]
      .filter(uid => uid && uid !== 'system' && !askedRef.current.has(uid))
    fresh.forEach(uid => askedRef.current.add(uid))
    if (fresh.length) {
      loadUserDirectory(fresh)
        .then(dir => setNames(prev => ({
          ...prev,
          ...Object.fromEntries(Object.entries(dir).map(([uid, u]) => [uid, u?.name || u?.email]).filter(([, n]) => n)),
        })))
        .catch(() => {})
    }
    return { page, last: snap.docs.length === PAGE ? snap.docs[snap.docs.length - 1] : null }
  }, [action])

  const load = useCallback(async () => {
    const run = ++runRef.current
    setState('loading')
    try {
      const { page, last } = await readPage(null)
      if (run !== runRef.current) return
      setRows(page)
      setCursor(last)
      setState('ready')
    } catch (e) {
      console.error('activity load:', e)
      if (run === runRef.current) setState('failed')
    }
  }, [readPage])

  useEffect(() => {
    load()
    return () => { runRef.current += 1 }
  }, [load])

  async function older() {
    const run = runRef.current
    setLoadingMore(true)
    try {
      const { page, last } = await readPage(cursor)
      if (run !== runRef.current) return
      setRows(prev => [...prev, ...page])
      setCursor(last)
    } catch (e) {
      console.error('activity older:', e)
      toast.error('Could not load older activity. Check your connection and try again.')
    } finally {
      setLoadingMore(false)
    }
  }

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return rows
    return rows.filter(r => {
      const { who, did, reason } = auditParts(r, names)
      return `${who} ${did} ${reason} ${r.actorEmail || ''} ${r.targetId || ''}`.toLowerCase().includes(term)
    })
  }, [rows, search, names])

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Security"
        title="Activity log"
        description="What admins changed, to whom, and when. Nobody can edit or remove a line here."
      />

      <Card variant="flat" size="md">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative w-full md:flex-1">
            <Icon as={Search} size="sm" className="absolute left-3 top-1/2 -translate-y-1/2 theme-text-muted" />
            <input
              value={search}
              onChange={e => put('q', e.target.value)}
              aria-label="Search the activity log"
              placeholder="Search a name or what was done"
              className="theme-input min-h-[44px] w-full rounded-xl border theme-border pl-9 pr-3 py-2 text-base"
            />
          </div>
          <select
            aria-label="What was done"
            value={action}
            onChange={e => put('show', e.target.value)}
            className="theme-input min-h-[44px] w-full rounded-xl border theme-border px-3 py-2 text-base font-bold md:w-auto"
          >
            <option value="">Everything</option>
            {AUDIT_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <Button variant="secondary" onClick={() => downloadCSV(filtered, names)} disabled={state !== 'ready' || !filtered.length} leadingIcon={<Icon as={Download} size="sm" />}>
            Save as a spreadsheet
          </Button>
        </div>
      </Card>

      {state === 'failed' ? (
        <ContentLoadError
          title="Could not load the activity log"
          message="Check your connection and try again."
          onRetry={load}
        />
      ) : (
        <Card variant="flat" size="md" className="!p-0 overflow-hidden">
          {state === 'loading' ? (
            <p className="px-5 py-8 text-center text-sm theme-text-muted">Loading…</p>
          ) : filtered.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm theme-text-muted">
              {search ? `Nothing matches in the newest ${rows.length}.` : 'Nothing here yet.'}
            </p>
          ) : (
            <ul>
              {filtered.map(r => <Row key={r.id} row={r} names={names} />)}
            </ul>
          )}
        </Card>
      )}

      {state === 'ready' && cursor && (
        <Button variant="secondary" className="w-full" onClick={older} loading={loadingMore}>
          Show older
        </Button>
      )}
    </div>
  )
}

function Row({ row, names }) {
  const { who, did, person, name, link, reason } = auditParts(row, names)
  // The person's name is the link, wherever it falls in the sentence.
  const at = person && link ? did.indexOf(name) : -1
  return (
    <li className="border-b px-4 py-3 text-sm theme-border last:border-b-0 sm:px-5">
      <p className="break-words theme-text">
        <strong>{who}</strong>{' '}
        {at < 0 ? did : (
          <>
            {did.slice(0, at)}
            <Link to={link} className="font-bold underline">{name}</Link>
            {did.slice(at + name.length)}
          </>
        )}
        {link && at < 0 && <> <Link to={link} className="font-bold underline">Open it</Link></>}
      </p>
      {reason && <p className="mt-0.5 break-words theme-text-muted">Reason: {reason}</p>}
      <div className="mt-0.5 flex flex-wrap items-start gap-x-3 text-xs theme-text-muted">
        <span>{fmt(row.createdAt)}</span>
        <details className="min-w-0 max-w-full">
          <summary className="min-h-[24px] cursor-pointer">Technical details</summary>
          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-black/5 p-2">
            {JSON.stringify({ action: row.action, by: row.actorEmail || row.actorUid, target: `${row.targetType}/${row.targetId}`, before: row.before, after: row.after, metadata: row.metadata }, null, 2)}
          </pre>
        </details>
      </div>
    </li>
  )
}
