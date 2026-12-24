/**
 * The picture WhatsApp, Facebook and X show beside a shared ZedExams link.
 *
 * Our own three are JPEGs of exactly SHARE_WIDTH x SHARE_HEIGHT, the shape
 * those apps ask for, so their size can be stated. A picture from anywhere
 * else (a blog cover) gets no size: a wrong one is worse than none, because
 * the app lays the preview out by it.
 *
 * index.html carries the default for pages that have no saved page of their
 * own; sharePicture.test.js holds the two, and the files, together.
 */
export const SITE = 'https://zedexams.com'
export const SHARE_WIDTH = 1200
export const SHARE_HEIGHT = 630

const own = (file, alt) => ({
  url: `${SITE}/images/share/${file}`, width: SHARE_WIDTH, height: SHARE_HEIGHT, type: 'image/jpeg', alt,
})

export const DEFAULT_SHARE = own('zedexams.jpg', 'ZedExams. Grade 7 past papers, quizzes and notes.')
const PAPERS_SHARE = own('papers.jpg', 'ZedExams. Grade 7 past papers.')
const TEACHERS_SHARE = own('teachers.jpg', 'ZedExams. Lesson plans, schemes of work and tests for teachers.')

/** `image` is a page's own picture; without one, the picture for its part of the site. */
export function sharePictureFor({ image, path = '' } = {}) {
  if (image) return { url: image.startsWith('/') ? `${SITE}${image}` : image }
  if (/^\/papers(?:\/|$)/.test(path)) return PAPERS_SHARE
  if (/^\/teachers(?:\/|$)/.test(path)) return TEACHERS_SHARE
  return DEFAULT_SHARE
}
