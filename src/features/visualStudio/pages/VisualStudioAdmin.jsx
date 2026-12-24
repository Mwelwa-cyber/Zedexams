/* Admin — Visual Studio (/admin/visuals): check the pictures people saved in the
   drawing studio (share, turn down, delete) and see roughly what making
   pictures costs. Pictures for the Picture Bank are checked on its own page
   (PictureBankAdmin); this one is for the `visualAssets` people own. */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import PageHeader from '../../../shared/components/PageHeader'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ResponsiveModal from '../../../shared/components/ResponsiveModal'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { useToast } from '../../../shared/components/Toast'
import {
  listAllVisualAssets, moderateVisualAsset, deleteVisualAsset, fetchMakerNames,
} from '../services/visualAssetService'
import { fetchImageCostReport } from '../lib/visualCostReport'
import { subjectLabel } from '../lib/subjectWords'

const STATUS_PATCH = {
  approve: { status: 'approved', visibility: 'public' },
  reject: { status: 'rejected', visibility: 'private' },
  hide: { status: 'draft', visibility: 'private' },
}
const DONE = {
  approve: (t) => `“${t}” is shared. Everyone with an account can see it.`,
  reject: (t) => `“${t}” is turned down. Only the person who made it can see it.`,
  hide: (t) => `“${t}” is no longer shared.`,
}

const FILTERS = [
  { id: 'waiting', label: 'Waiting', none: 'Nothing is waiting to be checked.' },
  { id: 'approved', label: 'Approved', none: 'No pictures are shared yet.' },
  { id: 'rejected', label: 'Rejected', none: 'No pictures were turned down.' },
]

/** Which of the three lists a saved picture belongs in. */
function groupOf(asset) {
  if (asset.status === 'rejected') return 'rejected'
  return asset.visibility === 'public' && ['approved', 'published'].includes(asset.status) ? 'approved' : 'waiting'
}

const money = (n) => `$${n.toFixed(2)}`
const pictures = (n) => `${n} ${n === 1 ? 'picture' : 'pictures'}`

function Spend({ label, row }) {
  return (
    <div className="admin-game-card min-w-[150px] flex-1 p-4 sm:flex-none">
      <p className="theme-text-muted text-xs font-bold">{label}</p>
      <p className="theme-text text-2xl font-extrabold">{money(row.cost)}</p>
      <p className="theme-text-muted text-xs">{pictures(row.count)}</p>
    </div>
  )
}

function SpendList({ title, rows }) {
  return (
    <div className="min-w-0">
      <h3 className="theme-text mb-1 text-sm font-bold">{title}</h3>
      {rows.map((r) => (
        <div key={r.key} className="theme-text flex justify-between gap-3 border-b py-1.5 text-sm" style={{ borderColor: 'var(--zt-line)' }}>
          <span className="min-w-0 truncate">{r.name}</span>
          <span className="shrink-0">{pictures(r.count)} · {money(r.cost)}</span>
        </div>
      ))}
    </div>
  )
}

export default function VisualStudioAdmin() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const filter = FILTERS.find((f) => f.id === params.get('show')) || FILTERS[0]
  const [costs, setCosts] = useState(null)
  const [costsFailed, setCostsFailed] = useState(false)
  const [assets, setAssets] = useState(null)
  const [assetsFailed, setAssetsFailed] = useState(false)
  const [names, setNames] = useState({})
  const [busyId, setBusyId] = useState('')
  const [open, setOpen] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const alive = useRef(true)

  const addNames = useCallback(async (uids) => {
    const found = await fetchMakerNames(uids)
    if (alive.current) setNames((prev) => ({ ...prev, ...found }))
  }, [])

  const loadCosts = useCallback(async () => {
    setCostsFailed(false)
    try {
      const report = await fetchImageCostReport()
      if (!alive.current) return
      setCosts(report)
      addNames(report.byMaker.slice(0, 8).map((m) => m.uid))
    } catch (err) {
      console.error('picture costs could not be read', err)
      if (alive.current) setCostsFailed(true)
    }
  }, [addNames])

  const loadAssets = useCallback(async () => {
    setAssetsFailed(false)
    try {
      const rows = await listAllVisualAssets({ max: 500 })
      if (!alive.current) return
      setAssets(rows)
      addNames(rows.map((a) => a.createdBy))
    } catch (err) {
      console.error('saved visuals could not be read', err)
      if (alive.current) setAssetsFailed(true)
    }
  }, [addNames])

  useEffect(() => {
    alive.current = true
    loadCosts()
    loadAssets()
    return () => { alive.current = false }
  }, [loadCosts, loadAssets])

  async function moderate(asset, action) {
    setBusyId(asset.id)
    try {
      await moderateVisualAsset(asset.id, action)
      setAssets((prev) => prev.map((x) => (x.id === asset.id ? { ...x, ...STATUS_PATCH[action] } : x)))
      setOpen(null)
      toast.success(DONE[action](asset.title))
    } catch (err) {
      console.error('visual could not be changed', err)
      toast.error('That did not work. Nothing was changed. Please try again.')
    } finally {
      setBusyId('')
    }
  }

  async function remove(asset) {
    setBusyId(asset.id)
    const ok = await deleteVisualAsset(asset)
    setBusyId('')
    if (!ok) {
      toast.error(`Could not delete “${asset.title}”. Please try again.`)
      return
    }
    setAssets((prev) => prev.filter((x) => x.id !== asset.id))
    setDeleting(null)
    toast.success(`“${asset.title}” is deleted.`)
  }

  const maker = (uid) => names[uid] || 'Someone'
  const rows = (assets || []).filter((a) => groupOf(a) === filter.id)
  const { shown, more } = useShowMore(rows, 40, filter.id)

  const actions = (a) => {
    const group = groupOf(a)
    const busy = busyId === a.id
    return (
      <>
        {group !== 'approved' && (
          <button type="button" disabled={busy} onClick={() => moderate(a, 'approve')} className="admin-game-btn-primary min-h-[44px] w-full text-sm">
            Approve and share
          </button>
        )}
        {group === 'approved' && (
          <button type="button" disabled={busy} onClick={() => moderate(a, 'hide')} className="admin-game-btn-ghost min-h-[44px] flex-1 text-sm">
            Take back
          </button>
        )}
        {group === 'waiting' && (
          <button type="button" disabled={busy} onClick={() => moderate(a, 'reject')} className="admin-game-btn-ghost min-h-[44px] flex-1 text-sm">
            Reject
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => { setOpen(null); setDeleting(a) }} className="admin-game-btn-ghost min-h-[44px] flex-1 text-sm">
          Delete
        </button>
      </>
    )
  }

  const about = (a) => [
    a.subject && subjectLabel(a.subject),
    a.grade && (/^\d+$/.test(String(a.grade)) ? `Grade ${a.grade}` : String(a.grade)),
    maker(a.createdBy),
  ].filter(Boolean).join(' · ')

  return (
    <div className="min-h-full">
      <SeoHelmet title="Visual Studio" noIndex />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-5 sm:py-8">
        <PageHeader
          eyebrow="Pictures"
          title="Visual Studio"
          description="Check the pictures people saved, and see what making pictures costs."
          actions={(
            <Link to="/teacher/visual-studio" className="admin-game-btn-primary min-h-[44px] text-sm">
              Draw a picture
            </Link>
          )}
        />

        <section className="mt-6">
          <h2 className="theme-text mb-1 text-lg font-extrabold">
            Saved pictures{assets ? ` (${assets.length})` : ''}
          </h2>
          <p className="theme-text-muted mb-3 text-sm">
            A picture is private until you approve it. After that, everyone with an account can see it.
          </p>
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Which pictures to show">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={f.id === filter.id}
                onClick={() => setParams(f.id === 'waiting' ? {} : { show: f.id }, { replace: true })}
                className={`${f.id === filter.id ? 'admin-game-btn-primary' : 'admin-game-btn-ghost'} min-h-[44px] !px-3.5 text-sm`}
              >
                {f.label}{assets ? ` (${assets.filter((a) => groupOf(a) === f.id).length})` : ''}
              </button>
            ))}
          </div>

          {assetsFailed && !assets ? (
            <ContentLoadError title="Couldn’t load the pictures" onRetry={loadAssets} />
          ) : !assets ? (
            <p className="theme-text-muted text-sm" role="status">Loading the pictures…</p>
          ) : rows.length === 0 ? (
            <p className="theme-text-muted text-sm">{filter.none}</p>
          ) : (
            <>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
                {shown.map((a) => (
                  <div key={a.id} className="admin-game-card flex flex-col overflow-hidden">
                    {/* The drawings are black on white, so this box stays light in Night. */}
                    <button
                      type="button"
                      onClick={() => setOpen(a)}
                      aria-label={`Open ${a.title}`}
                      className="flex h-40 w-full items-center justify-center p-2"
                      style={{ background: '#fff' }}
                    >
                      {a.imageUrl
                        ? <img src={a.thumbnailUrl || a.imageUrl} alt={a.title} crossOrigin="anonymous" loading="lazy" className="max-h-full max-w-full object-contain" />
                        : <span className="text-xs" style={{ color: '#475569' }}>No picture</span>}
                    </button>
                    <div className="flex-1 p-3">
                      <b className="theme-text block text-sm leading-snug">{a.title}</b>
                      <span className="theme-text-muted text-xs">{about(a)}</span>
                      {a.safetyStatus === 'flagged' && (
                        <span className="mt-1.5 block w-fit rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: 'var(--adm-tone-yellow-bg)', color: 'var(--adm-tone-yellow-fg)' }}>
                          Look closely at this one
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2 p-3 pt-0">{actions(a)}</div>
                  </div>
                ))}
              </div>
              <ShowMore {...more} />
            </>
          )}
        </section>

        <section className="mt-10">
          <h2 className="theme-text mb-1 text-lg font-extrabold">What making pictures costs</h2>
          <p className="theme-text-muted mb-3 text-sm">A close guess in US dollars, from the number of pictures made. It is not a bill.</p>
          {costsFailed && !costs ? (
            <ContentLoadError title="Couldn’t load the costs" onRetry={loadCosts} />
          ) : !costs ? (
            <p className="theme-text-muted text-sm" role="status">Loading the costs…</p>
          ) : costs.all.count === 0 ? (
            <p className="theme-text-muted text-sm">No pictures have been made yet.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-3">
                <Spend label="This month" row={costs.month} />
                <Spend
                  label={costs.complete || !costs.since ? 'All time'
                    : `Since ${new Date(costs.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lusaka' })}`}
                  row={costs.all}
                />
              </div>
              <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
                <SpendList title="Who made the most" rows={costs.byMaker.slice(0, 8).map((m) => ({ ...m, key: m.uid, name: maker(m.uid) }))} />
                <SpendList title="What made them" rows={costs.byService.map((s) => ({ ...s, key: s.service, name: s.service }))} />
              </div>
            </>
          )}
        </section>
      </main>

      {open && (
        <ResponsiveModal wide onClose={() => setOpen(null)} labelledBy="visual-open-title" footer={<div className="flex flex-wrap gap-2">{actions(open)}</div>}>
          <div className="p-4">
            <h2 id="visual-open-title" className="theme-text pr-10 text-lg font-extrabold">{open.title}</h2>
            <p className="theme-text-muted mb-3 text-sm">{about(open)}</p>
            {open.imageUrl && (
              <img src={open.imageUrl} alt={open.title} crossOrigin="anonymous" className="w-full rounded-lg object-contain p-2" style={{ background: '#fff' }} />
            )}
          </div>
        </ResponsiveModal>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete “${deleting?.title}”?`}
        message={deleting ? `${maker(deleting.createdBy)} made this picture and will lose it too. It cannot be brought back.` : ''}
        confirmLabel="Delete it"
        cancelLabel="Keep it"
        loading={Boolean(deleting) && busyId === deleting.id}
        onConfirm={() => remove(deleting)}
        onCancel={() => setDeleting(null)}
      />
    </div>
  )
}
