/**
 * PastPaperReferenceBanner — sits at the top of the quiz editor when a
 * quiz was auto-converted from a past paper (sourcePastPaperId is set).
 *
 * Shows two quick-access download links: the original paper PDF and
 * the mark scheme PDF (when one exists). The admin reviewing an
 * auto-converted quiz almost always needs to consult the mark scheme
 * to set the answers — without this they'd have to leave
 * the editor, navigate to /admin/papers, find the paper, click Edit,
 * download the mark scheme, then come back.
 *
 * Renders nothing when the quiz wasn't from a past paper.
 */

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { resolvePaperUrlSmart } from '../../../utils/pastPapers'

export default function PastPaperReferenceBanner({ quiz }) {
  const [paperUrl, setPaperUrl] = useState(null)
  const [markSchemeUrl, setMarkSchemeUrl] = useState(null)

  const paperPath = quiz?.sourcePastPaperPdfPath
  const markSchemePath = quiz?.sourceMarkSchemePath
  const pastPaperId = quiz?.sourcePastPaperId

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (paperPath) {
        try {
          // Smart resolution: direct Storage read first, staff-only server
          // fallback on a rules denial — same path "Crop from page" uses.
          const url = await resolvePaperUrlSmart({ paperId: pastPaperId, path: paperPath })
          if (!cancelled) setPaperUrl(url)
        } catch {
          // Storage 404 or permission issue — banner just hides the link.
        }
      }
      if (markSchemePath) {
        try {
          const url = await resolvePaperUrlSmart({ paperId: pastPaperId, path: markSchemePath })
          if (!cancelled) setMarkSchemeUrl(url)
        } catch {
          // ignore — banner hides the link.
        }
      }
    }
    load()
    return () => { cancelled = true }
  }, [paperPath, markSchemePath, pastPaperId])

  if (!pastPaperId) return null

  return (
    // `bg-violet-50`, not `/70`: the Night remap repaints the violet INK pale
    // and the plain fill dark, but skips opacity variants — so a `/70` fill
    // stayed lavender under pale lavender text.
    <section className="rounded-2xl border-2 border-violet-200 bg-violet-50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-wider text-violet-700">
            Made from a past paper
          </p>
          <p className="mt-1 text-sm text-violet-900">
            Open the paper or its marking key and check the right answer to each question before you publish.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {paperUrl && (
            <a
              href={paperUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-violet-600 px-3 py-1.5 font-black text-white no-underline hover:bg-violet-700"
            >
              📄 View paper PDF
            </a>
          )}
          {markSchemeUrl && (
            <a
              href={markSchemeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-emerald-600 px-3 py-1.5 font-black text-white no-underline hover:bg-emerald-700"
            >
              ✓ View marking key
            </a>
          )}
          {!markSchemeUrl && !markSchemePath && (
            <Link
              to={`/admin/papers/${pastPaperId}/edit`}
              className="rounded-lg border-2 border-amber-300 bg-amber-50 px-3 py-1.5 font-black text-amber-800 no-underline hover:bg-amber-100"
              title="This paper has no marking key yet"
            >
              + Add a marking key to the paper
            </Link>
          )}
          <Link
            to={`/admin/papers/${pastPaperId}/edit`}
            className="rounded-lg border-2 border-violet-300 bg-white px-3 py-1.5 font-black text-violet-700 no-underline hover:bg-violet-50"
          >
            Open the paper →
          </Link>
        </div>
      </div>
    </section>
  )
}
