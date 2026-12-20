/**
 * TimetableViewerPage — /timetable/pdf
 *
 * Inline viewer for the OFFICIAL ECZ timetable PDF, reached from the
 * "View Official ECZ Timetable (PDF)" button on the interactive
 * /timetable page (features/examTimetable/pages/ExamTimetablePage.jsx), which
 * replaced this as the default view — the A4 PDF forced pinch-zooming
 * on phones.
 *
 * The inline viewer itself stays because Android/Capacitor WebViews
 * cannot open a `<a href=".pdf" target="_blank">` link — the
 * external-browser intent is intercepted, and the user sees nothing.
 * Rendering the PDF inside the app avoids that entirely, and also
 * works on web.
 *
 * Uses the continuous PdfScrollViewer (not the page-by-page PdfJsViewer):
 * the timetable is only a few pages, so it should open like a native PDF
 * — full-bleed on a phone, scroll straight down through the pages.
 *
 * The PDF path is hardcoded to the bundled 2026 asset for now; when a
 * new year's PDF ships, either replace the asset or thread the active
 * timetable's `pdfUrl` (examTimetables doc) through a validated query
 * param.
 */

import SeoHelmet from '../../../shared/components/SeoHelmet'
import PdfScrollViewer from '../../../shared/components/PdfScrollViewer'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import '../../../shared/styles/learnerTheme.css'

const TIMETABLE_PDF_URL = '/timetables/grade-7-2026-exam-timetable.pdf'

export default function TimetableViewerPage() {
  // On the learner look (2026-12-20): the `.lhx` page and back row the rest
  // of the timetable uses, in place of the old theme-* header.
  return (
    <div className="lhx lhx-bare" style={{ minHeight: '100vh' }}>
      <SeoHelmet title="2026 Exam Timetable (Official PDF)" path="/timetable/pdf" noIndex />
      <div className="lhx-page">
        <div className="lhx-back-row">
          <LearnerBackButton label="Back to Timetable" to="/timetable" />
          <div className="min-w-0">
            <h1 className="lhx-back-title truncate">2026 PSLE Exam Timetable</h1>
            <div className="lhx-back-sub">Grade 7 · ECZ 2026 · official PDF</div>
          </div>
        </div>

        {/* The pages stack and the page scrolls, centred with a readable
            width on larger screens. */}
        <div className="mx-auto mt-3 w-full max-w-3xl">
          <PdfScrollViewer
            url={TIMETABLE_PDF_URL}
            title="2026 PSLE Exam Timetable"
          />
        </div>
      </div>
    </div>
  )
}
