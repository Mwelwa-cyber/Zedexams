import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Search, SearchX } from 'lucide-react'
import { PHONE_TOOL_CATEGORIES } from '../../../shared/constants/teacherPhoneTools'
import { searchStudios } from '../../../shared/utils/teacherLauncherCore'
import usePhoneTools from '../hooks/usePhoneTools'
import StudioGroupPanels, { groupStudiosByCategory } from './StudioGroupPanels'

/**
 * "All Teacher Tools" — the full-screen mobile screen opened from "Search
 * tools" above the phone dashboard's tool panels, listing the same cards
 * (`usePhoneTools`): every route, permission and saved count is the existing
 * one; nothing is re-declared here.
 *
 * TWO COLUMNS OF CARDS, grouped by category, with search and filter chips.
 * It was a four-column icon launcher — bare artwork with the name and a
 * saved pill stacked underneath — which is the pre-glass layout wearing the
 * new colours. A tool here is the same `StudioCard` the desktop Teacher
 * Workspace renders (icon, badge, name, description), only compact, laid out
 * by the same `StudioGroupPanels` the phone dashboard uses; the surfaces
 * cannot drift because there is one component.
 *
 * Closes via the back button, Escape, or by navigating to any tool (route
 * change unmounts the dashboard).
 */
export default function MobileToolsScreen({ onClose, savedCounts = null, warnings = [], loading = false }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const searchRef = useRef(null)

  // Scroll-lock the dashboard behind the screen; Escape closes.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    // "Search tools" is the only way in, so the box is ready to type in.
    searchRef.current?.focus()
    return () => {
      document.body.style.overflow = prev
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const phoneTools = usePhoneTools()
  // Log out asks first, in a dialog that opens under this screen.
  const tools = useMemo(() => phoneTools.map((tool) => (tool.onSelect
    ? { ...tool, onSelect: () => { onClose(); tool.onSelect() } }
    : tool)), [phoneTools, onClose])

  const searching = query.trim().length > 0
  const groups = useMemo(() => {
    if (searching) {
      return [{ id: 'results', label: 'Search results', studios: searchStudios(tools, query) }]
    }
    const cats = category === 'all'
      ? PHONE_TOOL_CATEGORIES
      : PHONE_TOOL_CATEGORIES.filter((c) => c.id === category)
    return groupStudiosByCategory(tools, cats)
  }, [searching, query, category, tools])

  const empty = groups.every((g) => g.studios.length === 0)

  return (
    <div className="tdv2m-tools" role="dialog" aria-modal="true" aria-label="All Teacher Tools">
      <header className="tdv2m-tools-head">
        <button
          type="button"
          className="tdv2m-iconbtn"
          aria-label="Back to dashboard"
          onClick={onClose}
        >
          <ArrowLeft size={22} strokeWidth={2} aria-hidden="true" />
        </button>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1 className="tdv2m-tools-title">All Teacher Tools</h1>
          <p className="tdv2m-tools-sub">Every tool in one place</p>
        </div>
      </header>

      <div className="tdv2m-tools-controls">
        <div className="tdv2-search tdv2m-tools-search">
          <Search size={18} strokeWidth={2} aria-hidden="true" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search lesson plans, schemes, tests…"
            aria-label="Search teacher tools"
          />
        </div>
        <div className="tdv2m-tools-chips" role="tablist" aria-label="Filter by category">
          <button
            type="button"
            role="tab"
            aria-selected={category === 'all' && !searching}
            className={`tdv2m-tools-chip ${category === 'all' && !searching ? 'is-active' : ''}`}
            onClick={() => { setCategory('all'); setQuery('') }}
          >
            All
          </button>
          {PHONE_TOOL_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={category === c.id && !searching}
              className={`tdv2m-tools-chip ${category === c.id && !searching ? 'is-active' : ''}`}
              onClick={() => { setCategory(c.id); setQuery('') }}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="tdv2m-tools-body">
        {empty ? (
          <div className="tdv2-empty tdv2m-tools-empty">
            <SearchX size={22} strokeWidth={1.75} aria-hidden="true" />
            <p>
              {searching
                ? <>No tools match “{query.trim()}”. Try another word.</>
                : 'Nothing to show here yet.'}
            </p>
          </div>
        ) : (
          <StudioGroupPanels groups={groups} savedCounts={savedCounts} warnings={warnings} loading={loading} />
        )}
      </div>
    </div>
  )
}
