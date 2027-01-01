import { Download } from '../../../shared/components/icons'
import { nameOf } from '../lib/bookCore'

/**
 * "Read without data" on a book's page: save a unit on this phone, or take it
 * off. Shown only to a reader whose plan opens the whole book, on a device that
 * can keep files. What is saved goes when the plan ends or they sign out.
 *
 * @param {object} p
 * @param {object} p.book
 * @param {ReturnType<import('../hooks/useSavedUnits').useSavedUnits>} p.units
 */
export default function SaveUnits({ book, units }) {
  const { can, saved, busy, said, save, cancel, remove } = units
  if (!can) return null
  return (
    <details className="tbk-offline" open={saved.length > 0 || undefined}>
      <summary>
        <Download size={18} aria-hidden="true" />
        <span>Read without data</span>
        {saved.length ? <small>{saved.length} saved</small> : null}
      </summary>
      <p className="tbk-muted">
        Save a unit on this phone to read it with no internet. Saving uses data once. Saved units go when your plan ends or you sign out.
      </p>
      <ul className="tbk-offline-list">
        {book.units.map((u) => {
          const isSaved = saved.includes(u.n)
          const saving = busy?.n === u.n
          return (
            <li key={u.n}>
              <span className="tbk-offline-name">
                <b>{nameOf(u)}</b>
                {saving ? (
                  <small role="status">Saving page {Math.min(busy.done + 1, busy.total || 1)} of {busy.total || '…'}</small>
                ) : said.n === u.n && said.text ? (
                  <small role={said.bad ? 'alert' : 'status'} className={said.bad ? 'is-bad' : ''}>{said.text}</small>
                ) : isSaved ? <small>Saved on this phone</small> : null}
              </span>
              {saving ? (
                <button type="button" className="tbk-btn" onClick={cancel}>Stop</button>
              ) : isSaved ? (
                <button type="button" className="tbk-btn" aria-label={`Remove ${nameOf(u)} from this phone`} onClick={() => remove(u)}>Remove</button>
              ) : (
                <button type="button" className="tbk-btn is-go" aria-label={`Save ${nameOf(u)} on this phone`} disabled={Boolean(busy)} onClick={() => save(u)}>Save</button>
              )}
            </li>
          )
        })}
      </ul>
    </details>
  )
}
