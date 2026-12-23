import { isRichTextHtml, richTextToPlainText } from '../../../utils/quizRichText.js'

/**
 * An option for the plain input boxes (spelling, punctuation and sentence
 * ordering). A plain string goes through untouched — its exact characters are
 * what the question tests. An option written in the rich editor (a document
 * object, its JSON, or HTML) shows as its words, not as a blank box or tags.
 */
export function plainOptionText(option) {
  if (option == null) return ''
  if (typeof option === 'object') return richTextToPlainText(option)
  const text = String(option)
  const isDocJson = /^\s*\{\s*"type"\s*:\s*"doc"/.test(text)
  return isDocJson || isRichTextHtml(text) ? richTextToPlainText(text) : text
}
