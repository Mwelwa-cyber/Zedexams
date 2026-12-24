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
 * The file and the year come from the active timetable, so a new year needs no
 * change here. The bundled 2026 file is what shows until that is read.
 */

import SeoHelmet from '../../../shared/components/SeoHelmet'
import PdfScrollViewer from '../../../shared/components/PdfScrollViewer'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import useExamTimetables from '../../../hooks/useExamTimetables'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import '../../../shared/styles/learnerTheme.css'

const BUNDLED = { pdfUrl: '/timetables/grade-7-2026-exam-timetable.pdf', year: 2026 }

export default function TimetableViewerPage() {
  const back = useBackTo('/timetable')
  const { active } = useExamTimetables(7)
  const { pdfUrl, year } = active?.pdfUrl ? active : BUNDLED
  const over = active?.pdfUrl && Date.parse(active.endsAt) < Date.now()
  return (
    <div className="lhx lhx-bare" style={{ minHeight: '100vh' }}>
      <SeoHelmet title={`${year} Exam Timetable (Official PDF)`} path="/timetable/pdf" noIndex />
      <div className="lhx-page">
        <LearnerPageTop back={back} title={`${year} PSLE exam timetable`} sub={`Grade 7 · ECZ ${year} · official PDF`} />
        {over && <p className="lhx-stk-note" role="status">These exams are finished. The next timetable is not out yet.</p>}

        {/* The pages stack and the page scrolls, centred with a readable
            width on larger screens. */}
        <div className="mx-auto mt-3 w-full max-w-3xl">
          <PdfScrollViewer
            url={pdfUrl}
            title={`${year} PSLE Exam Timetable`}
          />
        </div>
      </div>
    </div>
  )
}
