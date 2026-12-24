import FullSyllabusLink from './FullSyllabusLink'

/** Shown when a search on a primary page leaves nothing on it. */
export default function NothingFound({ query, tabLabel = '', onSearchAll, era }) {
  return (
    <section className="rounded-2xl border theme-border theme-card p-5 shadow-elev-md" role="status">
      <h2 className="text-base font-black theme-text break-words">
        Nothing found for &ldquo;{query}&rdquo;{tabLabel ? ` in ${tabLabel}` : ''}
      </h2>
      <p className="mt-1 text-sm theme-text-muted">
        This page is a summary. The full syllabus has every topic.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {tabLabel && (
          <button
            type="button"
            onClick={onSearchAll}
            className="min-h-[44px] rounded-full border theme-border theme-card px-4 py-2 text-sm font-black theme-text hover:theme-card-hover"
          >
            Look on the whole page
          </button>
        )}
        <FullSyllabusLink era={era} className="" />
      </div>
    </section>
  )
}
