/**
 * Public surface of "Report a mistake" — learners flag a wrong or unclear
 * quiz question; admins see the reports beside the question at
 * `/admin/question-reports` (a route mount, lazy-loaded in App.jsx, so the
 * page is not exported here).
 *
 * Exported: the button every quiz runner puts on a question. It renders
 * nothing without a signed-in uid and a question it can point at.
 *
 * Data: `questionReports/{uid}__{path}` and `questionReportQuota/{uid}`, via
 * src/services/questionReports; the decisions are in
 * src/shared/utils/questionReportCore.js and firestore.rules enforces them.
 */
export { default as ReportMistakeButton } from './components/ReportMistakeButton'
