/**
 * TeacherNotesGuides — /teacher/notes-guides ("Books & Guides" in the teacher
 * sidebar; it was "Notes & Guides" until 2026-12, and the address and the
 * file keep the old name so saved links work).
 *
 * ZedExams' own books (features/teacherBooks, BooksShelf). With no book open
 * to this account it says books and guides are coming soon (the owner's
 * choice, 2026-12-26).
 *
 * The page is the SAME for a teacher and an admin, so an admin can see what a
 * teacher sees. The shelf alone knows one difference: an admin gets the books
 * before they are opened to teachers, with a line saying so. The Teacher's
 * Guides of the learners' notes are at /admin/lessons/guides
 * (AdminLessonGuides.jsx); do not put them back here.
 */
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { BooksShelf } from '../../teacherBooks'
import '../guides/teacherGuides.css'

export default function TeacherNotesGuides() {
  return (
    <div className="tng">
      <SeoHelmet title="Books & Guides" path="/teacher/notes-guides" noIndex />
      <h1 className="tng-title mb-5 text-3xl">Books &amp; Guides</h1>
      <BooksShelf>
        <div className="tng-card p-6">
          <p className="font-bold">Books and guides for your lessons are coming soon.</p>
        </div>
      </BooksShelf>
    </div>
  )
}
