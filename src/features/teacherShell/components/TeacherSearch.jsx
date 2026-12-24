import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import { FileText, LayoutGrid, Search, UsersRound, X } from 'lucide-react'
import useFocusTrap from '../../../hooks/useFocusTrap'
import { confirmShellNavigation } from '../../../shared/utils/shellNavGuardCore'
import { moveHighlight, searchAll, searchTokens } from '../../../shared/utils/teacherSearchCore'
import useTeacherSearch from '../hooks/useTeacherSearch'
import '../styles/teacherSearch.css'

const GROUP_ICON = { tools: LayoutGrid, documents: FileText, classes: UsersRound }

/** Shown before anything is typed: the first pages of the menu. */
const START_COUNT = 8

/**
 * The one search of the teacher area: pages, settings, tools, the teacher's
 * own documents and classes. TeacherLayout mounts it while it is open; it is
 * opened from every header (openTeacherSearch) and with Ctrl/⌘+K.
 */
export default function TeacherSearch({ onClose }) {
  const navigate = useNavigate()
  const { tools, documents, classes, retry } = useTeacherSearch()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const panelRef = useRef(null)
  const inputRef = useRef(null)
  useFocusTrap(panelRef, { onEscape: onClose, initialFocusRef: inputRef })

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  const typed = searchTokens(query).length > 0
  const groups = useMemo(() => (typed
    ? searchAll({ tools, documents: documents.items, classes: classes.items }, query)
    : [{ id: 'tools', label: 'Go to', items: tools.slice(0, START_COUNT) }]
  ), [typed, query, tools, documents.items, classes.items])
  const flat = groups.flatMap((g) => g.items.map((item) => ({ ...item, key: `${g.id}:${item.id}` })))
  const current = flat[Math.min(active, flat.length - 1)] || null

  useEffect(() => { setActive(0) }, [query])
  useEffect(() => {
    if (!current) return
    document.getElementById(`tsearch-${current.key}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [current?.key]) // eslint-disable-line react-hooks/exhaustive-deps

  const libraryTo = `/teacher/library?q=${encodeURIComponent(query.trim())}`
  const go = (to) => {
    if (!confirmShellNavigation()) return
    onClose()
    navigate(to)
  }
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => moveHighlight(i, e.key === 'ArrowDown' ? 1 : -1, flat.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (current) go(current.to)
      else if (typed) go(libraryTo)
    }
  }

  const loading = documents.status === 'loading' || classes.status === 'loading'
  const missing = [
    documents.status === 'error' ? 'documents' : null,
    classes.status === 'error' ? 'classes' : null,
  ].filter(Boolean)

  let index = -1
  return createPortal(
    <div
      className="tsearch studio-theme fixed inset-0"
      role="dialog"
      aria-modal="true"
      aria-label="Search"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="tsearch-panel" ref={panelRef}>
        <div className="tsearch-head">
          <Search size={20} strokeWidth={2} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className="tsearch-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search tools, documents, classes"
            aria-label="Search tools, documents and classes"
            role="combobox"
            aria-expanded="true"
            aria-controls="tsearch-results"
            aria-activedescendant={current ? `tsearch-${current.key}` : undefined}
            autoComplete="off"
            enterKeyHint="go"
          />
          <button type="button" className="tsearch-close" aria-label="Close search" onClick={onClose}>
            <X size={22} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className="tsearch-body">
          <div id="tsearch-results" role="listbox" aria-label="Results">
            {groups.map((group) => {
              const GroupIcon = GROUP_ICON[group.id]
              return (
                <Fragment key={group.id}>
                  <p className="tsearch-group" id={`tsearch-g-${group.id}`} role="presentation">{group.label}</p>
                  {group.items.map((item) => {
                    index += 1
                    const at = index
                    const key = `${group.id}:${item.id}`
                    return (
                      <Link
                        key={key}
                        id={`tsearch-${key}`}
                        to={item.to}
                        role="option"
                        aria-selected={current?.key === key}
                        className={`tsearch-row ${current?.key === key ? 'is-active' : ''}`}
                        onClick={onClose}
                        onMouseMove={() => setActive(at)}
                      >
                        <GroupIcon size={18} strokeWidth={1.8} aria-hidden="true" />
                        <span className="tsearch-text">
                          <span className="tsearch-label">{item.label}</span>
                          {item.detail ? <span className="tsearch-detail">{item.detail}</span> : null}
                        </span>
                      </Link>
                    )
                  })}
                </Fragment>
              )
            })}
          </div>

          {typed ? (
            <div role="status">
              {loading ? (
                <p className="tsearch-note">Looking in your documents and classes…</p>
              ) : missing.length ? (
                <p className="tsearch-note">
                  Your {missing.join(' and ')} did not load, so they are not in this list.{' '}
                  <button type="button" className="tsearch-retry" onClick={retry}>Try again</button>
                </p>
              ) : flat.length === 0 ? (
                <p className="tsearch-note">Nothing found for “{query.trim()}”. Try another word.</p>
              ) : null}
            </div>
          ) : null}
        </div>

        {typed ? (
          <Link to={libraryTo} className="tsearch-foot" onClick={onClose}>
            Look for “{query.trim()}” in all of My Library
          </Link>
        ) : null}
      </div>
    </div>,
    document.body,
  )
}
