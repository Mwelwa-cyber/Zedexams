/** What useLibraryDocSave is doing, in words, for the line beside a document. */
const WORDS = {
  clean: 'Saved in My Library.',
  dirty: 'Not saved yet. It saves by itself when you stop typing.',
  saving: 'Saving…',
  waiting: 'Saved on this device. It goes to My Library when you are connected.',
  failed: 'Not saved yet. Check your connection, then press Save.',
}

export default function LibrarySaveStatus({ state }) {
  const words = WORDS[state]
  if (!words) return null
  return (
    <span
      role="status"
      className="text-xs font-bold"
      style={{ color: state === 'failed' ? 'var(--danger-fg)' : 'var(--zt-text-muted)' }}
    >
      {words}
    </span>
  )
}
