import { useNavigate } from 'react-router-dom'
import { Printer } from '../../../shared/components/icons'
import { isWorksheets, printPath, termsOf, unitsPath, unitsText } from '../lib/bookCore'
import BookPicture from './BookPicture'
import ProTag from './ProTag'

/**
 * Workbooks side by side, by term: under the book they go with, or as books of
 * their own (`ownBooks`: early childhood, where the workbook IS the book).
 */
export default function WorkbookShelf({ workbooks, title, note = '', ownBooks = false }) {
  const navigate = useNavigate()
  if (!workbooks.length) return null
  return (
    <section className={`tbk-workbooks${ownBooks ? ' is-own' : ''}`} aria-label={title}>
      <h2 className="tbk-title">{title}</h2>
      {note ? <p className="tbk-muted">{note}</p> : null}
      {termsOf(workbooks).map(({ term, workbooks: these }) => (
        <div key={term}>
          <p className="tbk-term"><i>Term {term}</i><span className="tbk-muted">Print the workbooks on A3 or A4 paper</span></p>
          <div className="tbk-wb-cards">
            {these.map((w) => {
              const name = w.forWhom ? `${w.title}, ${w.forWhom}` : w.title
              return (
                <div key={w.id} className="tbk-wb-card">
                  <BookPicture bookId={w.id} name="cover" className="is-cover is-workbook" />
                  <div>
                    <b>{w.short}</b>
                    <span className="tbk-muted">{w.forWhom || unitsText(w.units)}</span>
                    {isWorksheets(w) ? <span className="tbk-muted">{w.worksheets} sheets to choose from, on A4</span> : null}
                  </div>
                  {isWorksheets(w) ? (
                    <div className="tbk-wb-acts is-one">
                      <button type="button" className="tbk-btn is-go" aria-label={`Choose from ${name}`} onClick={() => navigate(unitsPath(w.id))}>Choose sheets</button>
                    </div>
                  ) : <div className="tbk-wb-acts">
                    <button type="button" className="tbk-btn is-go" aria-label={`Open ${name}`} onClick={() => navigate(unitsPath(w.id))}>Open</button>
                    <button type="button" className="tbk-btn is-print" aria-label={`Print ${name}${w.canPrint ? '' : `, comes with ${w.printWith}`}`} onClick={() => navigate(printPath(w.id))}><Printer size={18} aria-hidden="true" />Print{w.canPrint ? null : <ProTag plan={w.printWith} />}</button>
                  </div>}
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </section>
  )
}
