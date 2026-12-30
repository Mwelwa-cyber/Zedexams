import { useRef, useState } from 'react'
import { Search } from 'lucide-react'
import useFocusTrap from '../../../hooks/useFocusTrap'
import { GROUPS, search } from '../lib/partAt'

const FIRST_SENTENCE = /^.*?[.?!](?=\s|$)/

/** Every part of the teacher side, to pick one that Puff then opens and explains. */
export default function PuffPicker({ onPick, onClose }) {
  const panel = useRef(null)
  const [typed, setTyped] = useState('')
  const close = useRef(null)
  useFocusTrap(panel, { onEscape: onClose, initialFocusRef: close })
  const found = search(typed)
  return (
    <div className="puff-sheet" role="dialog" aria-modal="true" aria-labelledby="puff-pick" ref={panel} data-puff="">
      <div className="puff-sheet__in">
        <div className="puff-sheet__top">
          <h2 id="puff-pick">Which part?</h2>
          <button type="button" className="puff-sheet__close" ref={close} onClick={onClose}>Close</button>
        </div>
        <p>Press one. Puff opens it and explains it there.</p>
        <label className="puff-find">
          <Search size={20} strokeWidth={2} aria-hidden="true" />
          <input type="text" autoComplete="off" placeholder="Search, such as marks or term" aria-label="Search the parts" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </label>
        {GROUPS.map((group) => {
          const parts = found.filter((p) => p.group === group)
          return parts.length > 0 && (
            <section key={group}>
              <h3>{group}</h3>
              <div className="puff-parts">
                {parts.map((p) => (
                  <button key={p.id} type="button" onClick={() => onPick(p.id)}>
                    <b>{p.name}</b>
                    <span>{p.what.match(FIRST_SENTENCE)?.[0] ?? p.what}</span>
                  </button>
                ))}
              </div>
            </section>
          )
        })}
        {found.length === 0 && <p>Nothing by that name. Try another word.</p>}
      </div>
    </div>
  )
}
