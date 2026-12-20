import Skeleton from '../../../../shared/components/Skeleton'
import TopLine from '../../../../shared/components/TopLine'

/**
 * PaperOutline — what a past paper (or a quiz list) shows while it loads: the
 * shape of what is coming, in soft outline blocks, with the shared thin line
 * along its top edge.
 *
 * It replaced a box with only the words "Loading paper…" (or "Loading…") in
 * the middle — the operator's pick on 2026-12-20, so the page fills in where
 * it will be instead of swapping a word for a paper. The words are still
 * there for screen readers, in the status region.
 *
 * `kind="paper"` draws one page (a title, a subtitle, lines of questions);
 * `kind="list"` draws a few rows (for the quiz lists). `height` keeps the box
 * the size its caller already reserved, so nothing jumps when the paper lands.
 */
const PAPER_LINES = ['92%', '86%', '95%', '60%', '90%', '80%', '88%', '42%', '94%', '85%', '70%']

export default function PaperOutline({ kind = 'paper', height = '70vh', label = 'Loading paper…' }) {
  return (
    <div
      className="relative overflow-hidden theme-card border theme-border rounded-radius-md"
      style={{ minHeight: kind === 'paper' ? height : undefined }}
      role="status"
      aria-busy="true"
      data-testid="paper-outline"
    >
      <TopLine label={label} />
      <span className="sr-only">{label}</span>
      {kind === 'list' ? (
        <div className="p-4 space-y-3" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton width={44} height={44} index={i} />
              <div className="flex-1 space-y-2">
                <Skeleton width="65%" height={14} index={i} />
                <Skeleton width="40%" height={11} index={i} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mx-auto w-full max-w-[640px] p-5 sm:p-8 space-y-3" aria-hidden="true">
          <Skeleton width="45%" height={18} />
          <Skeleton width="70%" height={12} />
          <div className="h-2" />
          {PAPER_LINES.map((w, i) => (
            <Skeleton key={i} width={w} height={12} index={i} />
          ))}
        </div>
      )}
    </div>
  )
}
