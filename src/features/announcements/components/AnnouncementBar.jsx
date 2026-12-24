// Fixed colours in every theme: a word colour that changes at night goes pale
// on these pale bars.
const LOOK = {
  info:    { background: '#dbeafe', color: '#1e3a8a' },
  warn:    { background: '#fde68a', color: '#78350f' },
  success: { background: '#d1fae5', color: '#065f46' },
}

/** One announcement as people see it. The admin page's preview is this same bar. */
export default function AnnouncementBar({ item, onDismiss }) {
  return (
    <div className="flex w-full items-center justify-between gap-3 px-4 py-2 text-sm font-bold" style={LOOK[item.severity] || LOOK.info}>
      <div className="min-w-0 flex-1 break-words">
        <span className="font-black">{item.title}</span>
        {item.body && <span className="ml-2 whitespace-pre-line opacity-90">{item.body}</span>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="-my-2 -mr-2 min-h-[44px] shrink-0 px-2 text-sm underline"
          aria-label="Dismiss announcement"
        >
          Dismiss
        </button>
      )}
    </div>
  )
}
