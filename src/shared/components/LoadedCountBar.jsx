/**
 * "Showing 200 of 1,340 — Load more / Load all".
 *
 * States how much of a list is on screen and offers the rest. It renders
 * nothing once everything is loaded and the total agrees, so a short list
 * carries no extra chrome.
 */
export default function LoadedCountBar({ loaded, total, done, loadingMore, onLoadMore, onLoadAll, noun = 'items', pageSize = 200 }) {
  if (done && (total === null || total <= loaded)) return null
  const fmt = (n) => Number(n).toLocaleString()
  return (
    <div
      role="status"
      className="rounded-2xl border px-4 py-3 text-xs font-bold flex flex-wrap items-center gap-3"
      style={{ background: 'var(--adm-soft-bg, #FFF7E6)', borderColor: 'var(--zt-line, #F2D9A0)', color: 'var(--zt-text, #5B4A1E)' }}
    >
      <span>
        {total !== null
          ? `Loaded ${fmt(loaded)} of ${fmt(total)} ${noun}.`
          : `Loaded ${fmt(loaded)} ${noun}. There are more.`}
        {' '}Search, filters and the spreadsheet only cover what is loaded.
      </span>
      {!done && (
        <span className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="min-h-[44px] rounded-lg border px-3 font-black disabled:opacity-50"
            style={{ borderColor: 'currentColor' }}
          >
            {loadingMore ? 'Loading…' : `Load ${fmt(pageSize)} more`}
          </button>
          <button
            type="button"
            onClick={onLoadAll}
            disabled={loadingMore}
            className="min-h-[44px] rounded-lg border px-3 font-black disabled:opacity-50"
            style={{ borderColor: 'currentColor' }}
          >
            Load all
          </button>
        </span>
      )}
    </div>
  )
}
