/**
 * The units of ZedExams' own books that a teacher saved on this device to read
 * without data (features/teacherBooks/services/savedUnits.js). Here, below the
 * feature, so signing out can delete them: the owner's rule (2027-01-01) is
 * that saved pages go when the plan ends or the teacher signs out.
 */
export const TEACHER_BOOKS_CACHE = 'zx-teacher-books-saved-v1'
const LIST_PREFIX = 'zx:tbk-saved:'

/** Delete every saved unit on this device, for every account. Never throws. */
export async function dropTeacherBookCopies() {
  try {
    if (typeof localStorage !== 'undefined') {
      for (const key of Object.keys(localStorage)) if (key.startsWith(LIST_PREFIX)) localStorage.removeItem(key)
    }
  } catch { /* storage shut: nothing was saved there either */ }
  try {
    if (typeof caches !== 'undefined' && typeof caches.delete === 'function') await caches.delete(TEACHER_BOOKS_CACHE)
  } catch { /* nothing to delete */ }
}
