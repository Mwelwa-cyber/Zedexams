import { useState } from 'react'

/**
 * A long list, a page at a time: `const { shown, more } = useShowMore(rows, 50, key)`
 * then map `shown` and render `<ShowMore {...more} />` under it. Pass the search
 * or filter as `resetKey` so a new search starts from the top again.
 */
export function useShowMore(rows, step = 50, resetKey = '') {
  const [state, setState] = useState({ key: resetKey, count: step })
  const count = state.key === resetKey ? state.count : step
  const list = rows || []
  return {
    shown: list.slice(0, count),
    more: {
      left: Math.max(0, list.length - count),
      step,
      onMore: () => setState({ key: resetKey, count: count + step }),
    },
  }
}

export default function ShowMore({ left, step, onMore }) {
  if (!left) return null
  return (
    <button type="button" onClick={onMore} className="admin-game-btn-ghost mt-3 min-h-[44px] w-full px-4 text-sm font-bold">
      Show {Math.min(step, left)} more ({left} left)
    </button>
  )
}
