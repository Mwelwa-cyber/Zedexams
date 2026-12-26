import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { requireTeacherDownload } from '../../../engines/payment-engine/teacherDownloads'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { printSavesPdf } from '../../../utils/printDocument'
import { BackIcon, CloseIcon, DownloadIcon, PrintIcon } from '../components/Icons'
import useDesk from '../hooks/useDesk'
import { downloadSheet, printSheet, sheetUrl } from '../lib/worksheets/sheetFile'
import { allHere, fetchPictures } from '../lib/worksheets/sheetPictures'
import { SHEET_GROUPS, SHEETS, topicFor } from '../lib/worksheets/sheets'
import '../zedphonics.css'

const NOT_SAVED = 'That did not work. Please check your connection and try again.'

const Ways = ({ sheet, busy, onDownload, onPrint }) => (
  <div className="zph-desk-ways">
    <button type="button" className="zph-desk-go is-main" aria-label={`Download ${sheet.name}`} disabled={busy} onClick={() => onDownload(sheet)}><DownloadIcon />{busy ? 'Making the file' : 'Download'}</button>
    {/* The Android app cannot print; Download saves the same sheet. */}
    {!printSavesPdf() && <button type="button" className="zph-desk-go" aria-label={`Print ${sheet.name}`} onClick={() => onPrint(sheet)}><PrintIcon />Print</button>}
  </div>
)

const EMPTY = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="794" height="1123"/%3E'

/** Blank for the moment it takes to fetch a sheet's outlines. */
const Paper = ({ sheet }) => {
  const [ready, setReady] = useState(() => (allHere(sheet) ? sheet.id : ''))
  useEffect(() => {
    let on = true
    fetchPictures(sheet).finally(() => { if (on) setReady(sheet.id) })
    return () => { on = false }
  }, [sheet])
  const here = ready === sheet.id || allHere(sheet)
  const url = useMemo(() => (here ? sheetUrl(sheet) : EMPTY), [sheet, here])
  return <img className="zph-desk-paper" src={url} aria-busy={!here} alt={`The worksheet ${sheet.name}`} width="794" height="1123" />
}

/** One sheet, as large as the window allows. */
function Large({ sheet, onClose, children }) {
  const close = useRef(null)
  useBackHandler(true, onClose)
  useEffect(() => {
    const before = document.activeElement
    close.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); before?.focus?.() }
  }, [onClose])
  return (
    <div className="zph-desk-large" role="dialog" aria-modal="true" aria-label={sheet.name}>
      <div className="zph-desk-bar">
        <button ref={close} type="button" className="zph-desk-go" onClick={onClose}><CloseIcon size={18} />Close</button>
        {children}
      </div>
      <Paper sheet={sheet} />
    </div>
  )
}

/**
 * The worksheets, for a teacher: pick a sound, look at its sheets, then save or
 * print one. Anyone here may look. Saving and printing are for a teacher on the
 * trial, Pro or Max, the same rule as every other teacher download; the pop-up
 * that asks for payment comes from requireTeacherDownload.
 *
 * Unlike the child's screens this page stays upright and scrolls.
 */
export default function ZedphonicsWorksheetsPage() {
  const { userProfile, isAdmin } = useAuth()
  const { teacherPath } = useDesk()
  const [params, setParams] = useSearchParams()
  const topic = topicFor(params.get('topic'))
  const [large, setLarge] = useState(null)
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')
  const sheets = useRef(null)
  const close = useCallback(() => setLarge(null), [])
  const may = (format) => requireTeacherDownload({ userProfile, isAdmin, tool: 'zedphonics_worksheet', format })

  const download = async (sheet) => {
    if (busy || !may('pdf')) return
    setBusy(sheet.id)
    setNote('')
    try { await downloadSheet(sheet) } catch { setNote(NOT_SAVED) } finally { setBusy('') }
  }
  const print = (sheet) => {
    if (!may('print')) return
    setNote('')
    try { printSheet(sheet) } catch (err) { setNote(err?.message || NOT_SAVED) }
  }
  const ways = (sheet) => <Ways sheet={sheet} busy={busy === sheet.id} onDownload={download} onPrint={print} />
  const pick = (id) => {
    setNote('')
    setParams({ topic: id }, { replace: true })
    // On a phone the buttons fill the screen, so the sheets picked come into view.
    if (sheets.current?.getBoundingClientRect().top > window.innerHeight * 0.7) sheets.current.scrollIntoView?.({ block: 'start' })
  }

  return (
    <main className="zph-desk">
      <div className="zph-desk-page">
        <Link className="zph-desk-go zph-desk-back" to={teacherPath()}><BackIcon size={18} />For teachers</Link>
        <header>
          <h1>Worksheets</h1>
          <p>{SHEETS.length} sheets, all A4 and black and white. Pick a sound or a kind of sheet.</p>
        </header>
        <section className="zph-desk-card" aria-label="Pick a sound">
          {SHEET_GROUPS.map((group) => (
            <div key={group.title}>
              <h2>{group.title}</h2>
              <div className="zph-desk-topics">
                {group.topics.map(({ id, shown, say, reading }) => (
                  <button key={id} type="button" className={reading ? 'is-reading' : ''} aria-pressed={id === topic.id} aria-label={`Worksheets: ${say || shown}`} onClick={() => pick(id)}>{shown}</button>
                ))}
              </div>
            </div>
          ))}
        </section>
        <div ref={sheets} className="zph-desk-sheets" aria-live="polite">
          {topic.sheets.map((sheet) => (
            <article key={sheet.id} className="zph-desk-card">
              <button type="button" className="zph-desk-look" aria-label={`Look at ${sheet.name}`} onClick={() => setLarge(sheet)}><Paper sheet={sheet} /></button>
              <div>
                <h2>{sheet.name}</h2>
                <p>{sheet.about}</p>
                {ways(sheet)}
              </div>
            </article>
          ))}
        </div>
        <p className="zph-desk-later">More sheets for the later stages come next.</p>
      </div>
      {large && <Large sheet={large} onClose={close}>{ways(large)}</Large>}
      <p className="zph-desk-note" role="status">{note}</p>
    </main>
  )
}
